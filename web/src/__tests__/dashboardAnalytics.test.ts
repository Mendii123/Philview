import { describe, it, expect } from 'vitest';
import {
  outstandingBalances,
  toDate,
  countBy,
  monthlyTrend,
  monthlyTotal,
  isEmptySeries,
  percentage,
  splitBy,
} from '@/lib/dashboardAnalytics';

describe('toDate', () => {
  it('accepts every shape Firestore actually hands back', () => {
    const d = new Date('2026-09-16T00:00:00Z');
    expect(toDate(d)?.toISOString()).toBe(d.toISOString());
    expect(toDate('2026-09-16T00:00:00Z')?.toISOString()).toBe(d.toISOString());
    expect(toDate(d.getTime())?.toISOString()).toBe(d.toISOString());
    expect(toDate({ toDate: () => d })?.toISOString()).toBe(d.toISOString());
    expect(toDate({ seconds: Math.floor(d.getTime() / 1000) })?.toISOString()).toBe(d.toISOString());
  });

  /**
   * A NaN date does not throw -- it sorts silently to one end of a series and distorts a trend.
   * Returning null lets every caller skip the record instead.
   */
  it('returns null rather than an Invalid Date', () => {
    expect(toDate('not a date')).toBeNull();
    expect(toDate(Number.NaN)).toBeNull();
    expect(toDate(null)).toBeNull();
    expect(toDate(undefined)).toBeNull();
    expect(toDate({} as never)).toBeNull();
  });

  it('survives a toDate() that throws', () => {
    expect(
      toDate({
        toDate: () => {
          throw new Error('boom');
        },
      })
    ).toBeNull();
  });

  it('treats a server timestamp that has not round-tripped as no date, not as an error', () => {
    // Firestore reads a just-written serverTimestamp() back as null locally.
    expect(toDate(null)).toBeNull();
  });
});

describe('countBy', () => {
  const rows = [
    { status: 'Available' },
    { status: 'Sold' },
    { status: 'Available' },
    { status: '' },
    { status: undefined },
  ];

  it('collapses blank and missing values into one bucket instead of dropping them', () => {
    // Dropping them would make the chart disagree with the count on the tile above it.
    const points = countBy(rows, (r) => r.status);
    expect(points.reduce((sum, p) => sum + p.value, 0)).toBe(rows.length);
    expect(points.find((p) => p.label === 'Unspecified')?.value).toBe(2);
  });

  it('sorts by size, then alphabetically, when no order is given', () => {
    expect(countBy(rows, (r) => r.status).map((p) => p.label)).toEqual([
      'Available',
      'Unspecified',
      'Sold',
    ]);
  });

  it('honours a canonical order and parks unknown values at the end', () => {
    const points = countBy(rows, (r) => r.status, {
      order: ['Available', 'Reserved', 'Sold'],
    });
    expect(points.map((p) => p.label)).toEqual(['Available', 'Sold', 'Unspecified']);
  });

  it('returns nothing for no records', () => {
    expect(countBy([], () => 'x')).toEqual([]);
  });
});

describe('monthlyTrend', () => {
  const now = new Date(2026, 8, 16); // September 2026

  it('emits one bucket per month including empty ones', () => {
    // A trend drawn only from months that have data compresses a gap out of existence.
    const points = monthlyTrend([{ at: new Date(2026, 8, 1) }], (r) => r.at, { months: 6, now });
    expect(points).toHaveLength(6);
    expect(points.map((p) => p.label)).toEqual(['Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep']);
    expect(points.at(-1)?.value).toBe(1);
    expect(points.slice(0, 5).every((p) => p.value === 0)).toBe(true);
  });

  it('ignores records outside the window rather than folding them into the edges', () => {
    const points = monthlyTrend([{ at: new Date(2025, 0, 1) }], (r) => r.at, { months: 6, now });
    expect(points.every((p) => p.value === 0)).toBe(true);
  });

  it('skips undated records instead of bucketing them at the epoch', () => {
    const points = monthlyTrend([{ at: null }, { at: 'nonsense' }], (r) => r.at, {
      months: 3,
      now,
    });
    expect(points.every((p) => p.value === 0)).toBe(true);
  });

  it('crosses a year boundary correctly', () => {
    const points = monthlyTrend([{ at: new Date(2025, 11, 5) }], (r) => r.at, {
      months: 3,
      now: new Date(2026, 1, 10),
    });
    expect(points.map((p) => p.label)).toEqual(['Dec', 'Jan', 'Feb']);
    expect(points[0].value).toBe(1);
  });
});

describe('monthlyTotal', () => {
  const now = new Date(2026, 8, 16);

  it('sums amounts per month', () => {
    const rows = [
      { at: new Date(2026, 8, 2), amount: 1000 },
      { at: new Date(2026, 8, 20), amount: 500 },
      { at: new Date(2026, 7, 3), amount: 250 },
    ];
    const points = monthlyTotal(rows, (r) => r.at, (r) => r.amount, { months: 3, now });
    expect(points.map((p) => p.value)).toEqual([0, 250, 1500]);
  });

  /**
   * One NaN added to a running total poisons every later month, turning a single bad record into
   * an entirely blank chart. Skipping is the only safe behaviour.
   */
  it('skips non-finite amounts rather than coercing them', () => {
    const rows = [
      { at: new Date(2026, 8, 2), amount: Number.NaN },
      { at: new Date(2026, 8, 3), amount: Infinity },
      { at: new Date(2026, 8, 4), amount: 100 },
    ];
    const points = monthlyTotal(rows, (r) => r.at, (r) => r.amount, { months: 1, now });
    expect(points[0].value).toBe(100);
  });
});

describe('isEmptySeries', () => {
  /**
   * The case that matters: `monthlyTrend` always returns well-formed buckets, so a dashboard with
   * no records still gets six points. Drawing them produces a chart that looks authoritative and
   * says nothing -- which is exactly the state the production financial collections are in.
   */
  it('treats an all-zero series as empty', () => {
    expect(isEmptySeries([{ value: 0 }, { value: 0 }])).toBe(true);
    expect(isEmptySeries([])).toBe(true);
    expect(isEmptySeries([{ value: 0 }, { value: 1 }])).toBe(false);
  });
});

describe('percentage', () => {
  it('rounds, and returns 0 rather than NaN when there is nothing to divide by', () => {
    expect(percentage(1, 3)).toBe(33);
    expect(percentage(0, 0)).toBe(0);
    expect(percentage(5, 0)).toBe(0);
    expect(percentage(Number.NaN, 10)).toBe(0);
  });
});

describe('splitBy', () => {
  it('always totals the input length', () => {
    const rows = [{ archived: true }, { archived: false }, { archived: false }];
    const points = splitBy(rows, (r) => r.archived, { whenTrue: 'Archived', whenFalse: 'Active' });
    expect(points).toEqual([
      { label: 'Archived', value: 1 },
      { label: 'Active', value: 2 },
    ]);
    expect(points[0].value + points[1].value).toBe(rows.length);
  });
});

describe('outstandingBalances', () => {
  it('lists only customers who owe, largest first, with the same total the accountant sums', () => {
    const balances = [
      { customerId: 'a', totalDue: 0 },
      { customerId: 'b', totalDue: 5000 },
      { customerId: 'c', totalDue: 120000 },
    ];
    const result = outstandingBalances(balances);
    expect(result.owing.map((b) => b.customerId)).toEqual(['c', 'b']);
    expect(result.total).toBe(125000);
  });

  it('is empty, not NaN, for an empty ledger', () => {
    expect(outstandingBalances([])).toEqual({ total: 0, owing: [] });
  });
});
