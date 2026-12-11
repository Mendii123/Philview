import { NextResponse } from "next/server";
import { getApps, initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { getFirestore } from "firebase-admin/firestore";
import { Resend } from "resend";
import { checkRateLimit, RATE_LIMIT_ENFORCE } from "@/lib/rateLimit";
import { SECOND_FACTOR_FROM, verificationEmail } from "@/lib/staffSecondFactorServer";
import { philviewVerifyLink } from "@/lib/passwordResetLink";

function getAdminApp() {
  if (getApps().length > 0) return getApps()[0]!;
  return initializeApp();
}

/** Where the link's "continue" goes once the email is verified. */
const CONTINUE_URL = "https://philview.org/login";

/**
 * "Verify your email" for a new customer (team QA 2026-10-25). Firebase still makes the one-time link
 * (`generateEmailVerificationLink`), but the email is Philview's own and the link opens Philview's
 * `/verify-email` page instead of Firebase's bare default handler.
 *
 * Signed-in callers only, for their OWN email (from the verified ID token, never the body); an address
 * already verified gets `{ ok: true, alreadyVerified: true }` and no email. 3 per 10 minutes per uid.
 * 503 when no mail key is configured: the client then falls back to Firebase's `sendEmailVerification`.
 */
export async function POST(req: Request) {
  const idToken = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? "";
  if (!idToken) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) return NextResponse.json({ error: "Not configured" }, { status: 503 });

  try {
    const app = getAdminApp();
    const auth = getAuth(app);
    let uid: string;
    try {
      uid = (await auth.verifyIdToken(idToken)).uid;
    } catch {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const db = getFirestore(app);
    const check = await checkRateLimit({ db, route: "verify-email", identity: uid, limit: 3, windowSeconds: 600 });
    if (check.limited && RATE_LIMIT_ENFORCE) {
      return NextResponse.json(
        { error: "Too many emails. Wait a few minutes, then try again." },
        { status: 429, headers: { "Retry-After": String(check.retryAfterSeconds) } }
      );
    }

    const user = await auth.getUser(uid);
    if (!user.email) return NextResponse.json({ error: "This account has no email address." }, { status: 400 });
    if (user.emailVerified) return NextResponse.json({ ok: true, alreadyVerified: true });

    const profile = (await db.collection("users").doc(uid).get()).data();
    const name = typeof profile?.name === "string" && profile.name.trim() ? profile.name.trim() : undefined;
    const link = philviewVerifyLink(await auth.generateEmailVerificationLink(user.email, { url: CONTINUE_URL }));
    const { error } = await new Resend(apiKey).emails.send({ from: SECOND_FACTOR_FROM, to: user.email, ...verificationEmail(link, name) });
    if (error) {
      console.error("[verify-email] email failed", error);
      return NextResponse.json({ error: "The email could not be sent. Try again." }, { status: 502 });
    }
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("[verify-email]", err);
    return NextResponse.json({ error: "Internal error" }, { status: 500 });
  }
}
