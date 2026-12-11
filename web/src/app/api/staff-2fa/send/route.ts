import { NextResponse } from "next/server";
import { getApps, initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { getFirestore, FieldValue } from "firebase-admin/firestore";
import { Resend } from "resend";
import { checkRateLimit, RATE_LIMIT_ENFORCE } from "@/lib/rateLimit";
import { staffMailRecipient } from "@/lib/staffInbox";
import { getEmailRoutingConfig } from "@/lib/cloudflareEmailRouting";
import { activatePendingForwards } from "@/lib/staffMailServer";
import {
  SECOND_FACTOR_CODE_TTL_MS,
  maskEmail,
  requiresStaffSecondFactor,
  secondFactorSatisfied,
} from "@/lib/staffSecondFactor";
import {
  SECOND_FACTOR_FROM,
  hashSecondFactorCode,
  newSecondFactorCode,
  secondFactorEmail,
} from "@/lib/staffSecondFactorServer";

/** How soon the Resend button may send another code for the same sign-in. */
const RESEND_COOLDOWN_MS = 30_000;

function getAdminApp() {
  if (getApps().length > 0) return getApps()[0]!;
  return initializeApp();
}

/**
 * Emails a staff member the six-digit code for THIS sign-in (`auth_time` is stored beside the hash, so
 * a code from an earlier sign-in cannot complete a later one). Answers `required: false` for anyone
 * whose token carries no requirement and sends nothing. One code per sign-in: asking again while it
 * is valid answers `alreadySent` without emailing, unless the body says `resend: true` (the Resend
 * button), which is allowed once every 30 seconds. Five sends per account per ten minutes.
 */
export async function POST(req: Request) {
  const idToken = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? "";
  if (!idToken) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  try {
    // Optional body: { resend: true } from the Resend button. Anything unreadable means "no".
    const body = (await req.json().catch(() => ({}))) as { resend?: unknown };
    const app = getAdminApp();
    let decoded: Awaited<ReturnType<ReturnType<typeof getAuth>["verifyIdToken"]>>;
    try {
      decoded = await getAuth(app).verifyIdToken(idToken);
    } catch {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const db = getFirestore(app);
    const profile = (await db.collection("users").doc(decoded.uid).get()).data();
    if (profile?.archived === true) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

    const email = decoded.email ?? "";
    // Each staff sign-in also turns on this account's work-mail forwarding if the person has
    // confirmed Cloudflare's link since the account was made. Best-effort: never blocks the sign-in.
    const routing = getEmailRoutingConfig();
    if (routing) await activatePendingForwards(db, routing, [decoded.uid]).catch((err: unknown) => console.warn("[staff-2fa/send] forwarding activation failed", err));

    if (decoded.sf_required !== true || !requiresStaffSecondFactor({ role: profile?.role, email })) {
      return NextResponse.json({ required: false });
    }
    if (secondFactorSatisfied(decoded)) {
      return NextResponse.json({ required: true, satisfied: true });
    }

    // Send to the person's OWN inbox, the one their work address forwards to, never to the
    // @philview.org address itself (2026-10-01). A work address whose forwarding is not confirmed
    // yet bounces, and Resend then blocks that address for good -- which silently swallowed a
    // broker's codes. Accounts without forwarding (older Gmail-based ones) still get it at their email.
    // The personal inbox saved at creation covers an account whose forwarding was never set up.
    const recipient = await staffMailRecipient(db, decoded.uid, email);

    // ONE code per sign-in unless the person asks for another (Bench, 2026-10-01: the screen used
    // to send a fresh code every time it re-rendered or the tab was refreshed, flooding the inbox).
    // A still-valid code for this same sign-in answers "already sent" and emails nothing; only the
    // Resend button (`resend: true`) sends again, at most once every RESEND_COOLDOWN_MS.
    const resend = body.resend === true;
    const pendingRef = db.collection("staffSecondFactor").doc(decoded.uid);
    const existing = (await pendingRef.get()).data();
    const now = Date.now();
    const sameSignIn = existing?.authTime === decoded.auth_time && typeof existing?.expiresAt === "number" && existing.expiresAt > now;
    if (sameSignIn && !resend) {
      return NextResponse.json({ required: true, sentTo: maskEmail(recipient), alreadySent: true });
    }
    if (sameSignIn && resend && typeof existing?.sentAtMs === "number" && now - existing.sentAtMs < RESEND_COOLDOWN_MS) {
      const wait = Math.ceil((RESEND_COOLDOWN_MS - (now - existing.sentAtMs)) / 1000);
      return NextResponse.json(
        { error: `Wait ${wait} seconds before asking for another code.`, retryAfterSeconds: wait },
        { status: 429, headers: { "Retry-After": String(wait) } },
      );
    }

    const limit = await checkRateLimit({ db, route: "staff-2fa-send", identity: decoded.uid, limit: 5, windowSeconds: 600 });
    if (limit.limited && RATE_LIMIT_ENFORCE) {
      return NextResponse.json(
        { error: "Too many codes requested. Try again in a few minutes." },
        { status: 429, headers: { "Retry-After": String(limit.retryAfterSeconds) } },
      );
    }

    const apiKey = process.env.RESEND_API_KEY;
    if (!apiKey || !recipient) {
      return NextResponse.json({ error: "Sign-in codes cannot be emailed right now." }, { status: 503 });
    }

    const code = newSecondFactorCode();
    await pendingRef.set({
      codeHash: hashSecondFactorCode(decoded.uid, code),
      authTime: decoded.auth_time,
      expiresAt: now + SECOND_FACTOR_CODE_TTL_MS,
      attempts: 0,
      sentAt: FieldValue.serverTimestamp(),
      sentAtMs: now,
    });

    const message = secondFactorEmail(code, typeof profile?.name === "string" ? profile.name : undefined);
    const { error } = await new Resend(apiKey).emails.send({ from: SECOND_FACTOR_FROM, to: recipient, ...message });
    if (error) {
      console.error("[staff-2fa/send] email failed", error);
      return NextResponse.json({ error: "The code could not be emailed. Try again." }, { status: 502 });
    }

    return NextResponse.json({ required: true, sentTo: maskEmail(recipient) });
  } catch (err) {
    console.error("[staff-2fa/send]", err);
    return NextResponse.json({ error: "Internal error" }, { status: 500 });
  }
}
