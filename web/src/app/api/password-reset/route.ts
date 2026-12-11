import { NextResponse } from "next/server";
import { getApps, initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { getFirestore } from "firebase-admin/firestore";
import { Resend } from "resend";
import { checkRateLimit, getClientIp, RATE_LIMIT_ENFORCE } from "@/lib/rateLimit";
import { staffMailRecipient } from "@/lib/staffInbox";
import { SECOND_FACTOR_FROM, passwordResetEmail } from "@/lib/staffSecondFactorServer";
import { accountLabelForRole, philviewResetLink } from "@/lib/passwordResetLink";

function getAdminApp() {
  if (getApps().length > 0) return getApps()[0]!;
  return initializeApp();
}

/** Where the reset link's "continue" goes once a new password is saved. */
const CONTINUE_URL = "https://philview.org/login";

/**
 * "Forgot password?" (2026-10-01). Firebase still makes the one-time link
 * (`generatePasswordResetLink`), but the email is Philview's own (`passwordResetEmail`, sent with
 * Resend from philview.org) instead of Firebase's plain default -- and a staff account's link goes
 * to the personal inbox its work address forwards to, never to the @philview.org address itself.
 *
 * Unauthenticated, so it never tells a caller whether an account exists: an unknown or archived
 * email answers exactly like a real one. Rate-limited per IP and per email.
 *
 * `{ email }` -> `{ ok: true }`. 503 when no mail key is configured: the client then falls back
 * to Firebase's own `sendPasswordResetEmail`, so a reset is never impossible.
 */
export async function POST(req: Request) {
  let body: { email?: unknown };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }
  const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
  if (!email || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return NextResponse.json({ error: "Enter a valid email address." }, { status: 400 });
  }

  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) return NextResponse.json({ error: "Not configured" }, { status: 503 });

  try {
    const app = getAdminApp();
    const db = getFirestore(app);

    for (const [route, identity, limit, windowSeconds] of [
      ["password-reset-ip", getClientIp(req.headers), 5, 600],
      ["password-reset-email", email, 3, 3600],
    ] as const) {
      const check = await checkRateLimit({ db, route, identity, limit, windowSeconds });
      if (check.limited && RATE_LIMIT_ENFORCE) {
        return NextResponse.json(
          { error: "Too many reset requests. Try again later." },
          { status: 429, headers: { "Retry-After": String(check.retryAfterSeconds) } }
        );
      }
    }

    const auth = getAuth(app);
    const user = await auth.getUserByEmail(email).catch(() => null);
    if (!user) return NextResponse.json({ ok: true });
    const profile = (await db.collection("users").doc(user.uid).get()).data();
    // An archived account cannot sign in, so a new password would be no use to it.
    if (profile?.archived === true) return NextResponse.json({ ok: true });

    const recipient = await staffMailRecipient(db, user.uid, email);

    const label = accountLabelForRole(profile?.role);
    const link = philviewResetLink(await auth.generatePasswordResetLink(email, { url: CONTINUE_URL }), label);
    const name = typeof profile?.name === "string" && profile.name.trim() ? profile.name.trim() : undefined;
    const account = label ? `${label} account ${email}` : `account ${email}`;
    const { error } = await new Resend(apiKey).emails.send({ from: SECOND_FACTOR_FROM, to: recipient, ...passwordResetEmail(link, name, account) });
    if (error) {
      console.error("[password-reset] email failed", error);
      return NextResponse.json({ error: "The reset email could not be sent. Try again." }, { status: 502 });
    }
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("[password-reset]", err);
    return NextResponse.json({ error: "Internal error" }, { status: 500 });
  }
}
