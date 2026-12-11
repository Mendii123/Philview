import { describe, expect, it } from 'vitest';
import { inPeriod, lifecycleDates } from '@/lib/recordLifecycle';

describe('lifecycleDates (M10)', () => {
  it('lists the stamps a record carries, in lifecycle order, once each', () => {
    const dates = lifecycleDates({
      createdAt: new Date('2026-10-01T01:00:00Z'),
      requestedAt: new Date('2026-10-01T00:00:00Z'),
      approvedAt: { toDate: () => new Date('2026-10-02T00:00:00Z') },
      completedAt: '2026-10-05T00:00:00Z',
      status: 'Completed',
    });
    expect(dates.map((d) => d.label)).toEqual(['Requested', 'Confirmed', 'Completed']);
    expect(dates[0].at.toISOString()).toBe('2026-10-01T00:00:00.000Z');
  });

  it('leaves out what the record does not have', () => {
    expect(lifecycleDates({ status: 'New' })).toEqual([]);
    expect(lifecycleDates({ createdAt: '2026-10-01', resolvedAt: '2026-10-03' }).map((d) => d.label)).toEqual(['Requested', 'Resolved']);
  });
});

describe('inPeriod (M11)', () => {
  const now = new Date('2026-10-21T12:00:00Z');
  const day = 24 * 60 * 60 * 1000;
  it('filters by the last 7 or 30 days and by this year', () => {
    expect(inPeriod(now.getTime() - 3 * day, '7d', now)).toBe(true);
    expect(inPeriod(now.getTime() - 10 * day, '7d', now)).toBe(false);
    expect(inPeriod(now.getTime() - 10 * day, '30d', now)).toBe(true);
    expect(inPeriod(new Date('2025-12-31T00:00:00Z').getTime(), 'year', now)).toBe(false);
    expect(inPeriod(0, 'all', now)).toBe(true);
    expect(inPeriod(0, '30d', now)).toBe(false);
  });
});
