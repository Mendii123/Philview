import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { getApps, initializeApp } from "firebase-admin/app";
import { getFirestore, FieldValue } from "firebase-admin/firestore";
import { emailCustomerNotice, EMAILED_NOTICE_TYPES } from "@/lib/customerEmail";
import { pushToUids } from "@/lib/serverPush";
import { getEmailRoutingConfig } from "@/lib/cloudflareEmailRouting";
import { activatePendingForwards } from "@/lib/staffMailServer";
import {
  manilaDatesInWindow,
  paymentReminderDay,
  planAppointmentReminders,
  planEventReminders,
  planPaymentReminders,
  reminderWindow,
  type PlannedReminder,
  type ReminderAppointment,
  type ReminderEvent,
} from "@/lib/reminders";
import { formatCurrency } from "@/lib/currency";

function getAdminApp() {
  if (getApps().length > 0) return getApps()[0]!;
  return initializeApp();
}

function secretMatches(given: string, expected: string): boolean {
  const a = Buffer.from(given);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

/**
 * Hourly reminder run, called by Cloud Scheduler (job `philview-reminders`, every hour at :00,
 * Asia/Manila, zero retries — see `src/lib/reminders.ts` for why a retry must not happen).
 *
 * Authenticated by the `x-cron-secret` header against `CRON_SECRET` (Secret Manager `cron-secret`).
 * FAILS CLOSED: with no secret configured it answers 503 and sends nothing, so a missing secret can
 * never turn this into a public "notify everyone" endpoint. `?dryRun=1` returns the plan without
 * writing or pushing — the way to check it against live data.
 *
 * Delivery mirrors `/api/notify-role`: Firestore notification docs first (the record), then FCM push
 * (the interruption, non-fatal). Archived users are skipped, and a uid recipient must be a client —
 * the same constraints notify-role applies.
 */
export async function POST(req: Request) {
  const expected = process.env.CRON_SECRET ?? "";
  if (!expected) {
    return NextResponse.json({ error: "Not configured" }, { status: 503 });
  }
  if (!secretMatches(req.headers.get("x-cron-secret") ?? "", expected)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const dryRun = new URL(req.url).searchParams.get("dryRun") === "1";
  const window = reminderWindow(new Date());
  const windowJson = { start: window.start.toISOString(), end: window.end.toISOString() };

  try {
    const app = getAdminApp();
    const db = getFirestore(app);

    const appointments: ReminderAppointment[] = [];
    for (const date of manilaDatesInWindow(window)) {
      const snap = await db.collection("appointments").where("date", "==", date).get();
      snap.docs.forEach((doc) => appointments.push({ ...(doc.data() as Omit<ReminderAppointment, "id">), id: doc.id }));
    }

    const eventsSnap = await db
      .collection("marketingEvents")
      .where("startAt", ">=", windowJson.start)
      .where("startAt", "<", windowJson.end)
      .get();
    const events: ReminderEvent[] = eventsSnap.docs.map((doc) => ({
      ...(doc.data() as Omit<ReminderEvent, "id">),
      id: doc.id,
    }));

    const plan: PlannedReminder[] = [
      ...planAppointmentReminders(appointments, window),
      ...planEventReminders(events, window),
    ];

    // Once a day (the run whose window holds 09:00 Manila tomorrow): customers with an installment due then.
    const paymentDay = paymentReminderDay(window);
    if (paymentDay) {
      const balancesSnap = await db
        .collection("accountBalances")
        .where("nextPaymentDate", ">=", paymentDay.start)
        .where("nextPaymentDate", "<", paymentDay.end)
        .get();
      plan.push(...planPaymentReminders(balancesSnap.docs.map((doc) => ({ ...doc.data(), id: doc.id })), paymentDay.date, formatCurrency));
    }

    if (dryRun) {
      return NextResponse.json({ dryRun: true, window: windowJson, reminders: plan });
    }

    // Also on each run: staff work-mail forwards whose inbox was confirmed since (see staffMailServer).
    const routing = getEmailRoutingConfig();
    if (routing) await activatePendingForwards(db, routing).catch((err: unknown) => console.warn("[cron/reminders] forwarding activation failed", err));

    let sent = 0;
    for (const reminder of plan) {
      const uids: string[] = [];
      if ("uids" in reminder.recipients) {
        for (const uid of reminder.recipients.uids) {
          const user = await db.collection("users").doc(uid).get();
          const data = user.data();
          if (user.exists && data?.role === "client" && data?.archived !== true) uids.push(uid);
        }
      } else {
        const snap = await db.collection("users").where("role", "in", reminder.recipients.roles).get();
        snap.docs.forEach((doc) => {
          if (doc.data().archived !== true) uids.push(doc.id);
        });
      }
      if (uids.length === 0) continue;

      const batch = db.batch();
      for (const uid of uids) {
        batch.set(db.collection("notifications").doc(), {
          ...reminder.notification,
          uid,
          read: false,
          createdAt: FieldValue.serverTimestamp(),
        });
      }
      await batch.commit();
      sent += uids.length;
      await pushToUids(app, uids, reminder.notification);
      // QG-9: the reminder reaches a customer's inbox too. Staff are skipped inside.
      if (EMAILED_NOTICE_TYPES.has(String(reminder.notification.type))) {
        await Promise.all(
          uids.map((uid) =>
            emailCustomerNotice(db, uid, {
              title: String(reminder.notification.title ?? "Philview reminder"),
              message: String(reminder.notification.message ?? ""),
            }),
          ),
        );
      }
    }

    return NextResponse.json({ window: windowJson, planned: plan.length, sent });
  } catch (err) {
    console.error("[cron/reminders]", err);
    return NextResponse.json({ error: "Internal error", window: windowJson }, { status: 500 });
  }
}
