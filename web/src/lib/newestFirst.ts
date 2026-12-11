/**
 * Mock defense 2026-10-21: "in some list everywhere, recent datas or new activities show up at the
 * bottom and not at the top". A list read with no sort comes back in Firestore document-id order,
 * which is random, so every record list is put newest first through here before it is shown.
 */
// `joinDate` dates an account; `date` is the day an inquiry was made, read last. A record with a `time`
// slot is a booking, whose `date` is the VISIT day, so it is never read as when the record was made:
// that sank or floated new bookings by when they were booked FOR (post-defense 2026-11-09).
const TIME_FIELDS = ['createdAt', 'requestedAt', 'submittedAt', 'updatedAt', 'joinDate', 'date'] as const;

/** A stored time in ms -- a Date, ms number, ISO/date string, Firestore Timestamp or `{seconds}` -- or NaN. */
export function timeOf(value: unknown): number {
  if (value instanceof Date) return value.getTime();
  if (typeof value === 'number') return value > 0 ? value : Number.NaN;
  if (typeof value === 'string') return Date.parse(value);
  if (typeof (value as { toDate?: unknown } | null)?.toDate === 'function') return (value as { toDate: () => Date }).toDate().getTime();
  const seconds = (value as { seconds?: unknown } | null)?.seconds;
  if (typeof seconds === 'number') return seconds * 1000;
  return Number.NaN;
}

/** {@link timeOf} as a Date, or undefined when unreadable. */
export function dateOf(value: unknown): Date | undefined {
  const ms = timeOf(value);
  return Number.isFinite(ms) ? new Date(ms) : undefined;
}

/** When a record was made, in ms: the first readable of `createdAt`, `requestedAt`, `submittedAt`, `updatedAt`, `joinDate`, `date` (not a booking's); 0 if none. */
export function recordTime(record: object): number {
  const fields = record as Record<string, unknown>;
  for (const key of TIME_FIELDS) {
    if (key === 'date' && 'time' in fields) continue;
    const ms = timeOf(fields[key]);
    if (Number.isFinite(ms)) return ms;
  }
  return 0;
}

/** A copy of `items`, newest first; records with no time keep their order at the end. */
export const newestFirst = <T extends object>(items: readonly T[]): T[] =>
  items.map((item, index) => ({ item, index, time: recordTime(item) }))
    .sort((a, b) => b.time - a.time || a.index - b.index)
    .map((entry) => entry.item);
