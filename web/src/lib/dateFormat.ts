/**
 * Reader-facing dates (2026-09-26 UI audit, S14): lists printed raw ISO strings (`2026-09-04`).
 * `26 Sep 2026` / `26 Sep 2026, 10:00 AM`, en-PH, always in Manila time. Call sites render the
 * result in the `figure` utility so dates line up like the rest of the app's figures.
 *
 * Pure and DOM-free (unit-tested in `dateFormat.test.ts`).
 */
const TIME_ZONE = 'Asia/Manila';
const EMPTY = '—';

const DATE_FMT = new Intl.DateTimeFormat('en-PH', { day: 'numeric', month: 'short', year: 'numeric', timeZone: TIME_ZONE });
const TIME_FMT = new Intl.DateTimeFormat('en-PH', { hour: 'numeric', minute: '2-digit', hour12: true, timeZone: TIME_ZONE });
const BARE_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

type DateLike = Date | string | number | { toDate: () => Date } | { seconds: number } | null | undefined;

/** A bare `YYYY-MM-DD` is a CALENDAR date: pin it to noon Manila so no zone can move its day. */
function toInstant(value: unknown): { date: Date; hasTime: boolean } | null {
  if (value == null || value === '') return null;
  let date: Date | null = null;
  let hasTime = true;
  if (value instanceof Date) date = value;
  else if (typeof value === 'number') date = new Date(value);
  else if (typeof value === 'string') {
    const m = BARE_DATE.exec(value.trim());
    if (m) {
      date = new Date(`${m[1]}-${m[2]}-${m[3]}T12:00:00+08:00`);
      hasTime = false;
    } else date = new Date(value);
  } else if (typeof value === 'object') {
    const v = value as { toDate?: () => Date; seconds?: number };
    if (typeof v.toDate === 'function') date = v.toDate();
    else if (typeof v.seconds === 'number') date = new Date(v.seconds * 1000);
  }
  if (!date || Number.isNaN(date.getTime())) return null;
  return { date, hasTime };
}

function datePart(date: Date): string {
  // en-PH renders "Sep 26, 2026"; the app's figure style is day-first: "26 Sep 2026".
  const parts = Object.fromEntries(DATE_FMT.formatToParts(date).map((p) => [p.type, p.value]));
  return `${parts.day} ${parts.month} ${parts.year}`;
}

export function formatDate(value: DateLike | unknown): string {
  const instant = toInstant(value);
  return instant ? datePart(instant.date) : EMPTY;
}

export function formatDateTime(value: DateLike | unknown): string {
  const instant = toInstant(value);
  if (!instant) return EMPTY;
  if (!instant.hasTime) return datePart(instant.date);
  return `${datePart(instant.date)}, ${TIME_FMT.format(instant.date).replace(/\s?([ap])\.?m\.?$/i, (_, a) => ` ${a.toUpperCase()}M`)}`;
}
