import { NextResponse } from "next/server";
import { getApps, initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { FieldValue, getFirestore } from "firebase-admin/firestore";
import { marketingScheduleAppointment, marketingScheduleProblem, type MarketingScheduleInput } from "@/lib/marketingSchedule";
import { checkRateLimit, RATE_LIMIT_ENFORCE } from "@/lib/rateLimit";
import { pushToUids } from "@/lib/serverPush";
import { secondFactorSatisfied } from "@/lib/staffSecondFactor";

const ALLOWED_ROLES = new Set(["marketing", "director", "owner"]);

/**
 * Team QA 2026-11-01 (QG-20): a calendar entry made for a customer also becomes that customer's
 * confirmed appointment, with a notice. On the server because the rules let only the customer
 * create their own `appointments` doc, and only the Admin SDK may write a notification (B40).
 */
export async function POST(req: Request) {
  try {
    const app = getApps()[0] ?? initializeApp();
    const header = req.headers.get("authorization") ?? "";
    const idToken = header.startsWith("Bearer ") ? header.slice(7) : "";
    if (!idToken) return NextResponse.json({ error: "Missing token." }, { status: 401 });

    const decoded = await getAuth(app).verifyIdToken(idToken, true).catch(() => null);
    if (!decoded) return NextResponse.json({ error: "Invalid token." }, { status: 401 });
    if (!secondFactorSatisfied(decoded)) return NextResponse.json({ error: "Second factor required." }, { status: 403 });

    const db = getFirestore(app);
    const limit = await checkRateLimit({ db, route: "marketing-schedule", identity: decoded.uid, limit: 30, windowSeconds: 60 });
    if (limit.limited && RATE_LIMIT_ENFORCE) {
      return NextResponse.json(
        { error: "Too many requests. Try again in a minute." },
        { status: 429, headers: { "Retry-After": String(limit.retryAfterSeconds) } },
      );
    }

    const caller = await db.doc(`users/${decoded.uid}`).get();
    if (!ALLOWED_ROLES.has(String(caller.data()?.role)) || caller.data()?.archived === true) {
      return NextResponse.json({ error: "Not allowed." }, { status: 403 });
    }

    const body = (await req.json().catch(() => ({}))) as Partial<MarketingScheduleInput> & { customerId?: string };
    const problem = marketingScheduleProblem(body);
    if (problem) return NextResponse.json({ error: problem }, { status: 400 });
    if (!body.customerId) return NextResponse.json({ error: "A customer is required." }, { status: 400 });

    const customer = await db.doc(`users/${body.customerId}`).get();
    const profile = customer.data();
    if (!customer.exists || profile?.role !== "client" || profile?.archived === true) {
      return NextResponse.json({ error: "That customer cannot be scheduled." }, { status: 400 });
    }

    const appointment = marketingScheduleAppointment(body as MarketingScheduleInput);
    const ref = await db.collection("appointments").add({
      ...appointment,
      userId: body.customerId,
      clientName: profile?.name ?? "",
      clientEmail: profile?.email ?? "",
      requestedAt: FieldValue.serverTimestamp(),
      approvedAt: FieldValue.serverTimestamp(),
      createdAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    });

    const title = "Appointment Scheduled";
    const message = `Our marketing team scheduled ${appointment.propertyName} on ${appointment.date} at ${appointment.time}.`;
    await db.collection("notifications").add({
      uid: body.customerId,
      type: "appointment",
      title,
      message,
      relatedId: ref.id,
      read: false,
      createdAt: FieldValue.serverTimestamp(),
    });
    await pushToUids(app, [body.customerId], { type: "appointment", title, message, relatedId: ref.id }).catch((error: unknown) =>
      console.error("marketing-schedule: push failed", error),
    );

    return NextResponse.json({ id: ref.id });
  } catch (error) {
    console.error("marketing-schedule failed", error);
    return NextResponse.json({ error: "Could not schedule it." }, { status: 500 });
  }
}
