import { doc, runTransaction, serverTimestamp } from "firebase/firestore";
import { db } from "@/lib/firebaseClient";
import { createNotification } from "@/lib/notifications";

export type InteriorRequestStatus = "Pending" | "Approved" | "Rejected";

/**
 * The Director's decision on a customer's interior design, plus the one notification it owes them.
 *
 * **Idempotent per decision (QA #14).** A customer was pushed "approved" five identical times: the
 * review card kept offering Approve after the first one landed, and every click wrote the doc and
 * sent another notification. The decision is now a transaction that reads the CURRENT status and
 * does nothing at all -- no write, no notification -- when it already equals the target. That
 * holds against a second tab, a stale card or a double submit, not just this component's own
 * buttons. A real change of mind (Approved -> Rejected) still goes through and still notifies.
 *
 * Returns `true` when the decision was recorded and the customer notified, `false` when the request
 * already had that status. Throws when the request does not exist or the write fails.
 *
 * The notification names what was decided -- the property, from the document itself rather than
 * the caller's copy -- so two notifications about two designs never read identically.
 */
export async function respondToInteriorRequest(
  id: string,
  status: "Approved" | "Rejected",
  options: { staffNote?: string; respondedBy?: string; respondedByName?: string; notifyUid: string; propertyName?: string }
): Promise<boolean> {
  const ref = doc(db, "interiors", id);
  const outcome = await runTransaction(db, async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists()) throw new Error(`Interior request ${id} not found`);
    const current = snap.data({ serverTimestamps: 'estimate' }) as { status?: unknown; propertyName?: unknown; userId?: unknown };
    const docPropertyName = typeof current.propertyName === "string" ? current.propertyName.trim() : "";
    const docUserId = typeof current.userId === "string" ? current.userId : "";
    if (current.status === status) return { changed: false as const };
    tx.update(ref, {
      status,
      staffNote: options.staffNote ?? "",
      respondedBy: options.respondedBy ?? null,
      respondedByName: options.respondedByName ?? null,
      respondedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return { changed: true as const, propertyName: docPropertyName, userId: docUserId };
  });
  if (!outcome.changed) return false;

  const label = status === "Approved" ? "approved" : "rejected";
  const propertyName = outcome.propertyName || options.propertyName?.trim() || "";
  const decidedBy = options.respondedByName?.trim();
  await createNotification({
    uid: options.notifyUid || outcome.userId,
    type: "interior_request",
    title: `Interior Design ${status}`,
    message:
      `Your interior design${propertyName ? ` for ${propertyName}` : ""} has been ${label}` +
      `${decidedBy ? ` by ${decidedBy}` : ""}.` +
      `${options.staffNote ? ` Note: ${options.staffNote}` : ""}`,
    relatedId: id,
  });
  return true;
}
