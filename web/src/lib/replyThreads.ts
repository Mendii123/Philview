import { collection, doc, onSnapshot, serverTimestamp, updateDoc, writeBatch } from "firebase/firestore";
import { db } from "./firebaseClient";
import { createNotification, createNotificationsForRole } from "./notifications";

/**
 * Customer <-> staff replies on an inquiry or an appointment (team QA 2026-10-25), taking TURNS: after
 * one side sends a reply it waits for the other side's. Messages live in `{kind}/{id}/responses/`
 * (for inquiries, the response history that already existed: entries without `author` are staff's),
 * and the parent's `nextReplyBy` says whose turn it is. `firestore.rules` enforces the customer's
 * side; staff dashboards follow the same turn. Mirrored on Android (`util/ReplyThreads.kt`).
 */
export type ThreadKind = "inquiries" | "appointments";
export type ThreadAuthor = "client" | "staff";

export const REPLY_MAX_LENGTH = 2000;
export const FOLLOW_UP_INTERVAL_MS = 24 * 60 * 60 * 1000;

export interface ThreadMessage {
  id: string;
  message: string;
  author: ThreadAuthor;
  authorName?: string;
  status?: string;
  createdAt?: Date;
}

export interface ThreadState {
  nextReplyBy?: string;
  status?: string;
  followUpAt?: Date;
}

/** Whose turn it is. An inquiry starts on staff's turn (the customer asked); an appointment on either. */
export function whoseTurn(kind: ThreadKind, nextReplyBy?: string): ThreadAuthor | "either" {
  if (nextReplyBy === "client" || nextReplyBy === "staff") return nextReplyBy;
  return kind === "inquiries" ? "staff" : "either";
}

export const canReply = (kind: ThreadKind, viewer: ThreadAuthor, nextReplyBy?: string) => {
  const turn = whoseTurn(kind, nextReplyBy);
  return turn === "either" || turn === viewer;
};

/** A customer may nudge an open inquiry that waits on staff, once a day (mirrors `inquiryOwnerFollowUp()`). */
export function canFollowUp(state: ThreadState, now: Date = new Date()): boolean {
  if (state.status === "Resolved") return false;
  if (whoseTurn("inquiries", state.nextReplyBy) !== "staff") return false;
  return !state.followUpAt || now.getTime() - state.followUpAt.getTime() > FOLLOW_UP_INTERVAL_MS;
}

/** One stored message, read leniently: a history entry with no `author` was written by staff. */
export function toThreadMessage(id: string, data: Record<string, unknown>): ThreadMessage {
  const created = data.createdAt as { toDate?: () => Date } | undefined;
  return {
    id,
    message: typeof data.message === "string" ? data.message : "",
    author: data.author === "client" ? "client" : "staff",
    authorName: typeof data.authorName === "string" ? data.authorName : undefined,
    status: typeof data.status === "string" ? data.status : undefined,
    createdAt: typeof created?.toDate === "function" ? created.toDate() : undefined,
  };
}

export function subscribeToThread(kind: ThreadKind, id: string, onData: (messages: ThreadMessage[]) => void): () => void {
  return onSnapshot(
    collection(db, kind, id, "responses"),
    (snap) =>
      onData(
        snap.docs
          .map((d) => toThreadMessage(d.id, d.data({ serverTimestamps: 'estimate' })))
          .sort((a, b) => (a.createdAt?.getTime() ?? 0) - (b.createdAt?.getTime() ?? 0)),
      ),
    (error) => console.error(`[replyThreads] ${kind}/${id} thread failed`, error),
  );
}

export function subscribeToThreadState(kind: ThreadKind, id: string, onData: (state: ThreadState) => void): () => void {
  return onSnapshot(
    doc(db, kind, id),
    (snap) => {
      const data = snap.data({ serverTimestamps: 'estimate' }) ?? {};
      const followUp = data.followUpAt as { toDate?: () => Date } | undefined;
      onData({
        nextReplyBy: typeof data.nextReplyBy === "string" ? data.nextReplyBy : undefined,
        status: typeof data.status === "string" ? data.status : undefined,
        followUpAt: typeof followUp?.toDate === "function" ? followUp.toDate() : undefined,
      });
    },
    (error) => console.error(`[replyThreads] ${kind}/${id} state failed`, error),
  );
}

type ThreadRecord = { id: string; userId?: string; clientName?: string; propertyName?: string; department?: string; status?: string };

const departmentRole = (department?: string) =>
  department === "accountant" ? "accountant" : department === "marketing" ? "marketing" : "broker";

/** The customer's reply: the message and the turn switch in ONE batch, as the rules require. */
export async function sendCustomerReply(
  kind: ThreadKind,
  record: ThreadRecord,
  text: string,
  author: { id: string; name: string },
): Promise<void> {
  const message = text.trim().slice(0, REPLY_MAX_LENGTH);
  if (!message) throw new Error("Write a reply first.");
  const batch = writeBatch(db);
  batch.set(doc(collection(db, kind, record.id, "responses")), {
    message,
    author: "client",
    authorUid: author.id,
    authorName: author.name,
    createdAt: serverTimestamp(),
  });
  batch.update(doc(db, kind, record.id), {
    nextReplyBy: "staff",
    lastReplyAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
    // Replying to a Resolved inquiry reopens it.
    ...(kind === "inquiries" && record.status === "Resolved" ? { status: "In Progress" } : {}),
  });
  await batch.commit();
  void createNotificationsForRole([departmentRole(record.department)], {
    type: kind === "inquiries" ? "inquiry" : "appointment",
    title: "Customer Reply",
    message: `${record.clientName || "A customer"} replied about ${record.propertyName || (kind === "inquiries" ? "their inquiry" : "their appointment")}.`,
    relatedId: record.id,
  });
}

/** Staff's reply on an APPOINTMENT (an inquiry's goes through `respondToInquiry`, which also hands the turn over). */
export async function sendStaffAppointmentReply(record: ThreadRecord, text: string, author: { id: string; name: string }): Promise<void> {
  const message = text.trim().slice(0, REPLY_MAX_LENGTH);
  if (!message) throw new Error("Write a reply first.");
  const batch = writeBatch(db);
  batch.set(doc(collection(db, "appointments", record.id, "responses")), {
    message,
    author: "staff",
    authorUid: author.id,
    authorName: author.name,
    createdAt: serverTimestamp(),
  });
  batch.update(doc(db, "appointments", record.id), {
    nextReplyBy: "client",
    lastReplyAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  await batch.commit();
  if (record.userId) {
    void createNotification({
      uid: record.userId,
      type: "appointment",
      title: "Appointment Reply",
      message: `Our team replied about your appointment${record.propertyName ? ` for ${record.propertyName}` : ""}.`,
      relatedId: record.id,
      detail: text,
    });
  }
}

/** The inquiry FOLLOW-UP: a once-a-day nudge to the team while an open inquiry waits on staff. */
export async function sendInquiryFollowUp(record: ThreadRecord): Promise<void> {
  await updateDoc(doc(db, "inquiries", record.id), { followUpAt: serverTimestamp(), updatedAt: serverTimestamp() });
  void createNotificationsForRole([departmentRole(record.department)], {
    type: "inquiry",
    title: "Inquiry Follow-up",
    message: `${record.clientName || "A customer"} is following up on their inquiry${record.propertyName ? ` about ${record.propertyName}` : ""}.`,
    relatedId: record.id,
  });
}
