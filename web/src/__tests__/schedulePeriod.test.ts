import { describe, expect, it } from 'vitest';
import { currentDuePeriod, schedulePaymentLabel } from '@/lib/schedulePeriod';

const period = (n: number, paidAmount?: number, status?: string) => ({
  periodNumber: n, dueDate: new Date(`2026-${String(n + 10).padStart(2, '0')}-24`), totalPayment: 1000, paidAmount, status,
});

describe('currentDuePeriod', () => {
  it('is the first period not fully paid, with what is left on it', () => {
    expect(currentDuePeriod([period(1, 1000), period(2, 400), period(3, 0)])).toMatchObject({ periodNumber: 2, amountDue: 600 });
  });
  it('reads a period marked paid without a paid amount as paid', () => {
    expect(currentDuePeriod([period(1, undefined, 'paid'), period(2)])?.periodNumber).toBe(2);
  });
  it('is null when everything is paid', () => {
    expect(currentDuePeriod([period(1, 1000)])).toBeNull();
  });
});

describe('schedulePaymentLabel (team QA 2026-10-27, batch 5, QE-2)', () => {
  const row = (recordedDate: string, extra: Record<string, unknown> = {}) => ({
    customerId: 'c', propertyId: 'summerfield', type: 'payment', status: 'completed', recordedDate, ...extra,
  });

  it("says next month's once this month's payment for the house is recorded", () => {
    expect(schedulePaymentLabel([row('2026-10-27')], 'c', 'summerfield', '2026-10-28')).toBe("Record next month's payment");
  });

  it("says this month's otherwise", () => {
    expect(schedulePaymentLabel([], 'c', 'summerfield', '2026-10-28')).toBe("Record this month's payment");
    expect(schedulePaymentLabel([row('2026-09-27')], 'c', 'summerfield', '2026-10-28')).toBe("Record this month's payment");
    // Another house, another customer, a reservation, or a released row does not count.
    expect(schedulePaymentLabel([row('2026-10-27', { propertyId: 'other' })], 'c', 'summerfield', '2026-10-28')).toBe("Record this month's payment");
    expect(schedulePaymentLabel([row('2026-10-27', { customerId: 'x' })], 'c', 'summerfield', '2026-10-28')).toBe("Record this month's payment");
    expect(schedulePaymentLabel([row('2026-10-27', { type: 'reservation' })], 'c', 'summerfield', '2026-10-28')).toBe("Record this month's payment");
    expect(schedulePaymentLabel([row('2026-10-27', { releasedAt: new Date() })], 'c', 'summerfield', '2026-10-28')).toBe("Record this month's payment");
  });
});
