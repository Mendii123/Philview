'use client';

import React, { useId, useState } from 'react';
import { ChevronDown, ChevronUp } from 'lucide-react';
import { Button } from './ui/button';
import { DASHBOARD_PREVIEW_ROWS, previewSlice } from '@/lib/previewList';

interface ExpandableListProps<T> {
  items: readonly T[];
  /** Renders one row; it must carry its own `key`. */
  renderItem: (item: T) => React.ReactNode;
  /** What the rows are, for assistive tech: "Show all directors (12)". */
  label: string;
  /** Rows shown while collapsed. Defaults to `DASHBOARD_PREVIEW_ROWS` (4). */
  limit?: number;
  /**
   * Show every row and offer no toggle. A typed search passes this: a search returns its whole
   * match list, as it did before the cap existed.
   */
  showAll?: boolean;
  /** Classes for the element that wraps the rows (spacing, usually). */
  className?: string;
}

/**
 * QA #5: a dashboard list that shows four rows and expands IN PLACE.
 *
 * One state per list, held here, so a page with several lists needs no state of its own. The toggle
 * is a real button with `aria-expanded` and `aria-controls` pointing at the rows it reveals; its
 * accessible name includes what the list is ("Show all directors (12)") because a page can carry
 * several of them, while the visible text stays short. It sits under a hairline rule, the design
 * system's divider, rather than floating.
 */
export function ExpandableList<T>({
  items,
  renderItem,
  label,
  limit = DASHBOARD_PREVIEW_ROWS,
  showAll = false,
  className,
}: ExpandableListProps<T>) {
  const [expanded, setExpanded] = useState(false);
  const listId = useId();
  const { visible, total, collapsible } = previewSlice(items, expanded, showAll ? Number.POSITIVE_INFINITY : limit);

  // Nothing at all for an empty list, so a caller's empty state is not preceded by a blank,
  // spaced wrapper.
  if (total === 0) return null;

  return (
    <>
      <div id={listId} className={className}>
        {visible.map(renderItem)}
      </div>
      {collapsible ? (
        <div className="mt-4 border-t border-border pt-3">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            aria-expanded={expanded}
            aria-controls={listId}
            aria-label={expanded ? `Show fewer ${label}` : `Show all ${label} (${total})`}
            onClick={() => setExpanded((value) => !value)}
          >
            {expanded ? (
              <>
                <ChevronUp className="h-4 w-4" aria-hidden="true" />
                {/* One span: the button is a flex row with a gap, so loose text runs would be spaced apart. */}
                <span>
                  Show fewer<span className="sr-only"> {label}</span>
                </span>
              </>
            ) : (
              <>
                <ChevronDown className="h-4 w-4" aria-hidden="true" />
                <span>
                  Show all<span className="sr-only"> {label}</span> (<span className="figure">{total}</span>)
                </span>
              </>
            )}
          </Button>
        </div>
      ) : null}
    </>
  );
}
