import { describe, it, expect } from 'vitest';
import { buildMyPropertiesView } from '@/lib/myProperties';
import type { FinancialTransactionRecord, PaymentScheduleRecord, PaymentSchedulePaymentRecord } from '@/lib/financial';

/**
 * The grouping behind My Properties. The risk this pins is not layout -- it is that a customer's
 * money gets misattributed or silently dropped on the one page whose purpose is transparency.
 */

function payment(n: number, over: Partial<PaymentSchedulePaymentRecord> = {}): PaymentSchedulePaymentRecord {
  return {
    periodNumber: n,
    dueDate: new Date(2026, n - 1, 1),
    principal: 800,
    interest: 200,
    totalPayment: 1000,
    remainingBalance: 0,
    status: 'pending',
    ...over,
  };
}

function schedule(over: Partial<PaymentScheduleRecord> = {}): PaymentScheduleRecord {
  return {
    id: 's1',
    customerId: 'c1',
    propertyId: 'p1',
    propertyName: 'Tierra Vista',
    propertyType: 'House and Lot',
    totalPrice: 100000,
    downPayment: 0,
    downPaymentPercentage: 0,
    loanAmount: 100000,
    interestRate: 6,
    termMonths: 3,
    monthlyAmortization: 1000,
    totalInterest: 0,
    totalAmountPayable: 3000,
    startDate: new Date(2026, 0, 1),
    endDate: new Date(2026, 2, 1),
    payments: [payment(1), payment(2), payment(3)],
    createdAt: new Date(2026, 0, 1),
    ...over,
  };
}

function tx(over: Partial<FinancialTransactionRecord> = {}): FinancialTransactionRecord {
  return {
    id: 't1',
    customerId: 'c1',
    type: 'payment',
    amount: 1000,
    description: 'Monthly payment',
    status: 'completed',
    balanceBefore: 0,
    balanceAfter: 0,
    recordedDate: '2026-01-01',
    createdAt: new Date(2026, 0, 1),
    ...over,
  };
}

describe('buildMyPropertiesView', () => {
  it('derives ownership from the payment schedule, with no new field', () => {
    const v = buildMyPropertiesView([schedule()], [], []);
    expect(v.owned).toHaveLength(1);
    expect(v.owned[0].propertyId).toBe('p1');
    expect(v.owned[0].propertyName).toBe('Tierra Vista');
  });

  it('keeps each property separate, which is the whole point of the page', () => {
    const v = buildMyPropertiesView(
      [schedule(), schedule({ id: 's2', propertyId: 'p2', propertyName: 'Aurora Heights' })],
      [tx({ id: 'ta', propertyId: 'p1', amount: 500 }), tx({ id: 'tb', propertyId: 'p2', amount: 700 })],
    );
    expect(v.owned).toHaveLength(2);
    const byId = Object.fromEntries(v.owned.map((o) => [o.propertyId, o]));
    expect(byId.p1.transactions.map((t) => t.id)).toEqual(['ta']);
    expect(byId.p2.transactions.map((t) => t.id)).toEqual(['tb']);
  });

  // The defect a naive group-by would introduce.
  it('NEVER drops a transaction that has no propertyId -- it surfaces it instead', () => {
    const v = buildMyPropertiesView([schedule()], [tx({ id: 'orphan', propertyId: undefined })]);
    expect(v.owned[0].transactions).toHaveLength(0);
    expect(v.unassignedTransactions.map((t) => t.id)).toEqual(['orphan']);
  });

  it('also surfaces a transaction whose propertyId matches no schedule', () => {
    const v = buildMyPropertiesView([schedule()], [tx({ id: 'stray', propertyId: 'p-gone' })]);
    expect(v.unassignedTransactions.map((t) => t.id)).toEqual(['stray']);
  });

  it('counts a down payment toward progress, so 20% down does not read as 0% paid', () => {
    const v = buildMyPropertiesView([schedule({ downPayment: 1000, totalAmountPayable: 3000 })]);
    // 1000 paid of (3000 payable + 1000 down) = 25%
    expect(v.owned[0].totalPaid).toBe(1000);
    expect(v.owned[0].percentPaid).toBeCloseTo(25, 5);
  });

  it('sums paid periods using paidAmount when it differs from the scheduled figure', () => {
    const v = buildMyPropertiesView([
      schedule({ payments: [payment(1, { status: 'paid', paidAmount: 1200 }), payment(2), payment(3)] }),
    ]);
    expect(v.owned[0].totalPaid).toBe(1200);
    expect(v.owned[0].paidPeriods).toBe(1);
  });

  it('never returns NaN or Infinity when the payable total is zero', () => {
    const v = buildMyPropertiesView([schedule({ totalAmountPayable: 0, downPayment: 0, payments: [] })]);
    expect(Number.isFinite(v.owned[0].percentPaid)).toBe(true);
    expect(v.owned[0].percentPaid).toBe(0);
    expect(v.owned[0].remainingBalance).toBe(0);
  });

  it('clamps percentPaid at 100 when a customer overpays', () => {
    const v = buildMyPropertiesView([
      schedule({ totalAmountPayable: 1000, payments: [payment(1, { status: 'paid', paidAmount: 5000 })] }),
    ]);
    expect(v.owned[0].percentPaid).toBe(100);
    expect(v.owned[0].remainingBalance).toBe(0);
  });

  it('reports the next unpaid period, in due-date order', () => {
    const v = buildMyPropertiesView([
      schedule({ payments: [payment(1, { status: 'paid' }), payment(2), payment(3)] }),
    ]);
    expect(v.owned[0].nextDue?.periodNumber).toBe(2);
  });

  it('has no next due once every period is settled, and reads as paid', () => {
    const v = buildMyPropertiesView([
      schedule({ payments: [1, 2, 3].map((n) => payment(n, { status: 'paid' })) }),
    ]);
    expect(v.owned[0].nextDue).toBeNull();
    expect(v.owned[0].status).toBe('paid');
  });

  it('marks a property overdue when any period is', () => {
    const v = buildMyPropertiesView([
      schedule({ payments: [payment(1, { status: 'overdue' }), payment(2), payment(3)] }),
    ]);
    expect(v.owned[0].status).toBe('overdue');
    expect(v.owned[0].overduePeriods).toBe(1);
  });

  it('sorts overdue properties first, then by name', () => {
    const v = buildMyPropertiesView([
      schedule({ id: 'a', propertyId: 'pa', propertyName: 'Aurora' }),
      schedule({ id: 'z', propertyId: 'pz', propertyName: 'Zenith', payments: [payment(1, { status: 'overdue' })] }),
      schedule({ id: 'b', propertyId: 'pb', propertyName: 'Bayanihan' }),
    ]);
    expect(v.owned.map((o) => o.propertyName)).toEqual(['Zenith', 'Aurora', 'Bayanihan']);
  });

  it('keeps the schedule name when the listing has been deleted', () => {
    // Losing the property document must not lose the customer's record of what they are paying for.
    const v = buildMyPropertiesView([schedule()], [], []);
    expect(v.owned[0].propertyName).toBe('Tierra Vista');
  });

  it('prefers the live listing name over the one frozen on the schedule', () => {
    const v = buildMyPropertiesView([schedule()], [], [{ id: 'p1', name: 'Tierra Vista Phase 2' }]);
    expect(v.owned[0].propertyName).toBe('Tierra Vista Phase 2');
  });

  it('keeps the most recent schedule if a property somehow has two, rather than double-counting', () => {
    const v = buildMyPropertiesView([
      schedule({ id: 'old', createdAt: new Date(2026, 0, 1), totalPrice: 1 }),
      schedule({ id: 'new', createdAt: new Date(2026, 5, 1), totalPrice: 999 }),
    ]);
    expect(v.owned).toHaveLength(1);
    expect(v.owned[0].schedule.id).toBe('new');
    expect(v.owned[0].totalPrice).toBe(999);
  });

  it('portfolio totals reconcile with the sum of the rows', () => {
    const v = buildMyPropertiesView([
      schedule({ downPayment: 500 }),
      schedule({ id: 's2', propertyId: 'p2', propertyName: 'Aurora', downPayment: 250 }),
    ]);
    expect(v.portfolio.count).toBe(2);
    expect(v.portfolio.totalPaid).toBe(v.owned.reduce((s, o) => s + o.totalPaid, 0));
    expect(v.portfolio.remainingBalance).toBe(v.owned.reduce((s, o) => s + o.remainingBalance, 0));
  });

  it('a customer who has bought nothing gets an empty view, not a crash', () => {
    const v = buildMyPropertiesView([], [tx({ propertyId: undefined })]);
    expect(v.owned).toEqual([]);
    expect(v.portfolio.count).toBe(0);
    expect(v.unassignedTransactions).toHaveLength(1);
  });

  it('puts the newest purchase on top when neither is overdue (post-defense 2026-11-09)', () => {
    const view = buildMyPropertiesView([
      schedule({ id: 'old', propertyId: 'p1', propertyName: 'Alpha', createdAt: new Date(2026, 0, 1) }),
      schedule({ id: 'new', propertyId: 'p2', propertyName: 'Zulu', createdAt: new Date(2026, 5, 1) }),
    ]);
    expect(view.owned.map((o) => o.propertyName)).toEqual(['Zulu', 'Alpha']);
  });
});
