/**
 * The line under the client dashboard's "Upcoming Appointments" count (Q87 H2).
 *
 * It read "Property viewings scheduled" for every upcoming appointment, so one PENDING consultation
 * request showed as a scheduled viewing. A request is not scheduled until staff confirm it, and an
 * appointment is not always a viewing, so the line now says how many are confirmed and how many are
 * still waiting, and never names a type.
 */
export function describeUpcomingAppointments(appointments: ReadonlyArray<{ status: string }>): string {
  if (appointments.length === 0) return 'None coming up';
  const confirmed = appointments.filter((apt) => apt.status === 'Confirmed').length;
  const pending = appointments.filter((apt) => apt.status === 'Pending').length;
  const parts: string[] = [];
  if (confirmed > 0) parts.push(`${confirmed} confirmed`);
  if (pending > 0) parts.push(`${pending} awaiting confirmation`);
  return parts.length > 0 ? parts.join(', ') : `${appointments.length} on record`;
}
