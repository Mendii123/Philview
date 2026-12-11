import { describe, it, expect } from 'vitest';
import { formatDate, formatDateTime } from '@/lib/dateFormat';

/**
 * S14 of the 2026-09-26 UI audit: client and staff lists printed raw ISO dates (`2026-09-04`) --
 * machine format, and a different shape from every other date in the app. One formatter, en-PH,
 * Asia/Manila, rendered in `figure` by the call sites.
 */
describe('formatDate', () => {
  it('a bare calendar date keeps its day (no timezone shift)', () => {
    expect(formatDate('2026-09-04')).toBe('4 Sep 2026');
    expect(formatDate('2026-12-31')).toBe('31 Dec 2026');
  });

  it('an ISO instant is shown in Manila time', () => {
    // 20:00 UTC on the 25th is 04:00 on the 26th in Manila.
    expect(formatDate('2026-09-25T20:00:00Z')).toBe('26 Sep 2026');
  });

  it('Date, Firestore Timestamp-like and seconds objects', () => {
    expect(formatDate(new Date(Date.UTC(2026, 8, 26, 2)))).toBe('26 Sep 2026');
    expect(formatDate({ toDate: () => new Date(Date.UTC(2026, 8, 26, 2)) })).toBe('26 Sep 2026');
    expect(formatDate({ seconds: Date.UTC(2026, 8, 26, 2) / 1000 })).toBe('26 Sep 2026');
  });

  it('missing or invalid input is an em dash, never "Invalid Date"', () => {
    expect(formatDate(null)).toBe('—');
    expect(formatDate(undefined)).toBe('—');
    expect(formatDate('')).toBe('—');
    expect(formatDate('not a date')).toBe('—');
  });
});

describe('formatDateTime', () => {
  it('date and 12-hour time in Manila', () => {
    expect(formatDateTime('2026-09-26T02:00:00Z')).toBe('26 Sep 2026, 10:00 AM');
    expect(formatDateTime('2026-09-26T13:05:00Z')).toBe('26 Sep 2026, 9:05 PM');
  });

  it('a bare date has no time to show', () => {
    expect(formatDateTime('2026-09-04')).toBe('4 Sep 2026');
  });

  it('invalid input is an em dash', () => {
    expect(formatDateTime('nope')).toBe('—');
  });
});
