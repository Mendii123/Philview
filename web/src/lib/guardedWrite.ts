/**
 * One guard for every staff write button that mutates a real record (Q69).
 *
 * Two defects travelled together at ~10 sites, and this closes both:
 *
 * 1. **No in-flight disable.** A double-click fired the write twice, and because every one of these
 *    writes notifies the customer, the customer got TWO notifications for one action. On
 *    `createStaffAccount` / `createNewClient` it was worse than noisy -- two `pendingApprovals` docs
 *    for the same person, or two customer accounts with two balance records.
 * 2. **An optimistic update whose `catch` only `console.error`s.** The row was rewritten in local
 *    state *before* the await, so a rejected write left staff looking at "Confirmed" while the
 *    customer still saw "Pending". On the lists that are one-shot fetches rather than `onSnapshot`
 *    (broker appointments, accountant properties) that lie survived the whole session.
 *
 * **Why the optimistic update is kept rather than removed.** Several of these lists are one-shot
 *    fetches, so dropping the optimistic write would leave the row visibly unchanged until a manual
 *    refresh -- worse than the bug. The fix is to pair it with a real rollback, not to delete it.
 *
 * This is deliberately a plain async function with injected state accessors and no `react` import,
 * so the unit suite can exercise it under `environment: 'node'` (there is no jsdom -- see DEVELOPER_GUIDE.md).
 * `useGuardedWrite` in `./useGuardedWrite` is the thin React wrapper components actually call.
 */

export interface GuardedWriteOptions<T> {
  /** Identifies the in-flight row. Two buttons on the same row share it, which is intended: a row is confirmed or declined, never both. */
  key: string;
  /** Current in-flight key, or null. */
  pendingKey: string | null;
  setPendingKey: (key: string | null) => void;
  /** Applied before the write so the UI responds immediately. Optional. */
  optimistic?: () => void;
  /** Undoes `optimistic` when the write throws. Required whenever `optimistic` is supplied. */
  rollback?: () => void;
  write: () => Promise<T>;
  /** Surfaces the failure to the user -- a `toast.error`, never only a console line. */
  onError: (error: unknown) => void;
  /** Key -> time it may run again. Given, a saved write cannot repeat for `REPEAT_COOLDOWN_MS`. */
  recent?: Map<string, number>;
}

/**
 * Team QA 2026-11-01 (QG-6): the in-flight check stops a double-click, but a fast write finishes
 * between two clicks of someone spamming the button, so each click wrote again.
 */
export const REPEAT_COOLDOWN_MS = 1500;

/**
 * Runs one guarded write. Returns the write's value, or `undefined` when the call was suppressed
 * as a duplicate or the write threw.
 *
 * **Suppression is by ANY in-flight key, not just a matching one.** A single pending slot per
 * surface means a staff member cannot fire Confirm on row A and Decline on row B in the same tick;
 * that is the conservative reading and it matches how these lists are actually used.
 */
export async function runGuardedWrite<T>(options: GuardedWriteOptions<T>): Promise<T | undefined> {
  const { key, pendingKey, setPendingKey, optimistic, rollback, write, onError, recent } = options;

  if (pendingKey !== null) return undefined;
  if ((recent?.get(key) ?? 0) > Date.now()) return undefined;

  setPendingKey(key);
  optimistic?.();

  try {
    const result = await write();
    recent?.set(key, Date.now() + REPEAT_COOLDOWN_MS);
    return result;
  } catch (error) {
    rollback?.();
    onError(error);
    return undefined;
  } finally {
    setPendingKey(null);
  }
}
