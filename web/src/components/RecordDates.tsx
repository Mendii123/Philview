'use client';

import { formatDateTime } from '@/lib/dateFormat';
import { lifecycleDates } from '@/lib/recordLifecycle';

/**
 * "Requested 21 Oct 2026, 5:56 PM · Resolved 22 Oct 2026, 9:10 AM" (mock defense 2026-10-21, M10):
 * every lifecycle stamp the record carries. Renders nothing for a record with none.
 */
export function RecordDates({ record, className }: { record: object; className?: string }) {
  const dates = lifecycleDates(record);
  if (dates.length === 0) return null;
  return (
    <p className={className ?? 'text-xs text-muted-foreground'}>
      {dates.map((d, i) => (
        <span key={d.label}>
          {i > 0 ? ' · ' : ''}
          {d.label} <span className="figure">{formatDateTime(d.at)}</span>
        </span>
      ))}
    </p>
  );
}
