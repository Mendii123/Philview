import {
  addDoc,
  collection,
  doc,
  getDocs,
  onSnapshot,
  query,
  updateDoc,
  serverTimestamp,
  where,
  Timestamp,
  type FirestoreError,
  type QueryDocumentSnapshot,
  type Unsubscribe,
} from "firebase/firestore";
import { auth, db } from "./firebaseClient";
import type { Inquiry } from "@/components/data/mockData";
import { createNotification, createNotificationsForRole } from "./notifications";
import type { UserRole } from "@/types/user";
import { handledByStamp } from "./handledBy";
import { newestFirst } from "./newestFirst";

export type InquiryRecord = Inquiry & {
  userId?: string;
  response?: string;
  /** Staff cleared this from their own history list. Never hides it from the customer. */
  dismissedByStaff?: boolean;
  /** Uid of the staff member who last answered it (`handledByStamp`). */
  handledBy?: string;
  createdAt?: Date;
  updatedAt?: Date;
  /** When staff last answered it, and when it was marked Resolved (mock defense 2026-10-21, M10). */
  respondedAt?: Date;
  resolvedAt?: Date;
};

const stampDate = (value: unknown): Date | undefined => (value instanceof Timestamp ? value.toDate() : undefined);

export async function fetchInquiries(): Promise<InquiryRecord[]> {
  const snap = await getDocs(collection(db, "inquiries"));
  return snap.docs.map(mapStaffInquiryDoc);
}

/**
 * Every inquiry, live (team QA 2026-10-27, QC-7/QC-13): a staff desk sees a new inquiry, and a
 * customer's reply reopening one, without a refresh. Same mapping as `fetchInquiries()`.
 */
export function subscribeInquiries(
  onData: (inquiries: InquiryRecord[]) => void,
  onError: (error: FirestoreError) => void,
): Unsubscribe {
  return onSnapshot(collection(db, "inquiries"), (snap) => onData(newestFirst(snap.docs.map(mapStaffInquiryDoc))), onError);
}

function mapStaffInquiryDoc(d: QueryDocumentSnapshot): InquiryRecord {
  const data = d.data({ serverTimestamps: 'estimate' }) as Partial<InquiryRecord>;
  return {
    id: d.id,
    userId: (data as { userId?: string }).userId,
    clientName: data.clientName ?? "",
    clientEmail: data.clientEmail ?? "",
    propertyId: data.propertyId ?? "",
    propertyName: data.propertyName ?? "",
    message: data.message ?? "",
    date: data.date ?? "",
    status: (data.status as InquiryRecord["status"]) ?? "New",
    response: data.response,
    dismissedByStaff: (data as { dismissedByStaff?: boolean }).dismissedByStaff ?? false,
    department: (data as { department?: Inquiry["department"] }).department,
    createdAt: stampDate((data as { createdAt?: unknown }).createdAt),
    updatedAt: stampDate((data as { updatedAt?: unknown }).updatedAt),
    respondedAt: stampDate((data as { respondedAt?: unknown }).respondedAt),
    resolvedAt: stampDate((data as { resolvedAt?: unknown }).resolvedAt),
  };
}

// Customer-facing: a client's own inquiries, newest first, including any staff response.
// Firestore rules allow this read (inquiries owner match on userId) — see firestore.rules.
export async function fetchInquiriesForUser(uid: string): Promise<InquiryRecord[]> {
  const snap = await getDocs(
    query(collection(db, "inquiries"), where("userId", "==", uid))
  );
  return snap.docs
    .map((d) => {
      const data = d.data({ serverTimestamps: 'estimate' }) as Partial<InquiryRecord> & { createdAt?: Timestamp };
      return {
        id: d.id,
        userId: (data as { userId?: string }).userId,
        clientName: data.clientName ?? "",
        clientEmail: data.clientEmail ?? "",
        propertyId: data.propertyId ?? "",
        propertyName: data.propertyName ?? "",
        message: data.message ?? "",
        date: data.date ?? "",
        status: (data.status as InquiryRecord["status"]) ?? "New",
        response: data.response,
        department: (data as { department?: Inquiry["department"] }).department,
        createdAt: data.createdAt instanceof Timestamp ? data.createdAt.toDate() : undefined,
        respondedAt: stampDate((data as { respondedAt?: unknown }).respondedAt),
        resolvedAt: stampDate((data as { resolvedAt?: unknown }).resolvedAt),
      };
    })
    .sort((a, b) => (b.createdAt?.getTime() ?? 0) - (a.createdAt?.getTime() ?? 0));
}

export async function respondToInquiry(
  id: string,
  response: string,
  status: InquiryRecord["status"] = "Resolved",
  options?: { notifyUid?: string; propertyName?: string; detail?: string }
) {
  const ref = doc(db, "inquiries", id);
  await updateDoc(ref, {
    response,
    status,
    updatedAt: serverTimestamp(),
    respondedAt: serverTimestamp(),
    ...(status === "Resolved" ? { resolvedAt: serverTimestamp() } : {}),
    // Team QA 2026-10-25: a staff reply hands the turn to the customer (src/lib/replyThreads.ts).
    nextReplyBy: "client",
    lastReplyAt: serverTimestamp(),
    ...handledByStamp(),
  });
  try {
    // §4.1 -- history, so a later reply from a different staff member never erases an
    // earlier one. Best-effort like the notification below: the customer-facing write
    // above already succeeded, and losing one history row is a smaller failure than
    // losing the response itself.
    await addDoc(collection(db, "inquiries", id, "responses"), {
      message: response,
      status,
      author: "staff",
      createdAt: serverTimestamp(),
    });
  } catch (historyError) {
    console.warn("[inquiries] Failed to record response history:", historyError);
  }
  if (options?.notifyUid) {
    await createNotification({
      uid: options.notifyUid,
      type: "inquiry",
      title: "Inquiry Response",
      message: `A staff member responded to your inquiry${options.propertyName ? ` about ${options.propertyName}` : ""}.`,
      relatedId: id,
      detail: options.detail,
    });
  }
}

export async function createInquiry(payload: Omit<InquiryRecord, "id" | "createdAt" | "updatedAt">) {
  await addDoc(collection(db, "inquiries"), {
    ...payload,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  const dept = payload.department ?? "broker";
  const rolesToNotify: UserRole[] =
    dept === "accountant" ? ["accountant"] :
    dept === "marketing"  ? ["marketing"] :
                            ["broker"];
  await createNotificationsForRole(rolesToNotify, {
    type: "inquiry",
    title: "New Inquiry",
    message: `${payload.clientName || "A customer"} asked about ${payload.propertyName || "a property"}.`,
  });
}

/**
 * The outcome of a staff member responding to an inquiry.
 *
 * Three states rather than two, because "saved" and "reached the customer" are
 * different things here and conflating them is what made the 2026-08-31 report
 * ("walang respond sa customer") read as a broken response flow. The flow is wired
 * correctly end to end. What is not correct is the silence around two outcomes:
 *
 *  1. `failed` -- every call site used to `await respondToInquiry(...)` bare, with the
 *     dialog close and the optimistic list update sitting on the next lines. A throw
 *     therefore skipped all of them and showed nothing: the dialog just sat there.
 *     Firestore's `updateDoc` resolves on SERVER ack, so a rejection here is a real
 *     server refusal, not a local-cache illusion (B38's lesson, web side).
 *
 *  2. `saved_unreachable` -- an inquiry submitted anonymously through the public
 *     `/api/contact` form carries no `userId` at all. That is deliberate: there is no
 *     owner to grant, so those are staff-only by design. But it means a response to one
 *     is written, is visible to staff, and can NEVER be seen by the person who asked --
 *     `fetchInquiriesForUser` queries `where userId == uid` -- and no notification is
 *     sent, because there is no uid to target. Reporting that as success is the
 *     failure-wearing-a-success-costume shape this codebase keeps paying for.
 *
 * Kept as one function rather than a try/catch copied into all six call sites, because
 * a block hand-rolled six times is how the sixth copy quietly diverges (B65).
 */
export type InquiryResponseOutcome = "sent" | "emailed" | "saved_unreachable" | "failed";

/**
 * The status a staff "Send Response" leaves behind (team QA 2026-10-27, QC-8, Bench): replies are a
 * conversation since 2026-10-25, so answering keeps the inquiry open, waiting on the customer, on the
 * desk's live list. Only "Mark Resolved" (the default of `sendInquiryResponse`) closes it.
 */
export const REPLY_KEEPS_OPEN: InquiryRecord["status"] = "In Progress";

export async function sendInquiryResponse(
  inquiry: Pick<InquiryRecord, "id" | "userId"> & { propertyName?: string },
  response: string,
  status: InquiryRecord["status"] = "Resolved"
): Promise<InquiryResponseOutcome> {
  // "Mark Resolved" passes status Resolved and re-sends the old text: only a real reply is emailed.
  const isReply = status !== "Resolved";
  try {
    await respondToInquiry(inquiry.id, response, status, {
      notifyUid: inquiry.userId,
      propertyName: inquiry.propertyName,
      detail: isReply ? response : undefined,
    });
  } catch {
    return "failed";
  }
  if (inquiry.userId) return "sent";
  return isReply && (await emailContactReply(inquiry.id, response)) ? "emailed" : "saved_unreachable";
}

/** QG-19: a Contact Us inquiry with no account is answered by email. Never throws. */
async function emailContactReply(inquiryId: string, message: string): Promise<boolean> {
  try {
    const idToken = await auth.currentUser?.getIdToken();
    const res = await fetch("/api/contact-reply", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${idToken}` },
      body: JSON.stringify({ inquiryId, message }),
    });
    return res.ok;
  } catch {
    return false;
  }
}

/**
 * Maps an outcome onto the toast level and wording every dashboard should use.
 *
 * `action` exists because two different buttons share this path and one sentence is
 * wrong for one of them: "Send Response" writes what the staff member just typed, while
 * "Mark Resolved" re-sends whatever response is already on the record. Telling someone
 * who clicked Mark Resolved that their "response was sent" describes an action they did
 * not take -- the same reason the Unity editor stopped reporting three different
 * placement outcomes with one success message.
 */
export function inquiryResponseFeedback(
  outcome: InquiryResponseOutcome,
  action: "respond" | "resolve" = "respond"
): { level: "success" | "warning" | "error"; message: string } {
  switch (outcome) {
    case "sent":
      return {
        level: "success",
        message:
          action === "respond"
            ? "Response sent to the customer."
            : "Marked resolved. The customer was notified.",
      };
    case "emailed":
      return { level: "success", message: "Response emailed to the customer." };
    case "saved_unreachable":
      return {
        level: "warning",
        message:
          "Saved, but this inquiry was submitted without an account — the customer cannot see it and was not notified. Reply to them directly.",
      };
    case "failed":
      return {
        level: "error",
        message:
          action === "respond"
            ? "Could not save the response. Nothing was sent — please try again."
            : "Could not mark this resolved. Nothing was saved — please try again.",
      };
  }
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
export async function dismissInquiryForStaff(inquiryId: string): Promise<void> {
  await updateDoc(doc(db, "inquiries", inquiryId), {
    dismissedByStaff: true,
    updatedAt: serverTimestamp(),
  });
}

export async function restoreInquiryForStaff(inquiryId: string): Promise<void> {
  await updateDoc(doc(db, "inquiries", inquiryId), {
    dismissedByStaff: false,
    updatedAt: serverTimestamp(),
  });
}
