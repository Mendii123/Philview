import type { FinancialTransactionRecord, PaymentScheduleRecord } from './financial';

/**
 * "My Properties" -- what a customer sees after they have actually bought something.
 *
 * **This adds NO Firestore collection and no new field.** `paymentSchedules` is already keyed per
 * customer AND property (`propertyId` is required on `CreatePaymentScheduleInput`) and `transactions`
 * already carry an optional `propertyId`. The data to answer *"how do I stand on THIS house?"* has
 * been written since `financial.ts` shipped; nothing surfaced it. So this file is a pure regrouping
 * of records the client dashboard is already streaming -- the same constraint `dashboardAnalytics.ts`
 * works under, and the reason it can be unit-tested with no DOM.
 *
 * **Why a separate surface from Balance rather than a section inside it.** `accountBalances/{uid}` is
 * ONE aggregate across everything a customer owes -- available balance, reserved amount, total paid.
 * That is the right answer to *"what do I owe PMDI?"* and the wrong answer to *"is the Malolos house
 * on track?"*. A customer buying a second property makes the single figure actively misleading,
 * because a payment against one house moves the same number that represents the other. Balance keeps
 * the aggregate and stays as it is; this answers the per-property question beside it.
 *
 * **Ownership is derived, not stored.** A customer owns a property when an accountant has created a
 * payment schedule for that customer + property -- that schedule IS the record of the purchase.
 * Inventing an `owners` array on `properties/` would be a second source of truth that the SOD
 * approval flow does not write and Android does not read.
 */

export type OwnedPropertyStatus = 'paid' | 'overdue' | 'on-track';

export interface OwnedProperty {
  propertyId: string;
  propertyName: string;
  propertyType: string;
  schedule: PaymentScheduleRecord;
  transactions: FinancialTransactionRecord[];
  /** Contract price for this property alone. */
  totalPrice: number;
  /** Principal + interest over the whole term, which is what the customer will actually hand over. */
  totalAmountPayable: number;
  /** Sum of the schedule's own paid periods, plus any down payment already recorded. */
  totalPaid: number;
  remainingBalance: number;
  /** 0-100, clamped. Guards against a zero `totalAmountPayable` producing NaN or Infinity. */
  percentPaid: number;
  paidPeriods: number;
  totalPeriods: number;
  overduePeriods: number;
  nextDue: { periodNumber: number; dueDate: Date; amount: number } | null;
  status: OwnedPropertyStatus;
}

export interface MyPropertiesView {
  owned: OwnedProperty[];
  /**
   * Transactions carrying no `propertyId`, or one with no matching schedule.
   *
   * **Surfaced, never dropped.** `propertyId` is optional on a transaction, so a naive group-by
   * would silently hide real money from the customer -- the worst possible failure on a page whose
   * entire purpose is financial transparency. These are legitimate: a reservation taken before a
   * schedule exists, or an older record written before the field was populated.
   */
  unassignedTransactions: FinancialTransactionRecord[];
  /** Totals across every owned property, so the page can reconcile itself against Balance. */
  portfolio: { totalPrice: number; totalPaid: number; remainingBalance: number; count: number };
}

/** A payment counts as settled when the accountant marked the period paid. */
const isPaid = (status: string) => status === 'paid';

function toTime(value: Date | null | undefined): number {
  if (!value) return Number.POSITIVE_INFINITY;
  const t = value.getTime();
  return Number.isNaN(t) ? Number.POSITIVE_INFINITY : t;
}

/**
 * Groups a customer's schedules and transactions into one row per property.
 *
 * `properties` is optional and only supplies a nicer display name; a schedule that names a property
 * which has since been deleted still renders, using the name frozen on the schedule itself. Losing
 * the listing must not lose the customer's record of what they are paying for.
 */
export function buildMyPropertiesView(
  schedules: PaymentScheduleRecord[],
  // Defaulted because a customer can legitimately have a schedule and no transactions yet -- the
  // accountant creates the schedule at purchase, and the first payment lands later.
  transactions: FinancialTransactionRecord[] = [],
  properties: Array<{ id: string; name?: string; type?: string }> = [],
): MyPropertiesView {
  const nameById = new Map(properties.map((p) => [p.id, p.name]));

  // One schedule per property. If an accountant has somehow created two, the most recent wins and
  // the older is ignored rather than double-counted -- syncCustomerPaymentSchedule already treats
  // one-per-customer-per-property as the invariant.
  const byProperty = new Map<string, PaymentScheduleRecord>();
  for (const s of schedules) {
    if (!s.propertyId) continue;
    const existing = byProperty.get(s.propertyId);
    if (!existing || toTime(s.createdAt) > toTime(existing.createdAt)) byProperty.set(s.propertyId, s);
  }

  const txByProperty = new Map<string, FinancialTransactionRecord[]>();
  const unassignedTransactions: FinancialTransactionRecord[] = [];
  for (const t of transactions) {
    if (t.propertyId && byProperty.has(t.propertyId)) {
      const list = txByProperty.get(t.propertyId) ?? [];
      list.push(t);
      txByProperty.set(t.propertyId, list);
    } else {
      unassignedTransactions.push(t);
    }
  }

  const owned: OwnedProperty[] = [];
  for (const [propertyId, schedule] of byProperty) {
    const payments = schedule.payments ?? [];
    const paidPeriods = payments.filter((p) => isPaid(p.status)).length;
    const overduePeriods = payments.filter((p) => p.status === 'overdue').length;

    const paidFromSchedule = payments
      .filter((p) => isPaid(p.status))
      .reduce((sum, p) => sum + (p.paidAmount ?? p.totalPayment), 0);
    const totalPaid = paidFromSchedule + (schedule.downPayment ?? 0);

    const totalAmountPayable = schedule.totalAmountPayable ?? 0;
    // The down payment sits outside the amortised periods, so the denominator has to include it or
    // a customer who has paid 20% up front reads as 0% paid on day one.
    const payableIncludingDown = totalAmountPayable + (schedule.downPayment ?? 0);
    const remainingBalance = Math.max(payableIncludingDown - totalPaid, 0);
    const percentPaid = payableIncludingDown > 0
      ? Math.min(100, Math.max(0, (totalPaid / payableIncludingDown) * 100))
      : 0;

    const upcoming = payments
      .filter((p) => !isPaid(p.status))
      .sort((a, b) => toTime(a.dueDate) - toTime(b.dueDate))[0];

    const status: OwnedPropertyStatus =
      paidPeriods > 0 && paidPeriods === payments.length ? 'paid'
        : overduePeriods > 0 ? 'overdue'
          : 'on-track';

    owned.push({
      propertyId,
      propertyName: nameById.get(propertyId) ?? schedule.propertyName ?? 'Property',
      propertyType: schedule.propertyType ?? '',
      schedule,
      transactions: (txByProperty.get(propertyId) ?? []).sort(
        (a, b) => toTime(b.createdAt) - toTime(a.createdAt),
      ),
      totalPrice: schedule.totalPrice ?? 0,
      totalAmountPayable,
      totalPaid,
      remainingBalance,
      percentPaid,
      paidPeriods,
      totalPeriods: payments.length,
      overduePeriods,
      nextDue: upcoming
        ? { periodNumber: upcoming.periodNumber, dueDate: upcoming.dueDate, amount: upcoming.totalPayment }
        : null,
      status,
    });
  }

  // Overdue first, because that is the row the customer needs to act on; then the newest purchase
  // (its schedule's createdAt) on top, per Bench post-defense 2026-11-09; the name keeps ties stable.
  // Mirrored on Android (MyProperties.kt).
  owned.sort((a, b) => {
    if (a.status === 'overdue' && b.status !== 'overdue') return -1;
    if (b.status === 'overdue' && a.status !== 'overdue') return 1;
    return toTime(b.schedule.createdAt) - toTime(a.schedule.createdAt) || a.propertyName.localeCompare(b.propertyName);
  });

  return {
    owned,
    unassignedTransactions,
    portfolio: {
      count: owned.length,
      totalPrice: owned.reduce((s, o) => s + o.totalPrice, 0),
      totalPaid: owned.reduce((s, o) => s + o.totalPaid, 0),
      remainingBalance: owned.reduce((s, o) => s + o.remainingBalance, 0),
    },
  };
}
