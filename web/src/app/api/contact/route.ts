import { NextResponse } from "next/server";
import { getApps, initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { getFirestore, FieldValue } from "firebase-admin/firestore";
import { verifyCaptchaToken } from "@/lib/captchaServer";
import { CONTACT_SUBJECT_DEPARTMENT, isPlainEmail } from "@/lib/contactSubjects";
import { checkRateLimit, getClientIp, RATE_LIMIT_ENFORCE } from "@/lib/rateLimit";

function getAdminApp() {
  if (getApps().length > 0) return getApps()[0]!;
  return initializeApp();
}

/**
 * Resolves the submitter when — and only when — they proved who they are.
 *
 * This endpoint is deliberately **public**: anonymous visitors use the contact form, so the
 * absence of a token is normal and must never be an error. But when a signed-in visitor submits,
 * recording their `userId` is what makes the inquiry visible to them afterwards, because the
 * deployed rule is `resource.data.userId == request.auth.uid`.
 *
 * **Why this is a route change and not a rules change (Q35c).** The obvious alternative was to let
 * customers read inquiries whose `clientEmail` matches their own. That is unsound here twice over:
 * `email` arrives in the request body as unvalidated user input, so anyone can type a stranger's
 * address and there is no ownership claim in the field at all; and password accounts in this
 * project are **not** email-verified, so `request.auth.token.email` would not repair it. Widening
 * read access on customer messages using two layers of unverified data is worse than the gap.
 *
 * Anonymous submissions therefore stay staff-only on purpose. They have no owner to grant.
 */
async function resolveSubmitter(
  req: Request
): Promise<{ userId: string; email: string | null } | null> {
  const header = req.headers.get("authorization") ?? "";
  if (!header.toLowerCase().startsWith("bearer ")) return null;

  const idToken = header.slice(7).trim();
  if (!idToken) return null;

  try {
    const decoded = await getAuth(getAdminApp()).verifyIdToken(idToken);
    return { userId: decoded.uid, email: decoded.email ?? null };
  } catch {
    // A bad or expired token is treated exactly like an anonymous submission rather than a 401.
    // The form still works when a session lapses mid-visit; the cost is only that the inquiry is
    // not linked, which is the same outcome the visitor would have had signed out.
    return null;
  }
}

type Department = "broker" | "accountant" | "marketing";


export async function POST(req: Request) {
  try {
    const body = (await req.json()) as {
      name?: string;
      email?: string;
      subject?: string;
      message?: string;
      recaptchaToken?: string;
      turnstileToken?: string;
    };

    const name = (body.name ?? "").trim();
    const email = (body.email ?? "").trim();
    const subject = (body.subject ?? "").trim();
    const message = (body.message ?? "").trim();

    if (!name || !email || !subject || !message) {
      return NextResponse.json({ error: "All fields are required." }, { status: 400 });
    }
    if (!isPlainEmail(email)) {
      return NextResponse.json({ error: "Enter a valid email address." }, { status: 400 });
    }

    const verification = await verifyCaptchaToken(body.turnstileToken ?? body.recaptchaToken, "contact", getClientIp(req.headers));
    if (!verification.success) {
      return NextResponse.json({ error: "We could not verify this submission. Please try again." }, { status: 400 });
    }

    // A page loaded before the options changed can still send an old subject: the broker takes it.
    const department: Department = (CONTACT_SUBJECT_DEPARTMENT as Record<string, Department>)[subject] ?? "broker";
    const app = getAdminApp();
    const db = getFirestore(app);

    const rateLimitIdentity = `ip:${getClientIp(req.headers)}`;
    const rateLimit = await checkRateLimit({
      db,
      route: "contact",
      identity: rateLimitIdentity,
      limit: 5,
      windowSeconds: 60,
    });
    if (rateLimit.limited) {
      console.warn(`[rate-limit] contact exceeded for ${rateLimitIdentity}: ${rateLimit.count}/${rateLimit.limit}`);
      if (RATE_LIMIT_ENFORCE) {
        return NextResponse.json(
          { error: "Too many submissions from this connection. Please wait a moment and try again." },
          { status: 429, headers: { "Retry-After": String(rateLimit.retryAfterSeconds) } }
        );
      }
    }

    const today = new Date().toISOString().split("T")[0];

    const submitter = await resolveSubmitter(req);

    const inquiryRef = await db.collection("inquiries").add({
      clientName: name,
      // Prefer the address on the verified token over the one typed into the form: for a
      // signed-in submitter it is the only one of the two we have any assurance about.
      clientEmail: submitter?.email ?? email,
      propertyId: "",
      propertyName: "",
      message: `[${subject}] ${message}`,
      date: today,
      status: "New",
      department,
      // Q35c: present only for a submitter who proved their identity. Staff read every inquiry
      // regardless; this is what lets the *customer* see their own afterwards. Deliberately
      // omitted for anonymous submissions rather than set to a placeholder — a rule comparing
      // against "" or null would be a hole, not an ownership record.
      ...(submitter ? { userId: submitter.userId } : {}),
      createdAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    });

    // The Director oversees every department (mock defense 2026-10-21, M1).
    const rolesToNotify = [department, "director"];
    const usersSnap = await db.collection("users").where("role", "in", rolesToNotify).get();
    if (!usersSnap.empty) {
      const batch = db.batch();
      usersSnap.docs.forEach((userDoc) => {
        if (userDoc.data().archived === true) return;
        const ref = db.collection("notifications").doc();
        batch.set(ref, {
          uid: userDoc.id,
          type: "inquiry",
          title: "New Inquiry",
          message: `A website visitor submitted a contact form inquiry: ${subject}`,
          relatedId: inquiryRef.id,
          read: false,
          createdAt: FieldValue.serverTimestamp(),
        });
      });
      await batch.commit();
    }

    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("[contact]", err);
    return NextResponse.json({ error: "Something went wrong. Please try again." }, { status: 500 });
  }
}
