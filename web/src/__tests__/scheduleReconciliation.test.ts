import { describe, it, expect } from 'vitest';
import { applyPaidAmountToSchedule, paidTowardPeriods } from '@/lib/scheduleReconciliation';

const NOW = new Date('2026-10-12T00:00:00Z');
const periods = () => [
  { periodNumber: 1, dueDate: new Date('2026-09-12T00:00:00Z'), totalPayment: 1000 },
  { periodNumber: 2, dueDate: new Date('2026-11-12T00:00:00Z'), totalPayment: 1000 },
  { periodNumber: 3, dueDate: new Date('2026-12-12T00:00:00Z'), totalPayment: 1000 },
];

describe('applyPaidAmountToSchedule', () => {
  it('pays periods in order and reports what is still due', () => {
    const result = applyPaidAmountToSchedule(periods(), 1500, NOW);
    expect(result.payments.map((p) => [p.status, p.paidAmount])).toEqual([['paid', 1000], ['pending', 500], ['pending', 0]]);
    expect(result.totalDue).toBe(1500);
    expect(result.monthlyDue).toBe(1000);
    expect(result.nextPaymentDate).toEqual(new Date('2026-11-12T00:00:00Z'));
  });

  it('marks an unpaid period past its due date overdue', () => {
    const result = applyPaidAmountToSchedule(periods(), 0, NOW);
    expect(result.payments.map((p) => p.status)).toEqual(['overdue', 'pending', 'pending']);
    expect(result.totalDue).toBe(3000);
  });

  it('reads the due date of a Firestore Timestamp, which is what the server holds', () => {
    const stored = [{ dueDate: { toDate: () => new Date('2026-09-12T00:00:00Z') }, totalPayment: 1000 }];
    expect(applyPaidAmountToSchedule(stored, 0, NOW).payments[0]!.status).toBe('overdue');
  });

  it('leaves nothing due once every period is paid', () => {
    const result = applyPaidAmountToSchedule(periods(), 3000, NOW);
    expect(result.totalDue).toBe(0);
    expect(result.monthlyDue).toBe(0);
    expect(result.nextPaymentDate).toBeNull();
  });
});

describe('paidTowardPeriods', () => {
  it('does not credit the periods with what already reduced the schedule price', () => {
    // 100,000 paid before the schedule: the price was netted to 1,000,000 at creation.
    const schedule = { totalPrice: 1_000_000, originalPropertyPrice: 1_100_000 };
    expect(paidTowardPeriods(100_000, schedule)).toBe(0);
    expect(paidTowardPeriods(166_666.67, schedule)).toBe(66_666.67);
  });

  it('credits everything when nothing was paid before the schedule', () => {
    expect(paidTowardPeriods(500, { totalPrice: 1_000_000, originalPropertyPrice: 1_000_000 })).toBe(500);
    expect(paidTowardPeriods(500, { totalPrice: 1_000_000 })).toBe(500);
  });
});
