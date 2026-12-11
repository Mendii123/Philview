/**
 * Reminders sent 24 hours ahead (testing backlog 6.3 "Reminder" and 6.6: upcoming appointments,
 * pending confirmations, upcoming events, follow-ups due).
 *
 * Nothing in the app ran on a timer before this. Cloud Scheduler calls `/api/cron/reminders` once an
 * hour; this module decides, purely, who hears about what. Each run covers the one-hour slot that
 * starts 24 h after the hour it runs in, so consecutive runs cover back-to-back slots and every start
 * time is reminded exactly once — with no "already sent" record to store. The cost of that: a run that
 * fails is not retried (the job is set to zero retries so a retry cannot double-send), so its slot's
 * reminders are simply missed. That is the right failure for a courtesy message.
 *
 * All wall-clock times are Manila (UTC+8, no daylight saving): appointment `date`/`time` are stored as
 * Manila calendar values, and every message is written for a Manila reader.
 */

export const HOUR_MS = 3_600_000;
const MANILA_OFFSET_MS = 8 * HOUR_MS;

export interface ReminderWindow {
  start: Date;
  end: Date;
}

export interface ReminderAppointment {
  id: string;
  date?: unknown;
  time?: unknown;
  status?: unknown;
  type?: string;
  department?: string;
  userId?: string;
  clientName?: string;
  propertyName?: string;
}

export interface ReminderEvent {
  id: string;
  title?: string;
  type?: string;
  status?: unknown;
  startAt?: unknown;
}

export type ReminderRecipients = { uids: string[] } | { roles: string[] };

export interface PlannedReminder {
  recipients: ReminderRecipients;
  notification: { type: string; title: string; message: string; relatedId: string };
}

/** The slot starting exactly 24 h after the hour `now` falls in; `end` is exclusive. */
export function reminderWindow(now: Date): ReminderWindow {
  const hour = Math.floor(now.getTime() / HOUR_MS) * HOUR_MS;
  return { start: new Date(hour + 24 * HOUR_MS), end: new Date(hour + 25 * HOUR_MS) };
}

function manilaDate(instant: Date): string {
  return new Date(instant.getTime() + MANILA_OFFSET_MS).toISOString().slice(0, 10);
}

/** Every Manila calendar date the window touches — appointments are queried by their `date`. */
export function manilaDatesInWindow(window: ReminderWindow): string[] {
  const first = manilaDate(window.start);
  const last = manilaDate(new Date(window.end.getTime() - 1));
  return first === last ? [first] : [first, last];
}

/** `YYYY-MM-DD` + `HH:MM`, read as Manila local time; null for anything it cannot place in time. */
export function appointmentStart(date: unknown, time: unknown): Date | null {
  if (typeof date !== 'string' || typeof time !== 'string') return null;
  const d = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date.trim());
  const t = /^(\d{2}):(\d{2})$/.exec(time.trim());
  if (!d || !t) return null;
  const [year, month, day, hours, minutes] = [d[1], d[2], d[3], t[1], t[2]].map(Number);
  if (hours > 23 || minutes > 59) return null;
  const utc = Date.UTC(year, month - 1, day, hours, minutes) - MANILA_OFFSET_MS;
  return Number.isNaN(utc) ? null : new Date(utc);
}

/** "2:05 PM", in Manila time. */
export function formatManilaTime(instant: Date): string {
  const local = new Date(instant.getTime() + MANILA_OFFSET_MS);
  const hours = local.getUTCHours();
  const minutes = String(local.getUTCMinutes()).padStart(2, '0');
  return `${hours % 12 === 0 ? 12 : hours % 12}:${minutes} ${hours < 12 ? 'AM' : 'PM'}`;
}

const inWindow = (instant: Date, window: ReminderWindow) =>
  instant.getTime() >= window.start.getTime() && instant.getTime() < window.end.getTime();

/**
 * The staff role that handles an appointment. A record with no `department` is routed the way the
 * accountant dashboard routes it (a Payment/Balance Consultation is the accountant's, anything else
 * the broker's), so the reminder reaches whoever already sees the appointment on their dashboard.
 */
function handlingRole(appointment: ReminderAppointment): string {
  if (appointment.department) return appointment.department;
  return appointment.type === 'Payment/Balance Consultation' ? 'accountant' : 'broker';
}

/**
 * Confirmed appointments remind the customer and the handling department; pending ones remind only
 * the department, worded as still needing confirmation. Anything cancelled, completed or unplaceable
 * is skipped.
 */
export function planAppointmentReminders(
  appointments: ReminderAppointment[],
  window: ReminderWindow,
): PlannedReminder[] {
  const plan: PlannedReminder[] = [];
  for (const appointment of appointments) {
    if (appointment.status !== 'Confirmed' && appointment.status !== 'Pending') continue;
    const start = appointmentStart(appointment.date, appointment.time);
    if (!start || !inWindow(start, window)) continue;

    const at = formatManilaTime(start);
    const property = appointment.propertyName || 'your property';
    const confirmed = appointment.status === 'Confirmed';

    if (confirmed && appointment.userId) {
      plan.push({
        recipients: { uids: [appointment.userId] },
        notification: {
          type: 'appointment',
          title: 'Appointment tomorrow',
          message: `Reminder: your ${appointment.type || 'appointment'} for ${property} is tomorrow at ${at} (Manila time).`,
          relatedId: appointment.id,
        },
      });
    }

    plan.push({
      recipients: { roles: [handlingRole(appointment)] },
      notification: {
        type: 'appointment',
        title: confirmed ? 'Appointment in 24 hours' : 'Unconfirmed appointment in 24 hours',
        message:
          `${appointment.clientName || 'A customer'} — ${appointment.propertyName || 'a property'}, tomorrow at ${at}.` +
          (confirmed ? '' : ' It is still waiting for confirmation.'),
        relatedId: appointment.id,
      },
    });
  }
  return plan;
}

const CLOSED_EVENT_STATUSES = new Set(['Cancelled', 'Completed', 'No-show']);

/** The marketing coordinator's own calendar entries, reminded to the marketing role. */
export function planEventReminders(events: ReminderEvent[], window: ReminderWindow): PlannedReminder[] {
  const plan: PlannedReminder[] = [];
  for (const event of events) {
    if (typeof event.status === 'string' && CLOSED_EVENT_STATUSES.has(event.status)) continue;
    if (typeof event.startAt !== 'string') continue;
    const start = new Date(event.startAt);
    if (Number.isNaN(start.getTime()) || !inWindow(start, window)) continue;

    const title =
      event.type === 'Deadline/Reminder'
        ? 'Due in 24 hours'
        : event.type === 'Follow-up'
          ? 'Follow-up due tomorrow'
          : `${event.type || 'Event'} in 24 hours`;

    plan.push({
      recipients: { roles: ['marketing'] },
      notification: {
        type: 'marketing_event',
        title,
        message: `${event.title || 'A calendar entry'} — tomorrow at ${formatManilaTime(start)}.`,
        relatedId: event.id,
      },
    });
  }
  return plan;
}

/** Payment-due reminders go out at this Manila hour on the day before the due date. */
export const PAYMENT_REMINDER_HOUR = '09:00';

/**
 * The Manila calendar day whose payments are reminded in this run: the day whose 09:00 falls in the
 * window (24 h ahead), so each due date is reminded once, at 09:00 the day before. Null for the other
 * 23 runs. `start`/`end` bound that day, for querying `accountBalances.nextPaymentDate`.
 */
export function paymentReminderDay(window: ReminderWindow): { date: string; start: Date; end: Date } | null {
  for (const date of manilaDatesInWindow(window)) {
    const at = appointmentStart(date, PAYMENT_REMINDER_HOUR);
    if (at && inWindow(at, window)) {
      const start = appointmentStart(date, '00:00')!;
      return { date, start, end: new Date(start.getTime() + 24 * HOUR_MS) };
    }
  }
  return null;
}

export interface ReminderBalance {
  id: string;
  customerId?: string;
  monthlyDue?: unknown;
}

/**
 * Scope 7.6/8.11 "Payment reminders", sent on their own (the accountant's Remind button was the only
 * sender). One per customer whose next unpaid installment is due on `day`; reminders only, never a
 * payment link or channel (no online payments).
 */
export function planPaymentReminders(
  balances: ReminderBalance[],
  day: string,
  formatAmount: (value: number) => string,
): PlannedReminder[] {
  const customers: PlannedReminder[] = balances.flatMap((balance) => {
    const uid = balance.customerId || balance.id;
    if (!uid) return [];
    const amount = typeof balance.monthlyDue === 'number' && balance.monthlyDue > 0 ? `${formatAmount(balance.monthlyDue)} ` : '';
    return [{
      recipients: { uids: [uid] },
      notification: {
        type: 'payment_reminder',
        title: 'Payment due tomorrow',
        message: `Reminder: your ${amount}installment is due tomorrow (${day}). Contact Philstar if you have questions about your balance.`,
        relatedId: `payment-${uid}-${day}`,
      },
    }];
  });
  if (customers.length === 0) return customers;
  // One summary for the accountant, not one notice per customer (mock defense 2026-10-21, M1).
  const count = customers.length;
  return [...customers, {
    recipients: { roles: ['accountant'] },
    notification: {
      type: 'payment_reminder',
      title: 'Installments due tomorrow',
      message: `${count} customer${count === 1 ? ' has an installment' : 's have installments'} due tomorrow (${day}). See Customers for their balances.`,
      relatedId: `payments-due-${day}`,
    },
  }];
}
