/**
 * A Marketing calendar entry made for a real customer (team QA 2026-11-01, QG-20). The entry lives in
 * `marketingEvents/`, which customers cannot read, so the customer gets their own appointment row:
 * that is what their Appointments page shows on both platforms. Pure, so the route stays thin.
 */
export interface MarketingScheduleInput {
  title: string;
  date: string;
  time: string;
  eventType: string;
}

export function marketingScheduleProblem(input: Partial<MarketingScheduleInput>): string | null {
  if (!input.title?.trim()) return 'A title is required.';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.date ?? '')) return 'A valid date is required.';
  if (!/^\d{2}:\d{2}$/.test(input.time ?? '')) return 'A valid time is required.';
  return null;
}

/**
 * The appointment document, minus the customer's identity and the timestamps the route stamps. The
 * entry's notes stay out: they are the team's own, and a customer can read this row.
 */
export function marketingScheduleAppointment(input: MarketingScheduleInput) {
  return {
    propertyId: 'n/a',
    propertyName: input.title.trim().slice(0, 120),
    date: input.date,
    time: input.time,
    status: 'Confirmed',
    type: 'Venues & Events Consultation',
    department: 'marketing',
    eventCategory: input.eventType === 'Event' ? 'event' : 'consultation',
  };
}
