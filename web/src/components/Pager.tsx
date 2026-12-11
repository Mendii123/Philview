'use client';

import React from 'react';
import { Button } from './ui/button';

/**
 * Previous / Page n of m / Next under a long list (team QA batch 6, QF-7; first built for the
 * furniture table). Takes a `pageOf()` result; renders nothing for a single page.
 */
export function Pager({ view, onPage }: { view: { page: number; pageCount: number }; onPage: (page: number) => void }) {
  if (view.pageCount <= 1) return null;
  return (
    <div className="mt-4 flex items-center justify-between gap-2">
      <Button size="sm" variant="outline" disabled={view.page <= 1} onClick={() => onPage(view.page - 1)}>
        Previous
      </Button>
      <p className="text-sm text-muted-foreground">
        Page <span className="figure">{view.page}</span> of <span className="figure">{view.pageCount}</span>
      </p>
      <Button size="sm" variant="outline" disabled={view.page >= view.pageCount} onClick={() => onPage(view.page + 1)}>
        Next
      </Button>
    </div>
  );
}
