import { describe, expect, it } from 'vitest';
import { balanceView } from '@/lib/balanceView';

const now = new Date('2026-10-21T12:00:00Z');
const rows = [
  { customerId: 'a', totalDue: 500, nextPaymentDate: '2026-10-25' },
  { customerId: 'b', totalDue: 900, nextPaymentDate: '2026-09-30' },
  { customerId: 'c', totalDue: 100, nextPaymentDate: '2027-01-15' },
  { customerId: 'd', totalDue: 300 },
];
const names: Record<string, string> = { a: 'Zed', b: 'Ana', c: 'Mia', d: 'Ben' };
const view = (period: Parameters<typeof balanceView>[1]['period'], sort: Parameters<typeof balanceView>[1]['sort']) =>
  balanceView(rows, { period, sort, now, nameOf: (id) => names[id] }).map((r) => r.customerId);

describe('balanceView (M5)', () => {
  it('filters by when the next payment is due', () => {
    expect(view('all', 'due-desc')).toEqual(['b', 'a', 'd', 'c']);
    expect(view('overdue', 'due-desc')).toEqual(['b']);
    expect(view('month', 'due-desc')).toEqual(['a']);
    expect(view('year', 'due-desc')).toEqual(['b', 'a']);
  });

  it('sorts by amount, next due date or name', () => {
    expect(view('all', 'due-asc')).toEqual(['c', 'd', 'a', 'b']);
    expect(view('all', 'next-due')).toEqual(['b', 'a', 'c', 'd']);
    expect(view('all', 'name')).toEqual(['b', 'd', 'c', 'a']);
  });
});
