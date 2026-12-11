'use client';

import { formatDate } from '@/lib/dateFormat';
import { timeOf } from '@/lib/newestFirst';

/**
 * "Joined 21 Oct 2026" under an account in a list (mock defense 2026-10-21, M13). Reads `createdAt`,
 * else the older `joinDate`; renders nothing when the record has neither.
 */
export function JoinedDate({ record }: { record: { createdAt?: unknown; joinDate?: unknown } }) {
  const ms = Number.isFinite(timeOf(record.createdAt)) ? timeOf(record.createdAt) : timeOf(record.joinDate);
  if (!Number.isFinite(ms)) return null;
  return (
    <p className="text-xs text-muted-foreground">
      Joined <span className="figure">{formatDate(new Date(ms))}</span>
    </p>
  );
}
