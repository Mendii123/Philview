/**
 * Clock, deadline and formatting helpers for Philip's core. Pure: the clock is always an argument.
 */
import {
  COLD_INSTANCE_UPTIME_S,
  COLD_TURN_DEADLINE_MS,
  DEADLINE_SAFETY_MS,
  MANILA_UTC_OFFSET_MINUTES,
  TURN_DEADLINE_MS,
} from './config';

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

const toManila = (now: Date) => new Date(now.getTime() + MANILA_UTC_OFFSET_MINUTES * 60_000);

/** YYYY-MM-DD in Philippine time (UTC+8). Before 08:00 PHT the UTC date is still yesterday. */
export function manilaDateIso(now: Date): string {
  return toManila(now).toISOString().slice(0, 10);
}

/** The Manila date `days` after `now`. */
export function manilaDateIsoPlusDays(now: Date, days: number): string {
  return manilaDateIso(new Date(now.getTime() + days * 86_400_000));
}

export function manilaWeekday(now: Date): string {
  return WEEKDAYS[toManila(now).getUTCDay()];
}

/** HH:MM in Philippine time, for "as of" stamps. */
export function manilaClock(ms: number): string {
  return toManila(new Date(ms)).toISOString().slice(11, 16);
}

/** "PHP 14,500,000" (no decimals unless the amount has centavos). */
export function formatPeso(value: number): string {
  const hasCents = Math.round(value * 100) % 100 !== 0;
  return `PHP ${value.toLocaleString('en-US', {
    minimumFractionDigits: hasCents ? 2 : 0,
    maximumFractionDigits: 2,
  })}`;
}

export interface Deadline {
  readonly startedAt: number;
  readonly endsAt: number;
  remaining(): number;
  /** The timeout to give one call: the remaining budget minus the safety margin, optionally capped. */
  callBudget(cap?: number): number;
}

export function createDeadline(totalMs: number, clock: () => number = Date.now): Deadline {
  const startedAt = clock();
  const endsAt = startedAt + totalMs;
  return {
    startedAt,
    endsAt,
    remaining: () => Math.max(0, endsAt - clock()),
    callBudget: (cap?: number) => {
      const left = Math.max(0, endsAt - clock() - DEADLINE_SAFETY_MS);
      return cap === undefined ? left : Math.min(cap, left);
    },
  };
}

/** The turn deadline for this instance: shorter while the instance is freshly started (red team). */
export function turnDeadlineMs(uptimeSeconds: number): number {
  return uptimeSeconds < COLD_INSTANCE_UPTIME_S ? COLD_TURN_DEADLINE_MS : TURN_DEADLINE_MS;
}

export type Raced<T> = { ok: true; value: T } | { ok: false; reason: 'timeout' | 'error'; error?: unknown };

/**
 * Settle `promise` or give up after `ms`. Never rejects. The losing promise keeps running (and is
 * given a no-op catch so it can never become an unhandled rejection).
 */
export function raceWithTimeout<T>(promise: Promise<T>, ms: number): Promise<Raced<T>> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const guarded = promise.then(
    (value): Raced<T> => ({ ok: true, value }),
    (error: unknown): Raced<T> => ({ ok: false, reason: 'error', error })
  );
  const timeout = new Promise<Raced<T>>((resolve) => {
    timer = setTimeout(() => resolve({ ok: false, reason: 'timeout' }), Math.max(0, ms));
  });
  return Promise.race([guarded, timeout]).finally(() => {
    if (timer) clearTimeout(timer);
  });
}

export const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
