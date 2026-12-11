import { NextResponse } from "next/server";
import { getApps, initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { getFirestore } from "firebase-admin/firestore";
import { checkRateLimit, RATE_LIMIT_ENFORCE } from "@/lib/rateLimit";
import { SECOND_FACTOR_MAX_ATTEMPTS } from "@/lib/staffSecondFactor";
import { hashSecondFactorCode, hashesMatch } from "@/lib/staffSecondFactorServer";

function getAdminApp() {
  if (getApps().length > 0) return getApps()[0]!;
  return initializeApp();
}

/**
 * Checks a staff member's emailed code. On success the code is deleted and the sign-in's own
 * `auth_time` is written to the custom claim `sf_auth_time` (merged, never replacing `role`); the
 * client then refreshes its token and every rules and API check passes for this session only.
 * A code dies on success, on expiry, after five wrong tries, and at the next sign-in.
 */
export async function POST(req: Request) {
  const idToken = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? "";
  if (!idToken) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  try {
    const body = (await req.json().catch(() => ({}))) as { code?: unknown };
    const code = typeof body.code === "string" ? body.code.trim() : "";
    if (!/^\d{6}$/.test(code)) {
      return NextResponse.json({ error: "Enter the 6-digit code from the email." }, { status: 400 });
    }

    const app = getAdminApp();
    let decoded: Awaited<ReturnType<ReturnType<typeof getAuth>["verifyIdToken"]>>;
    try {
      decoded = await getAuth(app).verifyIdToken(idToken);
    } catch {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const db = getFirestore(app);
    const limit = await checkRateLimit({ db, route: "staff-2fa-verify", identity: decoded.uid, limit: 10, windowSeconds: 600 });
    if (limit.limited && RATE_LIMIT_ENFORCE) {
      return NextResponse.json(
        { error: "Too many tries. Wait a few minutes." },
        { status: 429, headers: { "Retry-After": String(limit.retryAfterSeconds) } },
      );
    }

    const ref = db.collection("staffSecondFactor").doc(decoded.uid);
    const snap = await ref.get();
    const pending = snap.data();
    if (!snap.exists || !pending) {
      return NextResponse.json({ error: "No code is waiting. Send a new one." }, { status: 400 });
    }
    if (pending.authTime !== decoded.auth_time) {
      await ref.delete();
      return NextResponse.json({ error: "That code was for an earlier sign-in. Send a new one." }, { status: 400 });
    }
    if (typeof pending.expiresAt !== "number" || pending.expiresAt < Date.now()) {
      await ref.delete();
      return NextResponse.json({ error: "That code has expired. Send a new one." }, { status: 400 });
    }
    const attempts = typeof pending.attempts === "number" ? pending.attempts : 0;
    if (attempts >= SECOND_FACTOR_MAX_ATTEMPTS) {
      await ref.delete();
      return NextResponse.json({ error: "Too many wrong codes. Send a new one." }, { status: 429 });
    }

    if (!hashesMatch(hashSecondFactorCode(decoded.uid, code), String(pending.codeHash ?? ""))) {
      const used = attempts + 1;
      if (used >= SECOND_FACTOR_MAX_ATTEMPTS) {
        await ref.delete();
        return NextResponse.json({ error: "Too many wrong codes. Send a new one." }, { status: 429 });
      }
      await ref.update({ attempts: used });
      return NextResponse.json(
        { error: "That code is not right.", attemptsLeft: SECOND_FACTOR_MAX_ATTEMPTS - used },
        { status: 400 },
      );
    }

    await ref.delete();
    const adminAuth = getAuth(app);
    const user = await adminAuth.getUser(decoded.uid);
    await adminAuth.setCustomUserClaims(decoded.uid, {
      ...(user.customClaims ?? {}),
      sf_auth_time: decoded.auth_time,
    });
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("[staff-2fa/verify]", err);
    return NextResponse.json({ error: "Internal error" }, { status: 500 });
  }
}
