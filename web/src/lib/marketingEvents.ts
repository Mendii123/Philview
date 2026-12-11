import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  updateDoc,
  type Unsubscribe,
} from "firebase/firestore";
import { db } from "./firebaseClient";
import { createNotificationsForRole } from "./notifications";
import { newestFirst } from "./newestFirst";

/**
 * The one list of calendar entry types; the page's Type picker reads it, so the two cannot drift.
 * "Venue Consultation" is a walk-through of a venue with a prospective client (testing backlog 6.2).
 * `type` is a free string in Firestore with no rule on it and no Android reader, so adding a value
 * here is the whole change.
 */
export const MARKETING_EVENT_TYPES = [
  "Event",
  "Venue Consultation",
  "Customer Meeting",
  "Follow-up",
  "Deadline/Reminder",
] as const;

export type MarketingEventType = (typeof MARKETING_EVENT_TYPES)[number];

export type MarketingEventStatus =
  | "Pending"
  | "Confirmed"
  | "Completed"
  | "Cancelled"
  | "Rescheduled"
  | "No-show";

/**
 * A coordinator-created calendar entry (backlog §6). Deliberately a separate collection from
 * `appointments` — see the design spec's "Why not extend appointments" section. `startAt`/`endAt`
 * are new: `appointments` has no duration field, and conflict detection needs a real range.
 */
export interface MarketingEventRecord {
  id: string;
  title: string;
  type: MarketingEventType;
  venueId?: string;
  startAt: string;
  endAt: string;
  clientName?: string;
  attendees?: number;
  contact?: string;
  notes?: string;
  status: MarketingEventStatus;
  assignedTo: string;
  createdAt?: string;
  updatedAt?: string;
}

export type NewMarketingEvent = Omit<MarketingEventRecord, "id" | "createdAt" | "updatedAt">;

const COLLECTION = "marketingEvents";

const stripUndefined = (payload: Record<string, unknown>): Record<string, unknown> => {
  Object.keys(payload).forEach((key) => {
    if (payload[key] === undefined) delete payload[key];
  });
  return payload;
};

const mapDoc = (d: { id: string; data: (options?: { serverTimestamps?: 'estimate' }) => Record<string, unknown> }): MarketingEventRecord => {
  const data = d.data({ serverTimestamps: 'estimate' });
  return {
    id: d.id,
    title: (data.title as string) ?? "",
    // "Client Meeting" was renamed "Customer Meeting" (mock defense 2026-10-21); older events read as the new name.
    type: (data.type === "Client Meeting" ? "Customer Meeting" : (data.type as MarketingEventType)) ?? "Event",
    venueId: (data.venueId as string) || undefined,
    startAt: (data.startAt as string) ?? "",
    endAt: (data.endAt as string) ?? "",
    clientName: (data.clientName as string) || undefined,
    attendees: typeof data.attendees === "number" ? (data.attendees as number) : undefined,
    contact: (data.contact as string) || undefined,
    notes: (data.notes as string) || undefined,
    status: (data.status as MarketingEventStatus) ?? "Pending",
    assignedTo: (data.assignedTo as string) ?? "",
    createdAt: (data.createdAt as string) || undefined,
    updatedAt: (data.updatedAt as string) || undefined,
  };
};

export function subscribeToMarketingEvents(
  onUpdate: (events: MarketingEventRecord[]) => void,
  onError?: (error: Error) => void
): Unsubscribe {
  return onSnapshot(
    collection(db, COLLECTION),
    (snapshot) => onUpdate(newestFirst(snapshot.docs.map(mapDoc))),
    (error) => onError?.(error)
  );
}

export async function createMarketingEvent(input: NewMarketingEvent): Promise<string> {
  const now = new Date().toISOString();
  const payload = stripUndefined({ ...input, createdAt: now, updatedAt: now });
  const ref = await addDoc(collection(db, COLLECTION), payload);
  await createNotificationsForRole(["marketing"], {
    type: "marketing_event",
    title: "New Schedule Created",
    message: `"${input.title}" was added to the marketing calendar.`,
    relatedId: ref.id,
  });
  return ref.id;
}

/**
 * The two status changes that get a notification, and why only these two (backlog §6.6).
 *
 * §6.6 asks for seven notification triggers. **Five of them depend on TIME PASSING** — *upcoming
 * appointments*, *upcoming events*, *pending confirmations*, *follow-ups that are due* — and this
 * app has **no scheduled or background execution anywhere**. Every notification in Philview is
 * written by a user action, because `/api/notify-role` is only ever reached from a request.
 * "Remind me 24h before" needs Cloud Scheduler or a Cloud Function, which is new infrastructure
 * and a scope decision, not a missing `if`. That half is deliberately still open.
 *
 * **These two are not in that category.** A reschedule and a cancellation are user actions that
 * have already happened, so they notify at the moment of the write, exactly like
 * `createMarketingEvent` above. Doing them now does not prejudge the scheduler question.
 *
 * `Completed` and `Confirmed` are deliberately absent: those are the coordinator recording their
 * own work, so the notice would go to the person who just clicked the button.
 */
const NOTIFIED_STATUS_CHANGES: Partial<Record<MarketingEventStatus, string>> = {
  Rescheduled: "Schedule Rescheduled",
  Cancelled: "Schedule Cancelled",
};

export async function updateMarketingEvent(
  eventId: string,
  updates: Partial<Omit<MarketingEventRecord, "id" | "createdAt">>,
  /**
   * The event's current title, for the notification text only — it is never written.
   * A status-only update (the detail panel's Reschedule / Cancel buttons) carries no `title` in
   * `updates`, and adding one just to have something to quote would write a redundant field on
   * every click. Omitted, the message degrades to a generic phrasing rather than quoting `""`.
   */
  options?: { title?: string }
): Promise<void> {
  const payload = stripUndefined({ ...updates, updatedAt: new Date().toISOString() });
  await updateDoc(doc(db, COLLECTION, eventId), payload);

  // After the write, never before: the notification is the interruption, the document is the
  // record — the same ordering `/api/notify-role` uses for FCM push. `createNotificationsForRole`
  // is fire-and-forget by design (it swallows its own errors and never throws), so a failed
  // notice cannot turn a save the coordinator already watched succeed into a reported failure.
  const heading = updates.status ? NOTIFIED_STATUS_CHANGES[updates.status] : undefined;
  if (!heading) return;
  const name = options?.title ?? updates.title;
  await createNotificationsForRole(["marketing"], {
    type: "marketing_event",
    title: heading,
    message: name
      ? `"${name}" is now ${updates.status}.`
      : `A calendar entry is now ${updates.status}.`,
    relatedId: eventId,
  });
}

/** A true delete, for an accidental entry — cancelling a real event uses `updateMarketingEvent`
 *  with `status: "Cancelled"` instead, so the record (and any conflict history) survives. */
export async function deleteMarketingEvent(eventId: string): Promise<void> {
  await deleteDoc(doc(db, COLLECTION, eventId));
}
