import type { App } from "firebase-admin/app";
import { FieldValue, type Firestore } from "firebase-admin/firestore";
import { pushToUids } from "./serverPush";

/**
 * Server-only: one notification per active (non-archived) user holding any of `roles`, then the
 * push -- record first, push second, as `/api/notify-role` does. Best-effort: it logs and never
 * throws, because every caller has already done the real work the notice is about.
 */
export async function notifyRolesServer(
  app: App,
  db: Firestore,
  roles: string[],
  notification: { type: string; title: string; message: string; relatedId?: string },
  logTag: string,
): Promise<void> {
  try {
    const snap = await db.collection("users").where("role", "in", roles).get();
    const uids = snap.docs.filter((user) => user.data().archived !== true).map((user) => user.id);
    if (uids.length === 0) return;
    const batch = db.batch();
    for (const uid of uids) {
      batch.set(db.collection("notifications").doc(), { ...notification, uid, read: false, createdAt: FieldValue.serverTimestamp() });
    }
    await batch.commit();
    await pushToUids(app, uids, notification);
  } catch (err) {
    console.warn(`[${logTag}] role notices not written`, err);
  }
}
