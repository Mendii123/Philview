import { collection, doc, onSnapshot, query, updateDoc, where, type Unsubscribe } from "firebase/firestore";
import { auth, db } from "./firebaseClient";
import type { PendingApproval } from "@/types/pendingApproval";

const COLLECTION = "pendingApprovals";

/**
 * Every approval request, any status, for the Director's activity review: who submitted what
 * (`submittedByName` / `submittedByRole`) and who decided it (`reviewedByName`). Read is
 * owner/director only in `firestore.rules`, so only those dashboards may call this.
 */
export function subscribeToApprovalHistory(
  onUpdate: (approvals: PendingApproval[]) => void,
  onError?: (error: Error) => void
): Unsubscribe {
  return onSnapshot(
    collection(db, COLLECTION),
    (snap) => onUpdate(snap.docs.map((d) => ({ id: d.id, ...d.data({ serverTimestamps: 'estimate' }) }) as PendingApproval)),
    (error) => onError?.(error)
  );
}

/**
 * The caller's own submissions, any status, so a submitter sees what is still waiting for approval
 * (QA 2026-10-20: a recorded transaction "did not appear" because the ledger only shows approved
 * ones). Filtered on `submittedBy` because that is the only read the rules grant a non-privileged
 * submitter.
 */
export function subscribeToMySubmissions(
  uid: string,
  onUpdate: (approvals: PendingApproval[]) => void,
  onError?: (error: Error) => void
): Unsubscribe {
  return onSnapshot(
    query(collection(db, COLLECTION), where("submittedBy", "==", uid)),
    (snap) => onUpdate(snap.docs.map((d) => ({ id: d.id, ...d.data({ serverTimestamps: 'estimate' }) }) as PendingApproval)),
    (error) => onError?.(error)
  );
}

/**
 * Carries out the caller's own activity record at once (Bench, 2026-10-21: no staff activity waits
 * for the Owner). The accountant writes the `pendingApprovals/` document as before -- it is the
 * activity log -- and this asks `/api/approve-pending` to execute it, the same server code an
 * approval used to run. Never throws: a failure leaves the record pending, and the accountant's
 * "Not saved yet" row offers it again.
 */
export async function carryOutOwnSubmission(pendingId: string): Promise<{ ok: boolean; error?: string }> {
  try {
    const idToken = await auth.currentUser?.getIdToken();
    if (!idToken) return { ok: false, error: "You are signed out." };
    const res = await fetch("/api/approve-pending", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${idToken}` },
      body: JSON.stringify({ pendingId, action: "approve" }),
    });
    const data = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string };
    return data.ok ? { ok: true } : { ok: false, error: data.error ?? `The server answered ${res.status}.` };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : "Network error." };
  }
}

/**
 * Withdraws a request still waiting for a decision. Recorded as `rejected` with the reason rather
 * than deleted, so the approver's page drops it and the history says why. Writes exactly the keys
 * the `pendingApprovals` update rule allows (status, reviewedBy, reviewedByName, reviewedAt,
 * rejectionReason).
 */
export async function withdrawPendingApproval(
  id: string,
  reviewer: { id: string; name: string },
  reason: string
): Promise<void> {
  await updateDoc(doc(db, COLLECTION, id), {
    status: "rejected",
    reviewedBy: reviewer.id,
    reviewedByName: reviewer.name,
    reviewedAt: new Date().toISOString(),
    rejectionReason: reason,
  });
}
