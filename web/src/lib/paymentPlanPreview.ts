import { calculateAmortizationTotals } from './financial';

/**
 * The monthly total an accountant sees WHILE filling a payment schedule or a price quotation (team QA
 * 2026-10-27, QC-9 and QC-15). It is the schedule's own arithmetic (`calculateAmortizationTotals`, the
 * client twin of `/api/approve-pending`'s `genPayments`), so the preview equals what saving creates.
 *
 * `base` is what the down payment comes out of: for a schedule, the price less what this customer
 * already paid on the house (`remainingToPay`); for a quotation, the price.
 */
export type PaymentPlanPreview = {
  downPayment: number;
  financed: number;
  monthly: number;
  termMonths: number;
  totalInterest: number;
  /** The monthly payments added up: financed + interest. */
  totalOfPayments: number;
  /** Down payment + every monthly payment. */
  totalCost: number;
};

export function paymentPlanPreview(input: {
  base: number;
  downPayment: number;
  interestRate: number;
  termMonths: number;
}): PaymentPlanPreview | null {
  const { base, downPayment, interestRate, termMonths } = input;
  if (!(base > 0) || !Number.isFinite(downPayment) || downPayment < 0 || downPayment > base) return null;
  if (!Number.isFinite(interestRate) || interestRate < 0) return null;
  if (!Number.isInteger(termMonths) || termMonths <= 0) return null;
  const round = (value: number) => Math.round(value * 100) / 100;
  const financed = round(base - downPayment);
  const { monthlyPayment, totalInterest, totalPayable } = calculateAmortizationTotals(financed, interestRate, termMonths);
  return {
    downPayment: round(downPayment),
    financed,
    monthly: monthlyPayment,
    termMonths,
    totalInterest,
    totalOfPayments: totalPayable,
    totalCost: round(downPayment + totalPayable),
  };
}
