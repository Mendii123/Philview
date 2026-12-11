import { describe, expect, it } from 'vitest';
import { transactionAmountProblem } from '@/lib/transactionInput';

describe('transactionAmountProblem', () => {
  it('accepts a positive amount of every type', () => {
    for (const type of ['payment', 'reservation', 'refund', 'adjustment']) {
      expect(transactionAmountProblem(type, 5000)).toBeNull();
    }
  });

  it('refuses a negative amount unless it is an adjustment', () => {
    for (const type of ['payment', 'reservation', 'refund']) {
      expect(transactionAmountProblem(type, -5000)).toMatch(/positive/);
    }
    expect(transactionAmountProblem('adjustment', -5000)).toBeNull();
  });

  it('refuses zero and anything that is not a number', () => {
    expect(transactionAmountProblem('payment', 0)).toMatch(/other than zero/);
    expect(transactionAmountProblem('payment', Number.NaN)).toMatch(/other than zero/);
  });
});
