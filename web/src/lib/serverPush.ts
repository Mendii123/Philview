import type { App } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
import { getMessaging } from "firebase-admin/messaging";

// Server-only: shared by `/api/notify-role` and `/api/cron/reminders`, so both reach a phone the same way.
/**
 * Pushes the same notification to every device the target users have registered, so a customer
 * hears about a confirmed appointment without opening the app.
 *
 * Three decisions worth knowing before changing this:
 *
 * 1. It is deliberately NON-FATAL and runs after `batch.commit()`. The Firestore document is the
 *    record of the notification; the push is only the interruption. A customer whose push fails
 *    still sees the item in the app, so a failure here must never turn a successful notify into an
 *    error response.
 *
 * 2. DATA-ONLY, not a `notification` payload. Android draws these itself in
 *    `PhilviewMessagingService`, which makes delivery identical whether the app is foreground,
 *    backgrounded or closed. A `notification` payload is rendered by the system only in the last
 *    two cases and is silently swallowed in the first.
 *
 * 3. Dead tokens are PRUNED here. FCM tokens are invalidated by reinstalls and data clears, and
 *    nothing else in the system would ever remove them, so the subcollection would grow forever and
 *    every send would get slower. The two `messaging/*` codes below are the ones FCM documents as
 *    permanently unusable; every other failure (rate limits, transient unavailability) is left
 *    alone precisely because the token may still be good.
 */
export async function pushToUids(
  app: App,
  uids: string[],
  notification: Record<string, unknown>
): Promise<void> {
  if (uids.length === 0) return;

  const db = getFirestore(app);
  const title = typeof notification.title === "string" ? notification.title : "Philview";
  const message = typeof notification.message === "string" ? notification.message : "";
  if (!message) return;

  for (const uid of uids) {
    try {
      const tokensSnap = await db.collection("users").doc(uid).collection("fcmTokens").get();
      if (tokensSnap.empty) continue;

      const docIdByToken = new Map<string, string>();
      tokensSnap.docs.forEach((doc) => {
        const token = doc.data()?.token;
        if (typeof token === "string" && token) docIdByToken.set(token, doc.id);
      });
      const tokens = [...docIdByToken.keys()];
      if (tokens.length === 0) continue;

      const response = await getMessaging(app).sendEachForMulticast({
        tokens,
        // Every value must be a string; FCM rejects a data payload containing anything else.
        data: {
          title,
          body: message,
          type: typeof notification.type === "string" ? notification.type : "system",
          relatedId: typeof notification.relatedId === "string" ? notification.relatedId : "",
        },
        android: { priority: "high" },
      });

      const stale: string[] = [];
      response.responses.forEach((result, index) => {
        if (result.success) return;
        const code = result.error?.code;
        if (
          code === "messaging/registration-token-not-registered" ||
          code === "messaging/invalid-registration-token"
        ) {
          const token = tokens[index];
          if (token) stale.push(token);
        }
      });

      await Promise.all(
        stale.map((token) =>
          db
            .collection("users")
            .doc(uid)
            .collection("fcmTokens")
            .doc(docIdByToken.get(token)!)
            .delete()
        )
      );
    } catch (err) {
      // Per-user, so one unreachable customer cannot stop the rest being notified.
      console.error("[notify-role] push failed for", uid, err);
    }
  }
}
