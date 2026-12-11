import { describe, it, expect } from 'vitest';
import { downPaymentPercent, remainingToPay } from '@/lib/downPayment';

describe('down payment entered as an amount (team QA 2026-10-26)', () => {
  it('nets off only this house, completed and still-held rows', () => {
    const rows = [
      { propertyId: 'h', status: 'completed', amount: 100_000 },
      { propertyId: 'h', status: 'completed', amount: 50_000, releasedAt: new Date() },
      { propertyId: 'h', status: 'cancelled', amount: 70_000 },
      { propertyId: 'other', status: 'completed', amount: 30_000 },
    ];
    expect(remainingToPay(1_100_000, 'h', rows)).toBe(1_000_000);
    expect(remainingToPay(50_000, 'h', rows)).toBe(0);
  });

  it('derives the percentage from the amount', () => {
    expect(downPaymentPercent(200_000, 1_000_000)).toBe(20);
    expect(downPaymentPercent(333_333, 1_000_000)).toBe(33.33);
    expect(downPaymentPercent(0, 1_000_000)).toBe(0);
  });

  it('refuses an amount that cannot be a down payment', () => {
    expect(downPaymentPercent(-1, 1_000_000)).toBeNull();
    expect(downPaymentPercent(1_000_001, 1_000_000)).toBeNull();
    expect(downPaymentPercent(Number.NaN, 1_000_000)).toBeNull();
    expect(downPaymentPercent(10, 0)).toBeNull();
  });
});
