/**
 * What a recorded transaction may hold. Shared by the accountant's form and `/api/approve-pending`,
 * which checks it again because nobody reviews a record before it runs.
 */
export const TRANSACTION_DESCRIPTION_MAX = 300;

/**
 * Only an adjustment can be negative: every other type is stored by its own sign, so a payment typed
 * as -5000 used to save as +5000 with no word to the accountant.
 */
export function transactionAmountProblem(type: string, amount: number): string | null {
  if (!Number.isFinite(amount) || amount === 0) return 'Enter an amount other than zero.';
  if (amount < 0 && type !== 'adjustment') return 'Enter a positive amount. Only an adjustment can be negative.';
  return null;
}
