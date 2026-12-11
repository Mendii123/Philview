import { NextResponse } from "next/server";
import { getApps, initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { getFirestore } from "firebase-admin/firestore";
import { isPlainEmail } from "@/lib/contactSubjects";
import { sendCustomerEmail } from "@/lib/customerEmail";
import { checkRateLimit, RATE_LIMIT_ENFORCE } from "@/lib/rateLimit";
import { secondFactorSatisfied } from "@/lib/staffSecondFactor";

const STAFF_ROLES = new Set(["broker", "accountant", "marketing", "director", "owner"]);

/**
 * QG-19 (Bench, 2026-11-01): a Contact Us inquiry with no account behind it gets the staff reply by
 * email, since the bell cannot reach it. The address comes from the record, never from the request,
 * so this cannot be pointed at anyone else. Replying goes to the company inbox; an account made with
 * that address takes the inquiry over (`/api/sync-claims`).
 */
export async function POST(req: Request) {
  try {
    const app = getApps()[0] ?? initializeApp();
    const idToken = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
    if (!idToken) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const decoded = await getAuth(app).verifyIdToken(idToken, true).catch(() => null);
    if (!decoded) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    if (!secondFactorSatisfied(decoded)) return NextResponse.json({ error: "Second factor required" }, { status: 403 });

    const db = getFirestore(app);
    const limit = await checkRateLimit({ db, route: "contact-reply", identity: decoded.uid, limit: 30, windowSeconds: 60 });
    if (limit.limited && RATE_LIMIT_ENFORCE) {
      return NextResponse.json(
        { error: "Too many requests. Try again in a minute." },
        { status: 429, headers: { "Retry-After": String(limit.retryAfterSeconds) } },
      );
    }

    const caller = (await db.doc(`users/${decoded.uid}`).get()).data();
    if (!STAFF_ROLES.has(String(caller?.role)) || caller?.archived === true) {
      return NextResponse.json({ error: "Not allowed" }, { status: 403 });
    }

    const body = (await req.json().catch(() => ({}))) as { inquiryId?: string; message?: string };
    const message = body.message?.trim();
    if (!body.inquiryId || !message) return NextResponse.json({ error: "Invalid request" }, { status: 400 });

    const inquiry = (await db.collection("inquiries").doc(body.inquiryId).get()).data();
    if (!inquiry) return NextResponse.json({ error: "Not found" }, { status: 404 });
    if (inquiry.userId || !isPlainEmail(inquiry.clientEmail)) {
      return NextResponse.json({ error: "No address to reply to" }, { status: 400 });
    }

    const sent = await sendCustomerEmail(inquiry.clientEmail, {
      subject: "A reply to your Philview inquiry",
      paragraphs: [`Hello ${inquiry.clientName || "there"},`, message.slice(0, 2000)],
      button: { label: "Create a Philview account", href: "https://philview.org/login" },
      notes: [
        "You can reply to this email. To keep this conversation on the website instead, create an account with this same email address.",
      ],
    });
    return sent ? NextResponse.json({ ok: true }) : NextResponse.json({ error: "Not sent" }, { status: 502 });
  } catch (error) {
    console.error("contact-reply failed", error);
    return NextResponse.json({ error: "Not sent" }, { status: 500 });
  }
}
