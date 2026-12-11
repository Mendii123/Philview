import { describe, it, expect, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

vi.mock('@/lib/firebaseClient', () => ({ db: {}, auth: {} }));

import { paymentPlanPreview } from '@/lib/paymentPlanPreview';

/** Team QA 2026-10-27 (QC-9, QC-15): the monthly total while filing a schedule or a quotation. */
describe('paymentPlanPreview', () => {
  it("equals the schedule's own arithmetic (the demo client's Villa Hasen loan)", () => {
    const plan = paymentPlanPreview({ base: 13_040_000, downPayment: 2_608_000, interestRate: 5, termMonths: 60 });
    expect(plan).toEqual({
      downPayment: 2_608_000,
      financed: 10_432_000,
      monthly: 196_864.71,
      termMonths: 60,
      totalInterest: 1_379_882.59,
      totalOfPayments: 11_811_882.59,
      totalCost: 14_419_882.59,
    });
  });

  it('the QA case: PHP 500,000 down on Malolos Home II at 10% for 60 months', () => {
    const plan = paymentPlanPreview({ base: 11_520_000, downPayment: 500_000, interestRate: 10, termMonths: 60 });
    expect(plan?.financed).toBe(11_020_000);
    expect(plan?.monthly).toBe(234_142.43); // standard amortization formula, computed independently
  });

  it('zero interest splits the loan evenly', () => {
    expect(paymentPlanPreview({ base: 1_200, downPayment: 0, interestRate: 0, termMonths: 12 })?.monthly).toBe(100);
  });

  it.each([
    ['no property', { base: 0, downPayment: 0, interestRate: 5, termMonths: 60 }],
    ['blank down payment', { base: 1_000, downPayment: Number.NaN, interestRate: 5, termMonths: 60 }],
    ['down payment above the base', { base: 1_000, downPayment: 1_001, interestRate: 5, termMonths: 60 }],
    ['negative rate', { base: 1_000, downPayment: 0, interestRate: -1, termMonths: 60 }],
    ['fractional term', { base: 1_000, downPayment: 0, interestRate: 5, termMonths: 6.5 }],
    ['zero term', { base: 1_000, downPayment: 0, interestRate: 5, termMonths: 0 }],
  ])('nothing to show for %s', (_label, input) => {
    expect(paymentPlanPreview(input)).toBeNull();
  });

  it('sits in both accountant forms', () => {
    const accountant = readFileSync(join(process.cwd(), 'src/components/dashboards/AccountantDashboard.tsx'), 'utf8');
    expect(accountant).toMatch(/<PaymentPlanPreview\s+base=\{scheduleRemaining\}/);
    expect(accountant).toMatch(/<PaymentPlanPreview\s+base=\{quotationProperty\?\.price \?\? 0\}/);
    expect(accountant).toMatch(/downPaymentAmount: Number\(quotationForm\.downPaymentAmount\)/);
  });
});
