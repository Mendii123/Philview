'use client';

import React from 'react';
import { GitCompare, X } from 'lucide-react';
import { Button } from './ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from './ui/dialog';
import type { Property } from './data/mockData';
import { compareRows, MAX_COMPARE } from '@/lib/propertyCompare';

/**
 * The compare bar and its table (respondent feedback 2026-10-27, item 14). The bar appears once a
 * listing is ticked; the table puts up to three listings side by side, one column each.
 */
export function PropertyCompareBar({
  selected,
  onClear,
  onRemove,
  onViewDetails,
}: {
  selected: readonly Property[];
  onClear: () => void;
  onRemove: (id: string) => void;
  onViewDetails: (property: Property) => void;
}) {
  const [open, setOpen] = React.useState(false);
  if (selected.length === 0) return null;
  const rows = compareRows(selected);

  return (
    <>
      <div className="sticky bottom-[calc(5.5rem+env(safe-area-inset-bottom))] xl:bottom-4 z-30 mx-auto mt-8 flex max-w-3xl flex-wrap items-center justify-between gap-3 border border-border bg-card px-4 py-3" role="region" aria-label="Compare properties">
        <p className="text-sm">
          <span className="figure font-semibold">{selected.length}</span> of <span className="figure">{MAX_COMPARE}</span> selected to compare
          {selected.length < 2 ? ' — pick one more' : ''}
        </p>
        <div className="flex gap-2">
          <Button variant="outline" size="sm" onClick={() => { setOpen(false); onClear(); }}>Clear</Button>
          <Button size="sm" disabled={selected.length < 2} onClick={() => setOpen(true)}>
            <GitCompare className="mr-1 h-4 w-4" aria-hidden="true" />
            Compare
          </Button>
        </div>
      </div>
      <Dialog open={open && selected.length >= 2} onOpenChange={setOpen}>
        <DialogContent className="max-w-5xl">
          <DialogHeader>
            <DialogTitle>Compare properties</DialogTitle>
            <DialogDescription>Side by side, from each listing&apos;s own record. Prices and specifications are sample figures.</DialogDescription>
          </DialogHeader>
          <div className="overflow-x-auto">
            <table className="w-full text-sm" data-testid="compare-table">
              <thead>
                <tr className="border-b border-border">
                  <th scope="col" className="py-2 pr-4 text-left font-medium text-muted-foreground">
                    <span className="sr-only">Attribute</span>
                  </th>
                  {selected.map((property) => (
                    <th key={property.id} scope="col" className="min-w-40 py-2 pr-4 text-left align-top">
                      <div className="flex items-start justify-between gap-2">
                        <button type="button" className="text-left font-semibold text-primary-ink hover:underline" onClick={() => onViewDetails(property)}>
                          {property.name}
                        </button>
                        <button type="button" aria-label={`Remove ${property.name} from the comparison`} className="text-muted-foreground hover:text-foreground" onClick={() => { if (selected.length <= 2) setOpen(false); onRemove(property.id); }}>
                          <X className="h-4 w-4" aria-hidden="true" />
                        </button>
                      </div>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row.label} className="border-b border-border last:border-b-0">
                    <th scope="row" className="py-2 pr-4 text-left font-medium text-muted-foreground">{row.label}</th>
                    {row.values.map((value, index) => (
                      <td key={selected[index].id} className={`py-2 pr-4 ${row.numeric ? 'figure whitespace-nowrap' : ''}`}>{value}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
