/**
 * Preferred Time conversions for the client booking form.
 *
 * These live here rather than inside `ClientDashboard.tsx` for the same reason Android keeps its
 * testable logic in `util/` rather than in a screen: importing the component pulls in the Firebase
 * client, so anything defined there cannot be unit-tested in isolation.
 *
 * Both functions are duplicated VERBATIM in Android's `AppointmentsScreen.kt` with **no build-time
 * link between the platforms** — the same arrangement as `passwordPolicy.ts` / `PasswordPolicy.kt`
 * and `glbValidation.ts` / `GlbValidation.kt`. The tests on both sides are the link; change them in
 * the same pass.
 */

/**
 * Splits a canonical 24-hour "HH:mm" value into what the typed Preferred Time field shows: the
 * 12-hour "h:mm" text (no leading zero on the hour) and whether it is PM.
 *
 * Used only to seed the field from a value set programmatically — a chatbot prefill or a reset —
 * never from what the customer is actively typing.
 */
export const to12HourTimeInput = (time24: string): { text: string; isPm: boolean } => {
  const parts = time24.split(':');
  const parsedHour = Number.parseInt(parts[0] ?? '', 10);
  const parsedMinute = Number.parseInt(parts[1] ?? '', 10);
  const hour24 = Math.min(Math.max(Number.isNaN(parsedHour) ? 10 : parsedHour, 0), 23);
  const minute = Math.min(Math.max(Number.isNaN(parsedMinute) ? 0 : parsedMinute, 0), 59);
  const isPm = hour24 >= 12;
  const hour12 = hour24 === 0 ? 12 : hour24 > 12 ? hour24 - 12 : hour24;
  return { text: `${hour12}:${minute.toString().padStart(2, '0')}`, isPm };
};

/**
 * The strict inverse of {@link to12HourTimeInput}: parses what the customer typed into the canonical
 * 24-hour value the rest of the form (and Firestore) expects, or `null` if it is not a valid time.
 *
 * Deliberately strict rather than lenient like `normalizeTimeValue()` in `ClientDashboard` — that
 * one exists to make sense of freeform chatbot text ("8pm", "14:00") and still gates the auto-submit
 * path. This one gates a manual "Request Appointment" click and must reject anything ambiguous
 * rather than guess at it: reusing the lenient parser here would read a bare hour with no meridiem
 * as if it were already 24-hour.
 *
 * Requires exactly `h:mm` or `hh:mm` — hour 1-12 with no leading zero, minute exactly two digits
 * 00-59. AM/PM comes from the separate selector, never from the typed text.
 */
export const parseStrictTimeInput = (text: string, isPm: boolean): string | null => {
  const match = /^([1-9]|1[0-2]):([0-5][0-9])$/.exec(text.trim());
  if (!match) return null;
  const hour12 = Number(match[1]);
  const minute = Number(match[2]);
  const hour24 = (hour12 % 12) + (isPm ? 12 : 0);
  return `${hour24.toString().padStart(2, '0')}:${minute.toString().padStart(2, '0')}`;
};

/**
 * Whether an appointment's day has come in Philippine time, so staff may mark it Completed (2026-10-18:
 * a viewing set for 28 Oct was marked Completed on 12 Oct and the customer saw a finished future
 * visit). Web staff only; Android has no Mark Complete. A date not in YYYY-MM-DD form is not blocked.
 */
export const appointmentDayReached = (date: string, now: Date = new Date()): boolean =>
  !/^\d{4}-\d{2}-\d{2}$/.test(date) || date <= manilaDateKey(now);

/** The Philippine calendar day of an instant as "YYYY-MM-DD", the form `appointments.date` is stored in. */
export const manilaDateKey = (instant: Date): string =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Manila' }).format(instant);

/**
 * The Preferred Time picker's choices (QA 2026-10-18: "change the manual time to a time picker"):
 * every half hour from 8:00 AM to 5:00 PM, as canonical "HH:mm". A value set programmatically that
 * is not on the list (a chatbot prefill of "8pm") is added in order, so the picker never shows one
 * time while the form holds another -- the divergence the old six-slot dropdown had. Web only;
 * Android keeps its own picker.
 */
export const appointmentTimeSlots = (current?: string): string[] => {
  const slots: string[] = [];
  for (let minutes = 8 * 60; minutes <= 17 * 60; minutes += 30) {
    slots.push(`${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`);
  }
  if (current && /^([01]\d|2[0-3]):[0-5]\d$/.test(current) && !slots.includes(current)) {
    slots.push(current);
    slots.sort();
  }
  return slots;
};

/** "14:30" -> "2:30 PM", for the picker's labels. */
export const formatTimeSlot = (time24: string): string => {
  const { text, isPm } = to12HourTimeInput(time24);
  return `${text} ${isPm ? 'PM' : 'AM'}`;
};

/** True for a Saturday or Sunday "YYYY-MM-DD" (the office is closed). */
export const isWeekendDate = (date: string): boolean => {
  const weekday = new Date(`${date}T00:00:00Z`).getUTCDay();
  return weekday === 0 || weekday === 6;
};

/**
 * The first day an appointment can still be booked, Philippine time (team QA 2026-10-25: a Saturday,
 * and today after office hours, could be picked). Today counts while a slot is left (the last one is
 * 5:00 PM); otherwise the next weekday. The date picker disables every day before it and every weekend.
 */
export const firstBookableDate = (now: Date = new Date()): string => {
  let date = manilaDateKey(now);
  const hhmm = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Manila', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(now);
  const next = (d: string) => new Date(Date.parse(`${d}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);
  if (hhmm >= '17:00') date = next(date);
  while (isWeekendDate(date)) date = next(date);
  return date;
};

/** PMDI's office hours (QA mock defense 2026-10-21): Monday to Friday, 8:00 AM to 5:00 PM, Philippine time. */
export const OFFICE_HOURS_TEXT = 'Monday to Friday, 8:00 AM to 5:00 PM';

/**
 * Why an appointment at `date` ("YYYY-MM-DD") and `time` ("HH:mm") cannot be booked, or null when it
 * can: outside office hours, on a weekend, or already past in Philippine time. The mock defense found
 * Philip booking 2:00 AM and same-day times already gone. Mirrored in Android's `util/Appointments.kt` (`appointmentSlotProblem`),
 * and `firestore.rules` (`appointmentInOfficeHours()`) refuses the same writes from any client.
 */
export const appointmentSlotProblem = (date: string, time: string, now: Date = new Date()): string | null => {
  const dateOk = /^\d{4}-\d{2}-\d{2}$/.test(date);
  const timeMatch = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(time);
  if (!dateOk || !timeMatch) return 'Please choose a valid date and time.';
  const minutes = Number(timeMatch[1]) * 60 + Number(timeMatch[2]);
  const weekday = new Date(`${date}T00:00:00Z`).getUTCDay();
  if (weekday === 0 || weekday === 6 || minutes < 8 * 60 || minutes > 17 * 60) {
    return `Our office hours are ${OFFICE_HOURS_TEXT}. Please choose a time within them.`;
  }
  const manilaNow = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Manila', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).format(now).replace(', ', ' ');
  if (`${date} ${time}` <= manilaNow) return 'That time has already passed. Please choose a later date or time.';
  return null;
};

/** MIRRORED ON ANDROID (util/Appointments.kt), same literal. */
export const APPOINTMENT_SLOT_TAKEN = 'You already have an appointment at that date and time.';

/** The customer's own live appointment in this slot. A cancelled or finished one frees it. */
export function hasOwnAppointmentAt(appointments: ReadonlyArray<{ date: string; time: string; status: string }>, date: string, time: string): boolean {
  return appointments.some((a) => a.date === date && a.time === time && (a.status === 'Pending' || a.status === 'Confirmed'));
}
