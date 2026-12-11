import { timeOf } from './newestFirst';

/**
 * Mock defense 2026-10-21 (M10, M11): every request shows WHEN it was asked and when it was
 * answered, resolved, confirmed, completed or cancelled. Reads whatever lifecycle stamps the record
 * carries; a stamp the record does not have is simply left out.
 */
const STEPS: ReadonlyArray<readonly [field: string, label: string]> = [
  ['requestedAt', 'Requested'],
  ['createdAt', 'Requested'],
  ['submittedAt', 'Submitted'],
  ['respondedAt', 'Responded'],
  ['approvedAt', 'Confirmed'],
  ['resolvedAt', 'Resolved'],
  ['completedAt', 'Completed'],
  ['deliveredAt', 'Delivered'],
  ['cancelledAt', 'Cancelled'],
];

export interface LifecycleDate {
  label: string;
  at: Date;
}

export function lifecycleDates(record: object): LifecycleDate[] {
  const fields = record as Record<string, unknown>;
  const seen = new Set<string>();
  const out: LifecycleDate[] = [];
  for (const [field, label] of STEPS) {
    if (seen.has(label)) continue;
    const ms = timeOf(fields[field]);
    if (!Number.isFinite(ms)) continue;
    seen.add(label);
    out.push({ label, at: new Date(ms) });
  }
  return out;
}

export const HISTORY_PERIODS = [
  { value: 'all', label: 'All time' },
  { value: '7d', label: 'Last 7 days' },
  { value: '30d', label: 'Last 30 days' },
  { value: 'year', label: 'This year' },
] as const;
export type HistoryPeriod = (typeof HISTORY_PERIODS)[number]['value'];

/** Whether a record time falls in the period; a record with no time shows only under All time. */
export function inPeriod(ms: number, period: HistoryPeriod, now: Date = new Date()): boolean {
  if (period === 'all') return true;
  if (!ms) return false;
  if (period === 'year') return new Date(ms).getFullYear() === now.getFullYear();
  const days = period === '7d' ? 7 : 30;
  return now.getTime() - ms <= days * 24 * 60 * 60 * 1000;
}
