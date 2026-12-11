/**
 * What a Venues & Events appointment is for (team QA 2026-10-27, QC-14, Bench: "category on the
 * booking"). The customer picks it when booking; it is stored as `eventCategory` and shown as a
 * label on the marketing coordinator's Appointments page.
 *
 * **It no longer routes (team QA 2026-10-27, batch 5, QE-4, Bench: "all three to Appointments").**
 * QC-14 sent events and venue bookings to the Events page and consultations to Appointments; the
 * team expected every booking in Appointments, so every marketing booking lands there and the
 * Events page lists the team's own calendar events (`teamEventRows()`, `marketingCalendar.ts`).
 * A booking without one (older records, Philip's bookings, Android so far) simply has no label.
 */
export const EVENT_CATEGORIES = ['event', 'venue_booking', 'consultation'] as const;
export type EventCategory = (typeof EVENT_CATEGORIES)[number];

export const EVENT_CATEGORY_LABELS: Record<EventCategory, string> = {
  event: 'Event (a party, launch or gathering)',
  venue_booking: 'Venue booking (reserve a place)',
  consultation: 'Consultation (ask the marketing team)',
};

/** Short form for a staff list: "Venue booking". */
export const EVENT_CATEGORY_SHORT: Record<EventCategory, string> = {
  event: 'Event',
  venue_booking: 'Venue booking',
  consultation: 'Consultation',
};

export function parseEventCategory(value: unknown): EventCategory | undefined {
  return typeof value === 'string' && (EVENT_CATEGORIES as readonly string[]).includes(value)
    ? (value as EventCategory)
    : undefined;
}

export const VENUES_AND_EVENTS_TYPE = 'Venues & Events Consultation';
