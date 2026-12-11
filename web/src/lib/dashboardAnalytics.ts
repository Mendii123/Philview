/**
 * Chart-ready series for the five staff dashboards.
 *
 * ## Pure on purpose
 *
 * Nothing here touches Firestore. Every function takes records the dashboard is **already
 * streaming** and returns plain arrays, for two reasons. The unit suite runs with
 * `environment: 'node'` and no jsdom, so logic that lives inside a `.tsx` cannot be tested at all --
 * the same reason `appointmentTime.ts`, `chatWidgetActions.ts` and `recentActivity.ts` were
 * extracted. And the listener count is already a standing concern: **adding analytics must not add
 * a single `onSnapshot`.** Every series below is derived from data the page has in hand.
 *
 * ## Empty is a real answer, and the most likely one
 *
 * `transactions` and `paymentSchedules` are **empty in production** -- the entire financial ledger
 * has never had a document written. So the honest default for several of these charts is "no data
 * yet", and every consumer must render that as a sentence rather than as empty axes. A chart with
 * no bars reads as broken; a line saying there is nothing to show reads as true. [[isEmptySeries]]
 * exists so no caller has to reinvent that check.
 *
 * ## Dates
 *
 * Firestore hands back `Timestamp`, ISO strings, epoch numbers and `Date` depending on who wrote
 * the field and whether the write has round-tripped through the server yet. [[toDate]] accepts all
 * of them and returns `null` rather than an `Invalid Date`, because a NaN timestamp silently sorts
 * to one end of a series and quietly distorts a trend instead of failing.
 */

/** Anything Firestore might hand back for a date field. */
export type DateLike =
  | Date
  | string
  | number
  | { toDate: () => Date }
  | { seconds: number }
  | null
  | undefined;

export type CountPoint = { label: string; value: number };
export type TrendPoint = { label: string; value: number; iso: string };

/**
 * Normalises every date shape Firestore produces. Returns `null` for anything unusable.
 *
 * **A server timestamp reads back as `null` locally until the write round-trips** (the same reason
 * the notification bell keeps a JS sort next to its `orderBy`), so "no date yet" is a normal state
 * for a just-created record, not a corruption.
 */
export function toDate(value: DateLike): Date | null {
  if (value == null) return null;
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value;
  if (typeof value === 'number') {
    const d = new Date(value);
    return Number.isNaN(d.getTime()) ? null : d;
  }
  if (typeof value === 'string') {
    const d = new Date(value);
    return Number.isNaN(d.getTime()) ? null : d;
  }
  if (typeof value === 'object') {
    if ('toDate' in value && typeof value.toDate === 'function') {
      try {
        const d = value.toDate();
        return d instanceof Date && !Number.isNaN(d.getTime()) ? d : null;
      } catch {
        return null;
      }
    }
    if ('seconds' in value && typeof value.seconds === 'number') {
      const d = new Date(value.seconds * 1000);
      return Number.isNaN(d.getTime()) ? null : d;
    }
  }
  return null;
}

/**
 * Counts records by a field, newest-irrelevant, largest first.
 *
 * Blank, missing and unrecognised values collapse into one `fallback` bucket rather than being
 * dropped. **Dropping them would make the chart disagree with the count on the tile above it**, and
 * a total that does not add up is worse than an "Unspecified" slice that does.
 */
export function countBy<T>(
  records: readonly T[],
  pick: (record: T) => string | null | undefined,
  options: { fallback?: string; order?: readonly string[] } = {}
): CountPoint[] {
  const fallback = options.fallback ?? 'Unspecified';
  const tally = new Map<string, number>();
  for (const record of records) {
    const raw = pick(record);
    const key = typeof raw === 'string' && raw.trim() !== '' ? raw.trim() : fallback;
    tally.set(key, (tally.get(key) ?? 0) + 1);
  }
  const points = [...tally].map(([label, value]) => ({ label, value }));
  if (options.order) {
    const rank = new Map(options.order.map((label, i) => [label.toLowerCase(), i]));
    return points.sort((a, b) => {
      const ra = rank.get(a.label.toLowerCase()) ?? Number.MAX_SAFE_INTEGER;
      const rb = rank.get(b.label.toLowerCase()) ?? Number.MAX_SAFE_INTEGER;
      return ra !== rb ? ra - rb : b.value - a.value;
    });
  }
  return points.sort((a, b) => b.value - a.value || a.label.localeCompare(b.label));
}

const MONTH_LABELS = [
  'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
  'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
];

/**
 * A count per month for the last `months` months, ending with the month containing `now`.
 *
 * **Empty months are emitted as zero rather than skipped.** A trend drawn only from months that
 * happen to have data compresses a gap out of existence -- three records in January and three in
 * June would read as a flat line rather than as a six-month drought.
 */
export function monthlyTrend<T>(
  records: readonly T[],
  pick: (record: T) => DateLike,
  options: { months?: number; now?: Date } = {}
): TrendPoint[] {
  const months = Math.max(1, options.months ?? 6);
  const now = options.now ?? new Date();

  const buckets: TrendPoint[] = [];
  const index = new Map<string, number>();
  for (let i = months - 1; i >= 0; i -= 1) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    index.set(key, buckets.length);
    buckets.push({ label: MONTH_LABELS[d.getMonth()], value: 0, iso: key });
  }

  for (const record of records) {
    const d = toDate(pick(record));
    if (!d) continue;
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    const at = index.get(key);
    if (at !== undefined) buckets[at].value += 1;
  }
  return buckets;
}

/**
 * Sums a numeric field per month, for money rather than counts.
 *
 * Non-finite values are skipped rather than coerced: `NaN` added to a running total poisons every
 * later month in the series, turning one bad record into an entirely blank chart.
 */
export function monthlyTotal<T>(
  records: readonly T[],
  pick: (record: T) => DateLike,
  amount: (record: T) => number | null | undefined,
  options: { months?: number; now?: Date } = {}
): TrendPoint[] {
  const buckets = monthlyTrend([], () => null, options);
  const index = new Map(buckets.map((b, i) => [b.iso, i]));
  for (const record of records) {
    const d = toDate(pick(record));
    if (!d) continue;
    const value = amount(record);
    if (typeof value !== 'number' || !Number.isFinite(value)) continue;
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    const at = index.get(key);
    if (at !== undefined) buckets[at].value += value;
  }
  return buckets;
}

/**
 * True when a series carries no information worth drawing.
 *
 * **An all-zero series counts as empty**, which is the point. `monthlyTrend` always returns one
 * bucket per month, so a dashboard with no records still gets six well-formed points -- and drawing
 * them produces a chart that looks authoritative and says nothing.
 */
export function isEmptySeries(points: readonly { value: number }[]): boolean {
  return points.length === 0 || points.every((p) => p.value === 0);
}

/** Percentage of `part` in `total`, rounded, and 0 rather than NaN when the total is 0. */
export function percentage(part: number, total: number): number {
  if (!Number.isFinite(part) || !Number.isFinite(total) || total <= 0) return 0;
  return Math.round((part / total) * 100);
}

/**
 * Splits records into two named buckets by a predicate, for the active/archived and
 * resolved/outstanding pairs every staff dashboard shows.
 */
export function splitBy<T>(
  records: readonly T[],
  predicate: (record: T) => boolean,
  labels: { whenTrue: string; whenFalse: string }
): CountPoint[] {
  let yes = 0;
  for (const record of records) if (predicate(record)) yes += 1;
  return [
    { label: labels.whenTrue, value: yes },
    { label: labels.whenFalse, value: records.length - yes },
  ];
}

/**
 * §7.2 "Account balances" on the Director's dashboard: the customers who still owe, largest first,
 * and the total. Sums `totalDue` exactly as the accountant's Outstanding Due tile does, so the two
 * dashboards cannot show different totals for the same ledger.
 */
export function outstandingBalances<T extends { totalDue: number }>(
  balances: readonly T[]
): { total: number; owing: T[] } {
  const owing = balances.filter((balance) => balance.totalDue > 0).sort((a, b) => b.totalDue - a.totalDue);
  return { total: balances.reduce((sum, balance) => sum + (balance.totalDue ?? 0), 0), owing };
}

/**
 * Canonical display orders, so the same vocabulary is drawn in the same order on every dashboard.
 *
 * **Deliberately NOT a colour map.** `statusColors.ts` owns hue for property status and
 * `ClientDashboard` owns it for payment schedules, and Q54's whole lesson was that a second palette
 * for the same idea is the defect. These are orderings only.
 */
export const STATUS_ORDER = {
  property: ['Available', 'Reserved', 'Sold'],
  appointment: ['Pending', 'Confirmed', 'Completed', 'Cancelled'],
  inquiry: ['New', 'Open', 'In Progress', 'Resolved', 'Closed'],
  quotation: ['Draft', 'Sent', 'Accepted', 'Declined', 'Expired'],
  interior: ['Pending', 'Approved', 'Rejected'],
  documentRequest: ['Requested', 'Approved', 'Delivered', 'Rejected', 'Cancelled'],
  approval: ['pending', 'approved', 'rejected'],
} as const;
