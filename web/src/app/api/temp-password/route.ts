import { NextResponse } from "next/server";
import { getApps, initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { getFirestore } from "firebase-admin/firestore";
import { checkRateLimit, RATE_LIMIT_ENFORCE } from "@/lib/rateLimit";
import { canCarrySecondFactor } from "@/lib/staffSecondFactor";
import { checkTemporaryPassword } from "@/lib/tempPasswordServer";

function getAdminApp() {
  if (getApps().length > 0) return getApps()[0]!;
  return initializeApp();
}

/**
 * The sign-in check for a staff account still on its temporary password (src/lib/tempPassword.ts).
 * The caller can only ever ask about themselves. Answers:
 *
 * - `{ required: false }`                 -> no temporary password (or it was just replaced; the flag
 *                                            is cleared here)
 * - `{ required: true, expiresAt }`       -> choose your own password before continuing
 * - `{ required: true, expired: true }`   -> the temporary password was replaced with an unknown one
 *                                            and this session revoked; "Forgot password?" is the way in
 *
 * The screen that calls this decides nothing itself, so it can never trap someone who owes nothing.
 */
export async function POST(req: Request) {
  const idToken = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? "";
  if (!idToken) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  try {
    const app = getAdminApp();
    const adminAuth = getAuth(app);
    let decoded: Awaited<ReturnType<typeof adminAuth.verifyIdToken>>;
    try {
      decoded = await adminAuth.verifyIdToken(idToken);
    } catch {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const uid = decoded.uid;
    const db = getFirestore(app);
    const body = (await req.json().catch(() => ({}))) as { codeIdToken?: unknown };

    const limit = await checkRateLimit({ db, route: "temp-password", identity: uid, limit: 20, windowSeconds: 60 });
    if (limit.limited && RATE_LIMIT_ENFORCE) {
      return NextResponse.json(
        { error: "Too many requests. Try again in a minute." },
        { status: 429, headers: { "Retry-After": String(limit.retryAfterSeconds) } }
      );
    }

    const { passwordChangedAt, ...status } = await checkTemporaryPassword(app, db, uid, Date.now());
    // Changing the password re-authenticated this session; carry its completed sign-in code over
    // (`canCarrySecondFactor`). `codeIdToken` is the caller's token from before the change.
    if (passwordChangedAt !== undefined && typeof body.codeIdToken === "string" && body.codeIdToken) {
      try {
        const before = await adminAuth.verifyIdToken(body.codeIdToken);
        if (canCarrySecondFactor(before, decoded, Math.floor(Date.now() / 1000), passwordChangedAt)) {
          const user = await adminAuth.getUser(uid);
          await adminAuth.setCustomUserClaims(uid, { ...(user.customClaims ?? {}), sf_auth_time: decoded.auth_time });
          return NextResponse.json({ ...status, secondFactorCarried: true });
        }
      } catch (carryError) {
        // Not fatal: the sign-in then asks for a new code, as before this fix.
        console.error("[temp-password] could not carry the sign-in code", carryError);
      }
    }
    return NextResponse.json(status);
  } catch (err) {
    console.error("[temp-password]", err);
    return NextResponse.json({ error: "Internal error" }, { status: 500 });
  }
}
