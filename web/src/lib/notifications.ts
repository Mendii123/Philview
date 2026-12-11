import {
  collection,
  doc,
  getDocs,
  query,
  updateDoc,
  where,
  writeBatch,
} from "firebase/firestore";
import { db, auth } from "./firebaseClient";

export interface AppNotification {
  id: string;
  uid: string;
  type: "appointment" | "inquiry" | "financial" | "interior" | "account" | "system" | "payment_reminder" | "document_request" | "interior_request" | "marketing_event";
  title: string;
  message: string;
  read: boolean;
  createdAt: Date;
  relatedId?: string;
}

/** `detail` is the staff member's own words, for the customer's email only (never stored on the notice). */
type NotificationInput = Omit<AppNotification, "id" | "read" | "createdAt"> & { detail?: string };

/**
 * Sends one notification to a single user.
 *
 * B40: this used to addDoc straight into `notifications` from the browser, which forced the
 * Firestore rule to allow any signed-in user to create a notification addressed to anyone —
 * i.e. a customer could forge a "Payment received" into another customer's inbox. It now goes
 * through the same authenticated server route the role/uid fan-outs already used, so the rule
 * can deny client creates outright. The route verifies the caller's ID token, reads their role
 * from Firestore rather than trusting the request, and only permits staff to target a customer.
 */
export async function createNotification(data: NotificationInput): Promise<void> {
  const { uid, ...rest } = data;
  await createNotificationsForUids([uid], rest);
}

/**
 * B84: log a rejected notify instead of discarding it in silence.
 *
 * These helpers stay deliberately NON-THROWING, and that is not an oversight — every archive and
 * restore caller wraps its Firestore write AND this call in one try/catch whose catch rolls back
 * the local state and shows an error. Throwing here would make a failed notification undo a write
 * that actually succeeded, turning a cosmetic problem into a data-integrity one. The control-flow
 * contract is therefore unchanged; only the silence is fixed.
 *
 * That silence is exactly what let B84 sit from B40 (2026-08-09) to 2026-09-12: the route was
 * 403'ing every staff-targeted restore and nothing, anywhere, said so.
 */
function logNotifyFailure(res: Response, target: string): void {
  if (res.ok) return;
  console.error(
    `[notifications] /api/notify-role rejected a notification for ${target}: ` +
      `${res.status} ${res.statusText}. The Firestore write that triggered it still succeeded.`
  );
}

export async function createNotificationsForRole(
  roles: string[],
  data: Omit<NotificationInput, "uid">
): Promise<void> {
  try {
    const idToken = await auth.currentUser?.getIdToken();
    if (!idToken) return;
    const res = await fetch("/api/notify-role", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify({ roles, notification: data }),
    });
    logNotifyFailure(res, `roles [${roles.join(", ")}]`);
  } catch {
    // Non-fatal
  }
}

export async function createNotificationsForUids(
  uids: string[],
  data: Omit<NotificationInput, "uid">
): Promise<void> {
  try {
    const idToken = await auth.currentUser?.getIdToken();
    if (!idToken) return;
    const res = await fetch("/api/notify-role", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify({ uids, notification: data }),
    });
    logNotifyFailure(res, `uids [${uids.join(", ")}]`);
  } catch {
    // Non-fatal
  }
}

export async function markNotificationRead(notificationId: string): Promise<void> {
  try {
    await updateDoc(doc(db, "notifications", notificationId), { read: true });
  } catch {
    // Non-fatal
  }
}

export async function markAllNotificationsRead(uid: string): Promise<void> {
  try {
    const snap = await getDocs(
      query(
        collection(db, "notifications"),
        where("uid", "==", uid),
        where("read", "==", false)
      )
    );
    if (snap.empty) return;
    const batch = writeBatch(db);
    snap.docs.forEach((d) => batch.update(d.ref, { read: true }));
    await batch.commit();
  } catch {
    // Non-fatal
  }
}

/** Firestore caps a batch at 500 writes; stay under it. */
const CLEAR_BATCH_SIZE = 450;

/**
 * "Clear all" in the bell: deletes every notification addressed to `uid` (rules: a user may delete
 * their own, B38). Mirrored by Android's NotificationsScreen. Unlike the other helpers it reports
 * failure (`false`) so the caller can tell the user, but it still never throws.
 */
export async function clearAllNotifications(uid: string): Promise<boolean> {
  try {
    const snap = await getDocs(query(collection(db, "notifications"), where("uid", "==", uid)));
    for (let i = 0; i < snap.docs.length; i += CLEAR_BATCH_SIZE) {
      const batch = writeBatch(db);
      snap.docs.slice(i, i + CLEAR_BATCH_SIZE).forEach((d) => batch.delete(d.ref));
      await batch.commit();
    }
    return true;
  } catch (err) {
    console.warn("[notifications] clear all failed", err);
    return false;
  }
}
