import { timeOf } from './newestFirst';

/** "45 min", "3 h 20 min", "2 days 4 h" for a span in ms. */
export function formatSpan(ms: number): string {
  const minutes = Math.max(1, Math.round(ms / 60_000));
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return minutes % 60 ? `${hours} h ${minutes % 60} min` : `${hours} h`;
  const days = Math.floor(hours / 24);
  const dayText = `${days} ${days === 1 ? 'day' : 'days'}`;
  return hours % 24 ? `${dayText} ${hours % 24} h` : dayText;
}

/**
 * Team QA 2026-10-25: how long an inquiry took to resolve ("Resolved in 3 h 20 min"), or how long it
 * has been open ("Open 2 days"). Null when the record has no readable creation time.
 */
export function timeToResolution(
  inquiry: { createdAt?: unknown; resolvedAt?: unknown; respondedAt?: unknown; updatedAt?: unknown; status?: string },
  now: Date = new Date(),
): string | null {
  const created = timeOf(inquiry.createdAt);
  if (!Number.isFinite(created)) return null;
  // Records resolved before `resolvedAt` existed (2026-10-21, M10; none in production carried it on
  // 2026-10-25) fall back to when they were answered, then to their last update.
  const resolved = [inquiry.resolvedAt, inquiry.respondedAt, inquiry.updatedAt].map(timeOf).find(Number.isFinite) ?? Number.NaN;
  if (inquiry.status === 'Resolved') {
    return Number.isFinite(resolved) ? `Resolved in ${formatSpan(resolved - created)}` : null;
  }
  return `Open ${formatSpan(now.getTime() - created)}`;
}
