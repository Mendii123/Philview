import { NextResponse } from "next/server";
import { getApps, initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { getFirestore, FieldValue } from "firebase-admin/firestore";
import { emailCustomerNotice, EMAILED_NOTICE_TYPES } from "@/lib/customerEmail";
import { pushToUids } from "@/lib/serverPush";
import { secondFactorSatisfied } from "@/lib/staffSecondFactor";
import type { Firestore } from "firebase-admin/firestore";

/**
 * Types whose identical UNREAD notice to the same recipient is dropped (Bench, 2026-10-03: one
 * "New Interior Request" per review). Production held 12 identical notices for ONE interior request
 * because every Android submit -- including every installed APK -- posts the same notice to every
 * director. Only this type: two separate inquiries can legitimately share wording. A notice the
 * recipient already READ never suppresses a new one. Equality-only filters, so no composite index.
 */
const DEDUPE_UNREAD_TYPES = new Set(["interior_request"]);

/**
 * Only a notice from the SAME sender counts (security review, 2026-10-03): the message carries no
 * customer name, so matching on text alone let one customer's submit suppress another customer's
 * for the same property, and let anyone pre-empt someone else's notice. A deduped-type notice
 * therefore records `senderUid`; one written before this change has none and never suppresses.
 */
async function hasUnreadDuplicate(
  db: Firestore,
  uid: string,
  notification: Record<string, unknown>,
  senderUid: string
): Promise<boolean> {
  if (!DEDUPE_UNREAD_TYPES.has(String(notification.type))) return false;
  const snap = await db
    .collection("notifications")
    .where("uid", "==", uid)
    .where("type", "==", notification.type)
    .where("read", "==", false)
    .get();
  return snap.docs.some((d) => {
    const n = d.data();
    return n.senderUid === senderUid && n.title === notification.title && n.message === notification.message;
  });
}

/** `senderUid` is stored only on deduped types -- the one place it is needed. */
const senderFields = (notification: Record<string, unknown>, senderUid: string) =>
  DEDUPE_UNREAD_TYPES.has(String(notification.type)) ? { senderUid } : {};

function getAdminApp() {
  if (getApps().length > 0) return getApps()[0]!;
  return initializeApp();
}

// Which target roles each caller role may fan a notification out to, derived from the
// app's actual call sites (src/lib/inquiries.ts, src/lib/appointments.ts,
// AccountantDashboard.tsx, DirectorDashboard.tsx) — not an arbitrary policy. Any caller role
// not listed here (owner, broker, marketing) has no legitimate use of role-targeting today.
const ROLE_ALLOWED_TARGET_ROLES: Record<string, string[]> = {
  client: ["broker", "accountant", "marketing", "director"],
  accountant: ["owner", "director"],
  director: ["owner"],
};

// Which caller roles may notify a specific user by uid, again derived from real call sites
// rather than invented policy: the accountant's quotation flow, and appointment status
// updates raised from the broker, marketing and accountant dashboards
// (src/lib/appointments.ts updateAppointmentStatus -> createNotification). Director and owner
// are included because they already act across every dashboard. Note `client` is absent, and
// the target is separately constrained to role "client" below, so this path can neither be
// used by a customer nor aimed at staff.
const UID_TARGETING_ROLES = ["accountant", "broker", "marketing", "director", "owner"];

// B84: the ONE case where a staff uid is a legitimate target, and it stays deliberately narrow.
//
// Archive/restore is the only flow whose notification is ABOUT a staff member, raised by exactly
// two call sites (CompanyOwnerDashboard.toggleArchiveDirector, DirectorDashboard.toggleArchiveStaff).
// Before this, both were 403'd by the `role !== "client"` check below and the failure was invisible,
// because the client helpers are fire-and-forget — so "Account Restored" never reached any staff
// member. The archive half is gone entirely now (an archived user is signed out and cannot read it),
// which is why only a restore ever arrives here.
//
// This mirrors canDeleteStaffAccount()'s one-level-down hierarchy rather than inventing a second
// policy: owner acts on a director, director acts on the three staff roles it manages. Anything
// wider would hand back the forgery surface B40 closed. Gated on type === "account" as well, so a
// widened audience cannot be reused to push, say, a financial notice at a colleague.
const ACCOUNT_NOTICE_TARGET_ROLES: Record<string, string[]> = {
  owner: ["director"],
  director: ["broker", "accountant", "marketing"],
};

/**
 * Code picks the team for an appointment notice, the way `departmentForTopic()` does for a hand-off.
 * Every client (web, and every installed APK) sends broker + director + marketing for any
 * appointment, so Marketing's bell filled with viewings it cannot see or confirm and Accounting was
 * never told about its own (QA 2026-10-13). The appointment's own `department` decides instead, and
 * the Director, who sees every department, is always included. Fixed here once so no APK is needed.
 */
export function appointmentNoticeRoles(department: unknown): string[] {
  const team = department === "accountant" || department === "marketing" ? department : "broker";
  return [team, "director"];
}

/**
 * The Director oversees every department (mock defense 2026-10-21, M1), so a customer's inquiry or
 * document request reaches the Director as well as the team it is for -- decided here, so every
 * installed APK gets it without an update.
 */
const DIRECTOR_OVERSIGHT_TYPES = new Set(["inquiry", "document_request"]);
export function clientNoticeRoles(type: unknown, roles: string[]): string[] {
  return DIRECTOR_OVERSIGHT_TYPES.has(String(type)) && !roles.includes("director") ? [...roles, "director"] : roles;
}

export async function POST(req: Request) {
  try {
    const authHeader = req.headers.get("Authorization");
    const idToken = authHeader?.replace("Bearer ", "");
    if (!idToken) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const app = getAdminApp();

    let callerUid: string;
    try {
      const decoded = await getAuth(app).verifyIdToken(idToken);
      if (!secondFactorSatisfied(decoded)) {
        return NextResponse.json({ error: "Second factor required" }, { status: 403 });
      }
      callerUid = decoded.uid;
    } catch {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = (await req.json()) as {
      roles?: string[];
      uids?: string[];
      notification: Record<string, unknown>;
    };

    if (!body.notification || (!Array.isArray(body.roles) && !Array.isArray(body.uids))) {
      return NextResponse.json({ error: "Invalid request" }, { status: 400 });
    }

    // The staff member's own words, for the email only: the bell and the push keep their short line.
    const { detail, ...notification } = body.notification;
    body.notification = notification;

    const db = getFirestore(app);

    const callerSnap = await db.collection("users").doc(callerUid).get();
    const callerRole = typeof callerSnap.data()?.role === "string" ? callerSnap.data()!.role : "client";

    const batch = db.batch();
    let count = 0;
    // Collected alongside the batch so the push targets exactly the users who were written to,
    // rather than re-deriving the audience and risking the two drifting apart.
    const targetUids: string[] = [];

    if (Array.isArray(body.uids) && body.uids.length > 0) {
      // Team QA 2026-10-25: anyone may send an ACCOUNT notice to THEMSELVES ("your account details were
      // changed"), so a profile or password change shows in the bell and, on Android, as a push. Only the
      // caller's own inbox, so it hands back nothing B40 closed.
      const selfAccountNotice =
        body.notification.type === "account" && body.uids.length === 1 && body.uids[0] === callerUid;
      // Otherwise staff-only, and only ever aimed at a customer (enforced per-target below).
      if (!selfAccountNotice && !UID_TARGETING_ROLES.includes(callerRole)) {
        return NextResponse.json({ error: "Forbidden" }, { status: 403 });
      }
      for (const uid of body.uids) {
        const userDoc = await db.collection("users").doc(uid).get();
        if (!userDoc.exists || userDoc.data()?.archived === true) continue;
        const targetRole = userDoc.data()?.role;
        if (targetRole !== "client" && !selfAccountNotice) {
          // B84: a staff target is allowed only for an account notice, and only down the
          // hierarchy above. Everything else still 403s the whole request, as before.
          const allowedStaffTargets =
            body.notification?.type === "account"
              ? ACCOUNT_NOTICE_TARGET_ROLES[callerRole] ?? []
              : [];
          if (typeof targetRole !== "string" || !allowedStaffTargets.includes(targetRole)) {
            return NextResponse.json({ error: "Forbidden" }, { status: 403 });
          }
        }
        if (await hasUnreadDuplicate(db, uid, body.notification, callerUid)) continue;
        const ref = db.collection("notifications").doc();
        batch.set(ref, {
          ...body.notification,
          ...senderFields(body.notification, callerUid),
          uid,
          read: false,
          createdAt: FieldValue.serverTimestamp(),
        });
        count++;
        targetUids.push(uid);
      }
    } else if (Array.isArray(body.roles) && body.roles.length > 0) {
      const allowedRoles = ROLE_ALLOWED_TARGET_ROLES[callerRole] ?? [];
      const disallowed = body.roles.filter((role) => !allowedRoles.includes(role));
      if (disallowed.length > 0) {
        return NextResponse.json({ error: "Forbidden" }, { status: 403 });
      }
      let targetRoles = body.roles;
      if (callerRole === "client" && body.notification.type === "appointment" && typeof body.notification.relatedId === "string") {
        try {
          const appointment = await db.collection("appointments").doc(body.notification.relatedId).get();
          // Only the caller's own appointment may redirect the notice; anything else keeps the roles sent.
          if (appointment.exists && appointment.data()?.userId === callerUid) {
            targetRoles = appointmentNoticeRoles(appointment.data()?.department);
          }
        } catch (err) {
          console.warn("[notify-role] could not read the appointment's department; using the roles sent", err);
        }
      }
      if (callerRole === "client") targetRoles = clientNoticeRoles(body.notification.type, targetRoles);
      const snap = await db
        .collection("users")
        .where("role", "in", targetRoles)
        .get();
      for (const userDoc of snap.docs) {
        if (userDoc.data().archived === true) continue;
        if (await hasUnreadDuplicate(db, userDoc.id, body.notification, callerUid)) continue;
        const ref = db.collection("notifications").doc();
        batch.set(ref, {
          ...body.notification,
          ...senderFields(body.notification, callerUid),
          uid: userDoc.id,
          read: false,
          createdAt: FieldValue.serverTimestamp(),
        });
        count++;
        targetUids.push(userDoc.id);
      }
    }

    if (count > 0) await batch.commit();

    // After the commit and never before it: the in-app notification is the record, and it must
    // exist before anyone is told to go and look at it.
    await pushToUids(app, targetUids, body.notification);

    // QG-9: a staff response also reaches the customer's inbox. `emailCustomerNotice()` skips anyone
    // who is not a customer and never throws. Awaited: Cloud Run may freeze the instance after replying.
    if (callerRole !== "client" && Array.isArray(body.uids) && EMAILED_NOTICE_TYPES.has(String(notification.type))) {
      await Promise.all(
        targetUids.map((uid) =>
          emailCustomerNotice(
            db,
            uid,
            { title: String(notification.title ?? "Philview update"), message: String(notification.message ?? "") },
            typeof detail === "string" ? detail : undefined,
          ),
        ),
      );
    }

    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("[notify-role]", err);
    return NextResponse.json({ error: "Internal error" }, { status: 500 });
  }
}
