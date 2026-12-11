'use client';

import React from 'react';
import { PropertyStatus } from './PropertyStatus';
import { propertyStatusCounts } from '@/lib/propertySummary';
import { lotsWithoutHouse } from '@/lib/propertyReport';
import { subscribeToLots } from '@/lib/lots';

/** Lot statuses are lower-case ("available"); the summary speaks the listings' words. */
const lotSummaryStatus = (status: string) => status.charAt(0).toUpperCase() + status.slice(1);

/**
 * Mock defense 2026-10-21 (M12): "property summaries for all, like how many pending or reserved".
 * One row of counts -- total, then each status -- at the top of every staff role's property view.
 * Houses and lots count together (team QA 2026-10-30), and a lot carrying a house counts as that house.
 */
export function PropertySummary({ properties, className }: { properties: ReadonlyArray<{ id: string; status?: string }>; className?: string }) {
  const [lots, setLots] = React.useState<Array<{ status: string; propertyId: string | null }>>([]);
  React.useEffect(() => subscribeToLots(setLots), []);
  const rows = [...properties, ...lotsWithoutHouse(lots, properties).map((lot) => ({ status: lotSummaryStatus(lot.status) }))];
  const { total, byStatus } = propertyStatusCounts(rows);
  return (
    <div className={className ?? 'mb-6 grid grid-cols-2 gap-3 sm:grid-cols-4'} aria-label="Property summary">
      <div className="border bg-card p-4">
        <p className="text-xs uppercase tracking-wide text-muted-foreground">All listings</p>
        <p className="figure mt-1 text-2xl font-semibold text-foreground">{total}</p>
      </div>
      {byStatus.map(({ status, count }) => (
        <div key={status} className="border bg-card p-4">
          <PropertyStatus status={status} />
          <p className="figure mt-1 text-2xl font-semibold text-foreground">{count}</p>
        </div>
      ))}
    </div>
  );
}
