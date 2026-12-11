'use client';

import React, { useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { Button } from './ui/button';
import { PAGE_SIZE, pageSlice } from '@/lib/previewList';

/**
 * A list with page navigation (mock defense 2026-10-21: "page navigation for management of recent
 * activities"). Same props shape as `ExpandableList`; the page clamps when a filter shrinks the list.
 */
export function PagedList<T>({
  items,
  renderItem,
  label,
  pageSize = PAGE_SIZE,
  className,
  getGroup,
  groupTitle = (group) => group,
}: {
  items: readonly T[];
  /** Renders one row; it must carry its own `key`. */
  renderItem: (item: T) => React.ReactNode;
  /** What the rows are, for assistive tech: "recent activities". */
  label: string;
  pageSize?: number;
  className?: string;
  /**
   * Sections (team QA 2026-10-27, QC-1: staff grouped by role). Items must already be sorted by group;
   * a heading opens each group on every page it appears on, so page 2 still says what it is showing.
   */
  getGroup?: (item: T) => string;
  groupTitle?: (group: string) => string;
}) {
  const [requestedPage, setRequestedPage] = useState(1);
  const { visible, page, pageCount } = pageSlice(items, requestedPage, pageSize);
  if (items.length === 0) return null;

  return (
    <>
      <div className={className}>
        {getGroup
          ? visible.map((item, index) => {
              const group = getGroup(item);
              const opensGroup = index === 0 || getGroup(visible[index - 1]) !== group;
              return (
                <React.Fragment key={`group-${group}-${index}`}>
                  {opensGroup ? (
                    <h3 className="pt-2 text-xs font-medium uppercase tracking-wide text-muted-foreground">
                      {groupTitle(group)}
                    </h3>
                  ) : null}
                  {renderItem(item)}
                </React.Fragment>
              );
            })
          : visible.map(renderItem)}
      </div>
      {pageCount > 1 ? (
        <nav aria-label={`${label} pages`} className="mt-4 flex items-center justify-between gap-3 border-t border-border pt-3">
          <Button type="button" variant="ghost" size="sm" disabled={page <= 1} onClick={() => setRequestedPage(page - 1)}>
            <ChevronLeft className="h-4 w-4" aria-hidden="true" />
            Previous
          </Button>
          <p className="text-sm text-muted-foreground" aria-live="polite">
            Page <span className="figure">{page}</span> of <span className="figure">{pageCount}</span>
            {' · '}
            <span className="figure">{items.length}</span> {label}
          </p>
          <Button type="button" variant="ghost" size="sm" disabled={page >= pageCount} onClick={() => setRequestedPage(page + 1)}>
            Next
            <ChevronRight className="h-4 w-4" aria-hidden="true" />
          </Button>
        </nav>
      ) : null}
    </>
  );
}
