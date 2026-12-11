import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDocs,
  query,
  updateDoc,
  where,
  serverTimestamp,
  onSnapshot,
  type FirestoreError,
  type Unsubscribe,
} from "firebase/firestore";
import { db } from "./firebaseClient";
import type { Appointment } from "@/components/data/mockData";
import { createNotification, createNotificationsForRole } from "./notifications";
import { handledByStamp } from "./handledBy";
import { parseEventCategory, type EventCategory } from "./eventCategory";
import { newestFirst } from "./newestFirst";

export type AppointmentDepartment = "broker" | "accountant" | "marketing";

export type AppointmentRecord = Appointment & {
  userId: string;
  department?: AppointmentDepartment;
  /** What a Venues & Events request is for (team QA 2026-10-27, QC-14); see `eventCategory.ts`. */
  eventCategory?: EventCategory;
  notes?: string;
  contact?: string;
  responseNote?: string;
  createdAt?: Date;
  updatedAt?: Date;
  requestedAt?: Date;
  approvedAt?: Date;
  cancelledAt?: Date;
  completedAt?: Date;
  persisted?: boolean;
  dismissedByClient?: boolean;
  /** Staff cleared this from their own history list. Never hides it from the customer. */
  dismissedByStaff?: boolean;
  /** Uid of the staff member who last confirmed, cancelled or completed it (`handledByStamp`). */
  handledBy?: string;
  /**
   * The estate parcel this viewing is for, when the customer booked a LOT rather than one of the
   * seven house designs.
   *
   * **Additive on purpose, and the `type` union is deliberately NOT extended.** `Appointment['type']`
   * is a cross-platform contract Android reads directly, so a new member (`'Lot Site Visit'`) would
   * arrive on the phone as an unrecognised string. `'Viewing'` is already in the union and already
   * means exactly this, so a lot booking reuses it and nothing on the other platform has to change.
   *
   * `propertyName` carries the lot LABEL ("Block 8, Lot 9") so every staff card, notification and
   * Android screen renders something meaningful with no code change; `lotId` is the machine link
   * back to `lots/{id}` for anything that wants it. `propertyId` stays `'n/a'` — a lot is not a
   * property and must never be mistaken for one.
   */
  lotId?: string;
  lotLabel?: string;
};

const asDate = (value: unknown): Date | null => {
  if (!value) return null;
  if (value instanceof Date) return value;
  if (typeof value === "string") {
    const parsed = new Date(value);
    return Number.isNaN(parsed.getTime()) ? null : parsed;
  }
  if (typeof value === "object") {
    const candidate = value as { toDate?: () => Date; seconds?: number };
    if (typeof candidate.toDate === "function") {
      return candidate.toDate();
    }
    if (typeof candidate.seconds === "number") {
      return new Date(candidate.seconds * 1000);
    }
  }
  return null;
};

const inferDepartmentFromType = (type?: Appointment["type"]): AppointmentDepartment => {
  switch (type) {
    case "Payment/Balance Consultation":
      return "accountant";
    case "Venues & Events Consultation":
      return "marketing";
    default:
      return "broker";
  }
};

// Display-only 24h->12h conversion; `time` is always stored as "HH:MM" — never write this back to Firestore.
export function formatAppointmentTime(time: string): string {
  const match = /^(\d{1,2}):(\d{2})$/.exec(time.trim());
  if (!match) return time;
  const hours = Number(match[1]);
  const minutes = match[2];
  if (hours > 23) return time;
  const period = hours >= 12 ? "PM" : "AM";
  const displayHours = hours % 12 === 0 ? 12 : hours % 12;
  return `${displayHours}:${minutes} ${period}`;
}

/**
 * True when an appointment's scheduled slot has already passed. `date` is stored as
 * "YYYY-MM-DD" and `time` as "HH:MM".
 *
 * Two deliberate choices, matching Android's `util/Appointments.kt` so both platforms agree
 * about what "upcoming" means:
 * - An unparseable date returns false. An appointment that cannot be placed in time must
 *   never be quietly dropped from the customer's view; showing it is the safe failure.
 * - A missing or unparseable time counts as end of day, so a same-day appointment stays
 *   upcoming until that day is over rather than expiring at midnight.
 */
export function isAppointmentPast(
  date: string | undefined,
  time: string | undefined,
  now: Date = new Date(),
): boolean {
  const dateMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec((date ?? "").trim());
  if (!dateMatch) return false;
  const timeMatch = /^(\d{1,2}):(\d{2})$/.exec((time ?? "").trim());
  const rawHours = timeMatch ? Number(timeMatch[1]) : 23;
  const rawMinutes = timeMatch ? Number(timeMatch[2]) : 59;
  const hours = rawHours > 23 ? 23 : rawHours;
  const minutes = rawMinutes > 59 ? 59 : rawMinutes;
  const slot = new Date(
    Number(dateMatch[1]),
    Number(dateMatch[2]) - 1,
    Number(dateMatch[3]),
    hours,
    minutes,
  );
  return slot.getTime() < now.getTime();
}

/**
 * A request whose slot has already passed while it is still awaiting a staff decision.
 *
 * Scope §4.4 names "delayed confirmations" as one of the problems the platform exists to
 * reduce, and nothing in the system retires a request nobody actioned — so without this these
 * simply accumulate at whatever position the list happens to put them (B43). The customer
 * already sees a past-due warning on their side; this is the staff-side half.
 *
 * Deliberately a *view* concern, not a mutation: no rule anywhere authorises the system to
 * cancel a customer's appointment on its own, and doing so silently could contradict a
 * confirmation made off-platform. Surface it and let a human decide.
 */
export function isAwaitingOverdueConfirmation(
  appointment: Pick<AppointmentRecord, "status" | "date" | "time">,
  now: Date = new Date(),
): boolean {
  return (
    appointment.status === "Pending" &&
    isAppointmentPast(appointment.date, appointment.time, now)
  );
}

/**
 * Orders a staff queue so overdue-pending requests come first, then the rest unchanged.
 * A stable sort, so everything else keeps the order the caller supplied.
 */
export function sortByConfirmationUrgency<
  T extends Pick<AppointmentRecord, "status" | "date" | "time">,
>(appointments: T[], now: Date = new Date()): T[] {
  return appointments
    .map((appointment, index) => ({ appointment, index }))
    .sort((a, b) => {
      const aOverdue = isAwaitingOverdueConfirmation(a.appointment, now);
      const bOverdue = isAwaitingOverdueConfirmation(b.appointment, now);
      if (aOverdue !== bOverdue) return aOverdue ? -1 : 1;
      return a.index - b.index;
    })
    .map((entry) => entry.appointment);
}

const mapDoc = (d: { id: string; data: (options?: { serverTimestamps?: 'estimate' }) => Record<string, unknown> }): AppointmentRecord => {
  const data = d.data({ serverTimestamps: 'estimate' }) as Partial<AppointmentRecord>;
  const createdAt = asDate((data as { createdAt?: unknown }).createdAt);
  const updatedAt = asDate((data as { updatedAt?: unknown }).updatedAt);
  const requestedAt = asDate((data as { requestedAt?: unknown }).requestedAt) ?? createdAt ?? undefined;
  return {
    id: d.id,
    userId: (data as { userId?: string }).userId ?? "",
    clientName: data.clientName ?? "",
    clientEmail: data.clientEmail ?? "",
    propertyId: data.propertyId ?? "",
    propertyName: data.propertyName ?? "",
    date: data.date ?? "",
    time: data.time ?? "",
    status: (data.status as AppointmentRecord["status"]) ?? "Pending",
    type: (data.type as AppointmentRecord["type"]) ?? "Viewing",
    department:
      (data as { department?: AppointmentDepartment }).department ??
      inferDepartmentFromType((data.type as Appointment["type"]) ?? undefined),
    notes: (data as { notes?: string }).notes,
    contact: (data as { contact?: string }).contact,
    eventCategory: parseEventCategory((data as { eventCategory?: unknown }).eventCategory),
    responseNote: data.responseNote,
    createdAt: createdAt ?? undefined,
    updatedAt: updatedAt ?? undefined,
    requestedAt,
    approvedAt: asDate((data as { approvedAt?: unknown }).approvedAt) ?? undefined,
    cancelledAt: asDate((data as { cancelledAt?: unknown }).cancelledAt) ?? undefined,
    completedAt: asDate((data as { completedAt?: unknown }).completedAt) ?? undefined,
    persisted: true,
    dismissedByClient: (data as { dismissedByClient?: boolean }).dismissedByClient ?? false,
    dismissedByStaff: (data as { dismissedByStaff?: boolean }).dismissedByStaff ?? false,
    lotId: (data as { lotId?: string }).lotId,
    lotLabel: (data as { lotLabel?: string }).lotLabel,
  };
};

export async function fetchAppointmentsForUser(userId: string): Promise<AppointmentRecord[]> {
  const q = query(collection(db, "appointments"), where("userId", "==", userId));
  const snap = await getDocs(q);
  return snap.docs.map(mapDoc);
}

export async function fetchAllAppointments(): Promise<AppointmentRecord[]> {
  const snap = await getDocs(collection(db, "appointments"));
  return snap.docs.map(mapDoc);
}

/** Every appointment, live (team QA 2026-10-27, QC-7/QC-13): same mapping as `fetchAllAppointments()`. */
export function subscribeAllAppointments(
  onData: (appointments: AppointmentRecord[]) => void,
  onError: (error: FirestoreError) => void,
): Unsubscribe {
  return onSnapshot(collection(db, "appointments"), (snap) => onData(newestFirst(snap.docs.map(mapDoc))), onError);
}

export async function createAppointmentForUser(
  userId: string,
  data: Omit<AppointmentRecord, "id" | "createdAt" | "updatedAt" | "userId">
): Promise<string> {
  const payload: Record<string, unknown> = {
    ...data,
    userId,
    requestedAt: serverTimestamp(),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  // Strip undefined fields to satisfy Firestore validation.
  Object.keys(payload).forEach((key) => {
    if (payload[key] === undefined) {
      delete payload[key];
    }
  });
  const ref = await addDoc(collection(db, "appointments"), payload);
  await createNotificationsForRole(["broker", "director", "marketing"], {
    type: "appointment",
    title: "New Appointment Request",
    message: `${data.clientName || "A customer"} requested ${data.type ?? "an appointment"} for ${data.propertyName || "a property"} on ${data.date}.`,
    relatedId: ref.id,
  });
  return ref.id;
}

export async function cancelAppointment(
  appointmentId: string,
  context?: { clientName?: string; propertyName?: string }
): Promise<void> {
  const ref = doc(db, "appointments", appointmentId);
  await updateDoc(ref, {
    status: "Cancelled",
    cancelledAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  await createNotificationsForRole(["broker", "director", "marketing"], {
    type: "appointment",
    title: "Appointment Cancelled",
    message: `${context?.clientName || "A customer"} cancelled their appointment${context?.propertyName ? ` for ${context.propertyName}` : ""}.`,
    relatedId: appointmentId,
  });
}

export async function updateAppointmentStatus(
  appointmentId: string,
  status: AppointmentRecord["status"],
  responseNote?: string,
  options?: { notifyUid?: string; propertyName?: string; date?: string }
): Promise<void> {
  const ref = doc(db, "appointments", appointmentId);
  const statusPayload: Record<string, unknown> = {
    status,
    updatedAt: serverTimestamp(),
  };
  if (status === "Confirmed") {
    statusPayload.approvedAt = serverTimestamp();
  } else if (status === "Cancelled") {
    statusPayload.cancelledAt = serverTimestamp();
  } else if (status === "Completed") {
    statusPayload.completedAt = serverTimestamp();
  }
  await updateDoc(ref, {
    ...statusPayload,
    ...handledByStamp(),
    ...(responseNote ? { responseNote } : {}),
  });
  if (options?.notifyUid) {
    const label =
      status === "Confirmed" ? "confirmed" :
      status === "Cancelled" ? "declined" : "updated";
    const propertyPart = options.propertyName ? ` for ${options.propertyName}` : "";
    const datePart = options.date ? ` on ${options.date}` : "";
    await createNotification({
      uid: options.notifyUid,
      type: "appointment",
      title: "Appointment Update",
      message: `Your appointment${propertyPart}${datePart} has been ${label}.${responseNote ? ` Note: ${responseNote}` : ""}`,
      relatedId: appointmentId,
    });
  }
}

export async function rescheduleAppointment(
  appointmentId: string,
  newDate: string,
  newTime: string,
  context?: { clientName?: string; propertyName?: string }
): Promise<void> {
  const ref = doc(db, "appointments", appointmentId);
  await updateDoc(ref, {
    date: newDate,
    time: newTime,
    status: "Pending",
    responseNote: null,
    updatedAt: serverTimestamp(),
  });
  await createNotificationsForRole(["broker", "director", "marketing"], {
    type: "appointment",
    title: "Appointment Reschedule Request",
    message: `${context?.clientName || "A customer"} requested to reschedule their appointment${context?.propertyName ? ` for ${context.propertyName}` : ""} to ${newDate} at ${formatAppointmentTime(newTime)}.`,
    relatedId: appointmentId,
  });
}

export async function deleteAppointment(appointmentId: string): Promise<void> {
  const ref = doc(db, "appointments", appointmentId);
  await deleteDoc(ref);
}

export async function dismissAppointmentForClient(appointmentId: string): Promise<void> {
  const ref = doc(db, "appointments", appointmentId);
  await updateDoc(ref, {
    dismissedByClient: true,
    updatedAt: serverTimestamp(),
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
export async function dismissAppointmentForStaff(appointmentId: string): Promise<void> {
  await updateDoc(doc(db, "appointments", appointmentId), {
    dismissedByStaff: true,
    updatedAt: serverTimestamp(),
  });
}

export async function restoreAppointmentForStaff(appointmentId: string): Promise<void> {
  await updateDoc(doc(db, "appointments", appointmentId), {
    dismissedByStaff: false,
    updatedAt: serverTimestamp(),
  });
}
