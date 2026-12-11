import { timeOf } from './newestFirst';

/**
 * Mock defense 2026-10-21 (M5): "for the account balances there should be more options when
 * viewing, like dropdown and sorting by year or by month". Filters the owing balances by when the
 * next payment is due and orders them; the Director's Account Balances card uses it.
 */
export const BALANCE_PERIODS = [
  { value: 'all', label: 'Any due date' },
  { value: 'overdue', label: 'Overdue' },
  { value: 'month', label: 'Due this month' },
  { value: 'year', label: 'Due this year' },
] as const;
export type BalancePeriod = (typeof BALANCE_PERIODS)[number]['value'];

export const BALANCE_SORTS = [
  { value: 'due-desc', label: 'Highest due first' },
  { value: 'due-asc', label: 'Lowest due first' },
  { value: 'next-due', label: 'Next due date first' },
  { value: 'name', label: 'Customer name A-Z' },
] as const;
export type BalanceSort = (typeof BALANCE_SORTS)[number]['value'];

export function balanceView<T extends { totalDue: number; nextPaymentDate?: unknown; customerId: string }>(
  owing: readonly T[],
  options: { period: BalancePeriod; sort: BalanceSort; nameOf: (customerId: string) => string; now?: Date },
): T[] {
  const now = options.now ?? new Date();
  const dueMs = (b: T) => timeOf(b.nextPaymentDate);
  const kept = owing.filter((b) => {
    if (options.period === 'all') return true;
    const ms = dueMs(b);
    if (!Number.isFinite(ms)) return false;
    const due = new Date(ms);
    if (options.period === 'overdue') return ms < now.getTime();
    if (options.period === 'month') return due.getFullYear() === now.getFullYear() && due.getMonth() === now.getMonth();
    return due.getFullYear() === now.getFullYear();
  });
  const byName = (a: T, b: T) => options.nameOf(a.customerId).localeCompare(options.nameOf(b.customerId));
  const sorters: Record<BalanceSort, (a: T, b: T) => number> = {
    'due-desc': (a, b) => b.totalDue - a.totalDue,
    'due-asc': (a, b) => a.totalDue - b.totalDue,
    // A balance with no next due date goes last.
    'next-due': (a, b) => (Number.isFinite(dueMs(a)) ? dueMs(a) : Infinity) - (Number.isFinite(dueMs(b)) ? dueMs(b) : Infinity),
    name: byName,
  };
  return [...kept].sort(sorters[options.sort]);
}
