import { recordTime } from "./newestFirst";
import type { AppointmentRecord } from "./appointments";
import type { MarketingEventRecord } from "./marketingEvents";
import { manilaDateKey } from "./appointmentTime";

export interface CalendarItem {
  id: string;
  source: "appointment" | "marketingEvent";
  title: string;
  start: Date;
  end: Date;
  venueId?: string;
  status: string;
  raw: AppointmentRecord | MarketingEventRecord;
}

function parseIso(value: string): Date | null {
  if (!value) return null;
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

/** `appointments` carries no duration; synthesize a one-hour block for the grid. */
function appointmentToCalendarItem(appt: AppointmentRecord): CalendarItem | null {
  const dateMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec((appt.date ?? "").trim());
  if (!dateMatch) return null;
  const timeMatch = /^(\d{1,2}):(\d{2})$/.exec((appt.time ?? "").trim());
  const hours = timeMatch ? Number(timeMatch[1]) : 9;
  const minutes = timeMatch ? Number(timeMatch[2]) : 0;
  const start = new Date(
    Number(dateMatch[1]),
    Number(dateMatch[2]) - 1,
    Number(dateMatch[3]),
    hours,
    minutes
  );
  return {
    id: appt.id,
    source: "appointment",
    title: `${appt.clientName || "Client"} — ${appt.type}`,
    start,
    end: new Date(start.getTime() + 60 * 60 * 1000),
    status: appt.status,
    raw: appt,
  };
}

function marketingEventToCalendarItem(event: MarketingEventRecord): CalendarItem | null {
  const start = parseIso(event.startAt);
  if (!start) return null;
  const end = parseIso(event.endAt) ?? new Date(start.getTime() + 60 * 60 * 1000);
  return {
    id: event.id,
    source: "marketingEvent",
    title: event.title,
    start,
    end,
    venueId: event.venueId,
    status: event.status,
    raw: event,
  };
}

/**
 * Merges customer-submitted marketing appointments with coordinator-created events into one
 * calendar-ready, chronologically-sorted list — a read-only join, same shape as this project's own
 * `mergeFurnitureCatalog()` precedent on the Android side. Neither source is copied or mutated.
 *
 * Appointments are filtered to `department === 'marketing'` first, the same filter
 * `MarketingCoordinatorDashboard`'s existing Events page already applies. An appointment with an
 * unparseable date/time is dropped from the grid rather than crashing it — there is nowhere valid
 * to place it, and the existing Events list page still shows it.
 */
export function mergeMarketingCalendarItems(
  appointments: AppointmentRecord[],
  marketingEvents: MarketingEventRecord[]
): CalendarItem[] {
  const fromAppointments = appointments
    .filter((a) => (a.department ?? "broker") === "marketing")
    .map(appointmentToCalendarItem)
    .filter((item): item is CalendarItem => item !== null);
  const fromEvents = marketingEvents
    .map(marketingEventToCalendarItem)
    .filter((item): item is CalendarItem => item !== null);
  return [...fromAppointments, ...fromEvents].sort(
    (a, b) => a.start.getTime() - b.start.getTime()
  );
}

export interface VenueConflict {
  item: CalendarItem;
}

/**
 * Venue double-booking check for the create/edit form. Advisory, not a gate — this project's own
 * furniture-placement logic already established "occupied is a hint, not a refusal" for the same
 * reason: a coordinator may legitimately need to override.
 *
 * A candidate with no venue never conflicts (Follow-up/Deadline events aren't venue-bound).
 * `excludeId` leaves the candidate's own prior state out of its own conflict check when editing.
 */
export function findVenueConflicts(
  candidate: { venueId?: string; start: Date; end: Date; excludeId?: string },
  items: CalendarItem[]
): VenueConflict[] {
  if (!candidate.venueId) return [];
  return items
    .filter((item) => {
      if (item.venueId !== candidate.venueId) return false;
      if (candidate.excludeId && item.id === candidate.excludeId) return false;
      return overlaps(item, candidate);
    })
    .map((item) => ({ item }));
}

const overlaps = (a: { start: Date; end: Date }, b: { start: Date; end: Date }) =>
  a.start.getTime() < b.end.getTime() && a.end.getTime() > b.start.getTime();

/** Calendar entries that no longer hold their slot. */
const RELEASED_EVENT_STATUSES = new Set(["Cancelled", "No-show", "Completed"]);

/**
 * §7.5 "confirm appointment requests ... based on availability": what already holds the
 * coordinator's calendar during this appointment's one-hour block -- a live coordinator entry, or
 * another CONFIRMED marketing appointment. `appointments` carry no venue, so availability here is
 * the calendar's, not one venue's (`findVenueConflicts` above needs a `venueId` on the candidate).
 * Advisory like that check: the dashboard shows the clash and asks for "Confirm anyway".
 */
export function findAppointmentConflicts(appointment: AppointmentRecord, items: CalendarItem[]): CalendarItem[] {
  const candidate = appointmentToCalendarItem(appointment);
  if (!candidate) return [];
  return items.filter((item) => {
    if (item.id === appointment.id) return false;
    const holdsSlot =
      item.source === "appointment" ? item.status === "Confirmed" : !RELEASED_EVENT_STATUSES.has(item.status);
    return holdsSlot && overlaps(item, candidate);
  });
}

/**
 * §7.5 "Ongoing events": coordinator entries under way now or starting today (Philippine day),
 * soonest first. Follow-ups and deadlines are tasks, not events, and have their own list below.
 */
export function ongoingMarketingEvents(events: MarketingEventRecord[], now: Date = new Date()): CalendarItem[] {
  const today = manilaDateKey(now);
  return events
    .filter((event) => event.type !== "Follow-up" && event.type !== "Deadline/Reminder")
    .map(marketingEventToCalendarItem)
    .filter((item): item is CalendarItem => item !== null)
    .filter(
      (item) =>
        !RELEASED_EVENT_STATUSES.has(item.status) &&
        ((item.start <= now && item.end > now) || manilaDateKey(item.start) === today)
    )
    .sort((a, b) => a.start.getTime() - b.start.getTime());
}

/** §7.5 "Follow-ups": open Follow-up entries from today (Philippine day) onward, soonest first. */
export function upcomingFollowUps(events: MarketingEventRecord[], now: Date = new Date()): CalendarItem[] {
  const today = manilaDateKey(now);
  return events
    .filter((event) => event.type === "Follow-up")
    .map(marketingEventToCalendarItem)
    .filter((item): item is CalendarItem => item !== null)
    .filter((item) => !RELEASED_EVENT_STATUSES.has(item.status) && manilaDateKey(item.start) >= today)
    .sort((a, b) => a.start.getTime() - b.start.getTime());
}

export interface TeamEventRow {
  event: MarketingEventRecord;
  start: Date;
  end: Date | null;
  /** Not over yet, and neither cancelled nor completed. */
  upcoming: boolean;
}

/**
 * The marketing Events page (team QA 2026-10-27, batch 5, QE-4): the team's own calendar entries of
 * type Event, since every customer booking now lands on Appointments. Upcoming first (soonest
 * first), then the rest (latest first). An entry with no readable start is left out.
 */
export function teamEventRows(events: MarketingEventRecord[], now: Date = new Date()): TeamEventRow[] {
  const rows: TeamEventRow[] = [];
  for (const event of events) {
    if (event.type !== "Event") continue;
    const start = parseIso(event.startAt);
    if (!start) continue;
    const end = parseIso(event.endAt);
    const over = (end ?? start).getTime() < now.getTime();
    rows.push({ event, start, end, upcoming: !over && event.status !== "Cancelled" && event.status !== "Completed" });
  }
  // Newest-created first in each group (Bench, post-defense 2026-11-09); the event's own date breaks ties.
  const order = (a: TeamEventRow, b: TeamEventRow) =>
    recordTime(b.event) - recordTime(a.event) || b.start.getTime() - a.start.getTime();
  const upcoming = rows.filter((r) => r.upcoming).sort(order);
  const rest = rows.filter((r) => !r.upcoming).sort(order);
  return [...upcoming, ...rest];
}
