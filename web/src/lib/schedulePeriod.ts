/**
 * The period a "Record this month's payment" pays (team QA 2026-10-25): the first period not yet
 * fully paid, and what is left on it. Null when every period is paid.
 */
export function currentDuePeriod(
  payments: ReadonlyArray<{ periodNumber: number; dueDate: Date; totalPayment: number; paidAmount?: number; status?: string }>,
): { periodNumber: number; dueDate: Date; amountDue: number } | null {
  for (const p of payments) {
    const left = Math.round((p.totalPayment - (p.paidAmount ?? (p.status === 'paid' ? p.totalPayment : 0))) * 100) / 100;
    if (left > 0.01) return { periodNumber: p.periodNumber, dueDate: p.dueDate, amountDue: left };
  }
  return null;
}

/**
 * The words on the schedule's record button (team QA 2026-10-27, batch 5, QE-2): once a payment for
 * this house is recorded in the current month, the next one is next month's. `today` is `YYYY-MM-DD`
 * on the accountant's clock; a row's month is its `recordedDate` (the payment date typed in).
 */
export function schedulePaymentLabel(
  transactions: ReadonlyArray<{ customerId?: string; propertyId?: string; type?: string; status?: string; recordedDate?: string; releasedAt?: unknown }>,
  customerId: string,
  propertyId: string,
  today: string,
): string {
  const month = today.slice(0, 7);
  const paidThisMonth = transactions.some(
    (t) =>
      t.customerId === customerId &&
      t.propertyId === propertyId &&
      t.type === 'payment' &&
      t.status === 'completed' &&
      !t.releasedAt &&
      (t.recordedDate ?? '').slice(0, 7) === month,
  );
  return paidThisMonth ? "Record next month's payment" : "Record this month's payment";
}
