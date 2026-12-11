import {
  addDoc,
  collection,
  doc,
  getDocs,
  onSnapshot,
  query,
  updateDoc,
  where,
  serverTimestamp,
  type DocumentData,
  type QueryDocumentSnapshot,
} from "firebase/firestore";
import { db } from "./firebaseClient";
import { createNotification, createNotificationsForRole } from "./notifications";
import { DOCUMENT_REQUEST_TYPES, type DocumentRequestType } from "./documentRequestTypes";

// Scope §13.7 ("Document Requests"): customers request a photocopy of a specific
// legal/financial document; the accountant (owner of contracts/payment records)
// approves or rejects, then marks it delivered. Deliberately UI-driven, no AI
// involvement — the thesis's "no autonomous AI approvals" rule applies here too.

// The type list lives in ./documentRequestTypes (pure) so Philip's server-side corpus can list it.
export { DOCUMENT_REQUEST_TYPES, documentRequestProblem } from "./documentRequestTypes";
export type { DocumentRequestType } from "./documentRequestTypes";

/**
 * `cancelled` is the customer's own withdrawal, allowed only from `requested` (firestore.rules).
 * `unknown` is what the mapper gives a stored value outside this list -- never `requested`, which
 * would offer the customer a Cancel button, and never a finished state.
 */
export type DocumentRequestStatus = "requested" | "approved" | "rejected" | "delivered" | "cancelled" | "unknown";

const KNOWN_STATUSES: readonly DocumentRequestStatus[] = ["requested", "approved", "rejected", "delivered", "cancelled"];

export type DocumentRequestRecord = {
  id: string;
  customerId: string;
  customerName?: string;
  customerEmail?: string;
  documentType: DocumentRequestType;
  notes?: string;
  status: DocumentRequestStatus;
  staffNote?: string;
  respondedBy?: string;
  respondedByName?: string;
  createdAt?: Date;
  updatedAt?: Date;
  respondedAt?: Date;
  cancelledAt?: Date;
  /** Staff cleared this from their own history list. Never hides it from the customer. */
  dismissedByStaff?: boolean;
};

const coerceDate = (value: unknown): Date | undefined => {
  if (!value) return undefined;
  if (value instanceof Date) return value;
  if (typeof value === "object") {
    const candidate = value as { toDate?: () => Date; seconds?: number };
    if (typeof candidate.toDate === "function") return candidate.toDate();
    if (typeof candidate.seconds === "number") return new Date(candidate.seconds * 1000);
  }
  return undefined;
};

export const mapDocumentRequestDoc = (
  snapshot: Pick<QueryDocumentSnapshot<DocumentData, DocumentData>, "id" | "data">
): DocumentRequestRecord => {
  const data = snapshot.data({ serverTimestamps: 'estimate' });
  return {
    id: snapshot.id,
    customerId: String(data.customerId ?? ""),
    customerName: typeof data.customerName === "string" ? data.customerName : undefined,
    customerEmail: typeof data.customerEmail === "string" ? data.customerEmail : undefined,
    documentType: (DOCUMENT_REQUEST_TYPES as readonly string[]).includes(data.documentType)
      ? (data.documentType as DocumentRequestType)
      : "Other",
    notes: typeof data.notes === "string" ? data.notes : undefined,
    dismissedByStaff: data.dismissedByStaff === true,
    status:
      data.status === undefined || data.status === null
        ? "requested"
        : KNOWN_STATUSES.find((known) => known === data.status) ?? "unknown",
    staffNote: typeof data.staffNote === "string" ? data.staffNote : undefined,
    respondedBy: typeof data.respondedBy === "string" ? data.respondedBy : undefined,
    respondedByName: typeof data.respondedByName === "string" ? data.respondedByName : undefined,
    createdAt: coerceDate(data.createdAt),
    updatedAt: coerceDate(data.updatedAt),
    respondedAt: coerceDate(data.respondedAt),
    cancelledAt: coerceDate(data.cancelledAt),
  };
};

/** What the customer's My Documents list calls each status. Every status named -- no fall-through. */
export function customerDocumentStatusLabel(status: DocumentRequestStatus): string {
  switch (status) {
    case "requested":
      return "Awaiting review";
    case "approved":
      return "Approved — preparing";
    case "rejected":
      return "Rejected";
    case "delivered":
      return "Delivered";
    case "cancelled":
      return "Cancelled by you";
    default:
      return "Status unavailable";
  }
}

/**
 * The customer withdraws a request the accountant has not acted on yet (Bench, 2026-10-03: only
 * `requested`). Writes exactly the three keys `firestore.rules` allows a customer to change, then
 * tells the accountants with `relatedId`, so their notice opens THAT request (notificationFocus).
 * The notice is best-effort: a failure never undoes the cancel. Android: `cancelDocumentRequest`
 * in FirestoreRepository.kt.
 */
export async function cancelDocumentRequest(
  req: Pick<DocumentRequestRecord, "id" | "status" | "documentType" | "customerName">
): Promise<void> {
  if (req.status !== "requested") {
    throw new Error("Only a request that has not been acted on yet can be cancelled.");
  }
  await updateDoc(doc(db, "documentRequests", req.id), {
    status: "cancelled",
    cancelledAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  try {
    await createNotificationsForRole(["accountant"], {
      type: "document_request",
      title: "Document Request Cancelled",
      message: `${req.customerName || "A customer"} cancelled their request for a copy of: ${req.documentType}.`,
      relatedId: req.id,
    });
  } catch (notifyError) {
    console.warn("[documentRequests] Failed to notify accountant of cancellation:", notifyError);
  }
}

export async function createDocumentRequest(input: {
  customerId: string;
  customerName?: string;
  customerEmail?: string;
  documentType: DocumentRequestType;
  notes?: string;
}): Promise<string> {
  if (!input.customerId) throw new Error("Customer is required.");
  if (!(DOCUMENT_REQUEST_TYPES as readonly string[]).includes(input.documentType)) {
    throw new Error("Invalid document type.");
  }

  const ref = await addDoc(collection(db, "documentRequests"), {
    customerId: input.customerId,
    customerName: input.customerName ?? "",
    customerEmail: input.customerEmail ?? "",
    documentType: input.documentType,
    notes: input.notes ?? "",
    status: "requested",
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  try {
    await createNotificationsForRole(["accountant"], {
      type: "document_request",
      title: "New Document Request",
      message: `${input.customerName ?? "A customer"} requested a copy of: ${input.documentType}.`,
      relatedId: ref.id,
    });
  } catch (notifyError) {
    console.warn("[documentRequests] Failed to notify accountant of new request:", notifyError);
  }

  return ref.id;
}

export async function fetchDocumentRequestsForUser(uid: string): Promise<DocumentRequestRecord[]> {
  const snap = await getDocs(query(collection(db, "documentRequests"), where("customerId", "==", uid)));
  return snap.docs
    .map(mapDocumentRequestDoc)
    .sort((a, b) => (b.createdAt?.getTime() ?? 0) - (a.createdAt?.getTime() ?? 0));
}

/**
 * The customer's own requests, live (team QA 2026-10-25: My Documents showed an accountant's approval
 * only after a reload). Returns the unsubscribe; the caller cleans up on unmount.
 */
export function subscribeToDocumentRequestsForUser(
  uid: string,
  onData: (records: DocumentRequestRecord[]) => void,
  onError: (error: Error) => void,
): () => void {
  return onSnapshot(
    query(collection(db, "documentRequests"), where("customerId", "==", uid)),
    (snap) =>
      onData(snap.docs.map(mapDocumentRequestDoc).sort((a, b) => (b.createdAt?.getTime() ?? 0) - (a.createdAt?.getTime() ?? 0))),
    onError,
  );
}

export async function fetchAllDocumentRequests(): Promise<DocumentRequestRecord[]> {
  const snap = await getDocs(collection(db, "documentRequests"));
  return snap.docs
    .map(mapDocumentRequestDoc)
    .sort((a, b) => (b.createdAt?.getTime() ?? 0) - (a.createdAt?.getTime() ?? 0));
}

export async function respondToDocumentRequest(
  id: string,
  status: "approved" | "rejected" | "delivered",
  options: { staffNote?: string; respondedBy?: string; respondedByName?: string; notifyUid: string; documentType?: string }
): Promise<void> {
  const ref = doc(db, "documentRequests", id);
  await updateDoc(ref, {
    status,
    staffNote: options.staffNote ?? "",
    respondedBy: options.respondedBy ?? null,
    respondedByName: options.respondedByName ?? null,
    respondedAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  try {
    // §4.4 -- history, so a later status change with no note supplied (e.g.
    // approved -> delivered) never ERASES a previous note via `staffNote ?? ""`.
    // Best-effort: the status update above already succeeded.
    await addDoc(collection(db, "documentRequests", id, "staffNotes"), {
      note: options.staffNote ?? "",
      status,
      respondedBy: options.respondedBy ?? null,
      respondedByName: options.respondedByName ?? null,
      createdAt: serverTimestamp(),
    });
  } catch (historyError) {
    console.warn("[documentRequests] Failed to record note history:", historyError);
  }
  const label =
    status === "approved" ? "approved" : status === "rejected" ? "rejected" : "marked as delivered";
  const requestPart = options.documentType ? ` for ${options.documentType}` : "";
  await createNotification({
    uid: options.notifyUid,
    type: "document_request",
    title: "Document Request Update",
    message: `Your document request${requestPart} has been ${label}.${options.staffNote ? ` Note: ${options.staffNote}` : ""}`,
    relatedId: id,
  });
}

/**
 * Staff-side "remove from history" — a FLAG, never a delete.
 *
 * Mirrors `dismissedByClient` on appointments exactly, and for the same reason: the record is
 * evidence of a conversation the CUSTOMER also has a copy of. A staff member clearing their own
 * history must not erase the customer's view of the reply they were given, and a `deleteDoc` here
 * would do exactly that, irreversibly, from a button in a list.
 *
 * So each side hides its own view and neither can hide the other's. No `firestore.rules` change was
 * needed — staff already hold an unrestricted `allow update` on this collection — which also means
 * nothing here depends on a rules deploy.
 */
export async function dismissDocumentRequestForStaff(requestId: string): Promise<void> {
  await updateDoc(doc(db, "documentRequests", requestId), {
    dismissedByStaff: true,
    updatedAt: serverTimestamp(),
  });
}

export async function restoreDocumentRequestForStaff(requestId: string): Promise<void> {
  await updateDoc(doc(db, "documentRequests", requestId), {
    dismissedByStaff: false,
    updatedAt: serverTimestamp(),
  });
}
