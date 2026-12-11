import type { AppointmentRecord } from './appointments';
import type { InquiryRecord } from './inquiries';
import type { PropertyRecord } from './properties';
import { manilaDateKey } from './appointmentTime';

/** "14:00" -> 840 minutes; an unreadable time sorts last rather than first. */
const minutesOf = (time: string) => {
  const match = /^(\d{1,2}):(\d{2})/.exec((time ?? '').trim());
  return match ? Number(match[1]) * 60 + Number(match[2]) : Number.POSITIVE_INFINITY;
};

/**
 * §7.3 "Today's appointments": the broker department's appointments (`!department` counts, for
 * records older than the field) dated today in Philippine time, soonest first. Every status is
 * kept -- a cancellation today is still something the broker should see.
 */
export function brokerAppointmentsToday(
  appointments: AppointmentRecord[],
  now: Date = new Date()
): AppointmentRecord[] {
  const today = manilaDateKey(now);
  return appointments
    .filter((appointment) => (appointment.department ?? 'broker') === 'broker' && appointment.date === today)
    .sort((a, b) => minutesOf(a.time) - minutesOf(b.time));
}

export type CustomerPropertyRow = {
  property: PropertyRecord;
  /** How the customer is linked to it: a booked appointment, an inquiry, or both. */
  links: Array<'appointment' | 'inquiry'>;
};

/**
 * §7.3 "Property Information -- customer-specific property details": the listings one customer has
 * booked or asked about, with the listing's own type, location, size, price and status.
 *
 * Built only from what a broker may read. Ownership lives in `paymentSchedules` and quotations in
 * `quotations`, and `firestore.rules` gives both to financial staff only, so a reserved or bought
 * unit shows here only when the customer also booked or asked about it. A record naming a property
 * with no id, or an id no longer listed, is left out: there are no details to show for it.
 */
export function customerPropertyRows(
  customerId: string,
  appointments: AppointmentRecord[],
  inquiries: InquiryRecord[],
  properties: PropertyRecord[]
): CustomerPropertyRow[] {
  const links = new Map<string, Set<'appointment' | 'inquiry'>>();
  const link = (propertyId: string | undefined, kind: 'appointment' | 'inquiry') => {
    if (!propertyId) return;
    links.set(propertyId, (links.get(propertyId) ?? new Set()).add(kind));
  };
  appointments.filter((a) => a.userId === customerId).forEach((a) => link(a.propertyId, 'appointment'));
  inquiries.filter((i) => i.userId === customerId).forEach((i) => link(i.propertyId, 'inquiry'));

  return properties
    .filter((property) => links.has(property.id))
    .map((property) => ({ property, links: [...(links.get(property.id) ?? [])].sort() }))
    .sort((a, b) => a.property.name.localeCompare(b.property.name));
}
