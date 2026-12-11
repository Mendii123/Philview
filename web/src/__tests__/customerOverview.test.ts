import { describe, it, expect } from 'vitest';
import { customerOverview } from '@/lib/customerOverview';

describe('customerOverview (mock defense M3)', () => {
  it("keeps only that customer's records, newest first", () => {
    const view = customerOverview('c1', {
      appointments: [
        { id: 'a1', userId: 'c1', createdAt: '2026-10-01T00:00:00Z' },
        { id: 'a2', userId: 'c2', createdAt: '2026-10-02T00:00:00Z' },
        { id: 'a3', userId: 'c1', createdAt: '2026-10-03T00:00:00Z' },
      ],
      inquiries: [{ id: 'i1', userId: 'c2' }],
      transactions: [{ id: 't1', customerId: 'c1' }],
      balances: [{ customerId: 'c2', totalDue: 5 }, { customerId: 'c1', totalDue: 9 }],
      documents: [],
      quotations: [{ id: 'q1', customerId: 'c1' }],
    });
    expect(view.appointments.map((a) => a.id)).toEqual(['a3', 'a1']);
    expect(view.inquiries).toEqual([]);
    expect(view.transactions.map((t) => t.id)).toEqual(['t1']);
    expect(view.balance?.totalDue).toBe(9);
    expect(view.quotations.map((q) => q.id)).toEqual(['q1']);
  });

  it('has no balance for a customer without one', () => {
    const empty = { appointments: [], inquiries: [], transactions: [], balances: [], documents: [], quotations: [] };
    expect(customerOverview('c9', empty).balance).toBeNull();
  });
});
