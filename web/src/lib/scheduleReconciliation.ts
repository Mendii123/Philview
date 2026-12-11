/**
 * Which periods of a payment schedule the customer's payments have covered, and what is still due.
 *
 * Pure (no Firebase import) because TWO writers need it and must agree: `financial.ts` in the
 * browser, and `/api/approve-pending` on the server. Every financial write in production goes through
 * that route (SOD), and until B97 the route never reconciled: an approved payment reached the ledger
 * while `accountBalances` kept `totalDue: 0` and no period was ever marked paid.
 */

const roundCurrency = (value: number) => Math.round(value * 100) / 100;

const toDate = (value: unknown): Date | undefined => {
  if (value instanceof Date) return value;
  if (typeof value === 'string') {
    const parsed = new Date(value);
    return Number.isNaN(parsed.getTime()) ? undefined : parsed;
  }
  if (value && typeof value === 'object') {
    const candidate = value as { toDate?: () => Date; seconds?: number };
    if (typeof candidate.toDate === 'function') return candidate.toDate();
    if (typeof candidate.seconds === 'number') return new Date(candidate.seconds * 1000);
  }
  return undefined;
};

type SchedulePeriod = { dueDate: unknown; totalPayment: number; paidDate?: unknown };

/**
 * What a schedule's periods should be credited with, out of everything paid toward its property.
 *
 * A payment made BEFORE the schedule existed already reduced its price (`totalPrice` is the original
 * price minus those payments), so crediting it to the periods as well would count it twice.
 */
export function paidTowardPeriods(
  paidForProperty: number,
  schedule: { totalPrice: number; originalPropertyPrice?: number | null },
): number {
  const nettedAtCreation =
    typeof schedule.originalPropertyPrice === 'number'
      ? Math.max(0, schedule.originalPropertyPrice - schedule.totalPrice)
      : 0;
  return roundCurrency(Math.max(0, paidForProperty - nettedAtCreation));
}

export function applyPaidAmountToSchedule<T extends SchedulePeriod>(
  payments: T[],
  totalPaidAmount: number,
  now: Date = new Date(),
) {
  let remainingCredit = roundCurrency(Math.max(0, totalPaidAmount));
  const nextPayments = payments.map((payment) => {
    const dueDate = toDate(payment.dueDate) ?? now;
    const appliedAmount = roundCurrency(Math.min(remainingCredit, payment.totalPayment));
    remainingCredit = roundCurrency(Math.max(0, remainingCredit - appliedAmount));
    const isFullyPaid = appliedAmount >= payment.totalPayment - 0.01;
    const isOverdue = !isFullyPaid && dueDate.getTime() < now.getTime();
    return {
      ...payment,
      dueDate,
      paidAmount: appliedAmount,
      paidDate: isFullyPaid ? toDate(payment.paidDate) ?? now : null,
      status: (isFullyPaid ? 'paid' : isOverdue ? 'overdue' : 'pending') as 'paid' | 'overdue' | 'pending',
    };
  });

  const firstOutstanding = nextPayments.find((payment) => payment.status !== 'paid');
  const totalDue = roundCurrency(
    nextPayments.reduce((sum, payment) => sum + Math.max(0, payment.totalPayment - payment.paidAmount), 0),
  );

  return {
    payments: nextPayments,
    totalDue,
    monthlyDue: firstOutstanding ? roundCurrency(firstOutstanding.totalPayment) : 0,
    nextPaymentDate: firstOutstanding?.dueDate ?? null,
  };
}
