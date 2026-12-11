/**
 * Team QA 2026-10-26: the accountant enters a schedule's down payment as an AMOUNT and the percentage
 * is worked out from it. The base is what is left to pay on the house: its price less what this
 * customer already paid toward it, exactly as `/api/approve-pending` nets it off before amortising.
 */

/** Price less this customer's completed, still-held rows on the house (never below zero). */
export function remainingToPay(
  price: number,
  propertyId: string,
  transactions: ReadonlyArray<{ propertyId?: string | null; status?: string; amount: number; releasedAt?: unknown }>,
): number {
  const paid = transactions
    .filter((t) => t.propertyId === propertyId && t.status === 'completed' && !t.releasedAt)
    .reduce((sum, t) => sum + t.amount, 0);
  return Math.max(0, Math.round((price - paid) * 100) / 100);
}

/** The down payment as a percentage of what is left, to two decimals; null when it cannot be one. */
export function downPaymentPercent(amount: number, remaining: number): number | null {
  if (!Number.isFinite(amount) || amount < 0 || !(remaining > 0) || amount > remaining) return null;
  return Math.round((amount / remaining) * 10000) / 100;
}
