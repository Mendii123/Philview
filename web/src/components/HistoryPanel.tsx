'use client';
import * as React from 'react';
import type { LucideIcon } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from './ui/card';
import { Button } from './ui/button';
import { Input } from './ui/input';
import { Badge } from './ui/badge';
import { Search, X, ChevronDown, ChevronUp } from 'lucide-react';
import { EmptyState } from './EmptyState';
import { RecordDates } from './RecordDates';
import { PagedList } from './PagedList';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from './ui/select';
import { HISTORY_PERIODS, inPeriod, type HistoryPeriod } from '@/lib/recordLifecycle';
import { newestFirst, recordTime } from '@/lib/newestFirst';

/**
 * A staff-side history list: closed records, searchable, filterable by status, removable.
 *
 * ## Why one component rather than five
 *
 * Accountant inquiries, accountant appointments, accountant document requests, broker inquiries and
 * broker appointments all needed the same three controls over the same shape of data. Five
 * hand-rolled copies is how this codebase ended up with four property-status palettes (Q54) and two
 * empty-state components — the cost is never the first copy, it is the fourth one that quietly
 * disagrees. Everything domain-specific is a prop: the caller owns the row markup, the search text
 * and what "remove" means.
 *
 * ## Remove is a HIDE, and that is deliberate
 *
 * `onRemove` is wired by every caller to a `dismissedByStaff` flag, never a `deleteDoc`. These
 * records are conversations the customer also holds a copy of; clearing a staff member's own list
 * must not erase the customer's view of the reply they were given. See the shared note on
 * `dismissInquiryForStaff` and friends.
 *
 * Because of that, the button says **Remove** and not Delete, and the panel does not ask for
 * confirmation — an action that hides a row from one list and is reversible in the data does not
 * earn a modal. If `onRemove` is ever pointed at a real delete, add one.
 *
 * ## Collapsed by default
 *
 * History is reference material, not the working queue. It opens closed with its count on the
 * header so the live list above it stays the thing in front of the reader, and the count is the
 * only part that has to be true at a glance.
 */
export function HistoryPanel<T>({
  title = 'History',
  description,
  items,
  getKey,
  getStatus,
  getSearchText,
  renderItem,
  onRemove,
  emptyIcon,
  emptyTitle = 'Nothing in history yet.',
  emptyHint,
  defaultOpen = false,
}: {
  title?: string;
  description?: string;
  items: T[];
  getKey: (item: T) => string;
  /** Used for the status filter chips. Return '' to leave an item out of the chip vocabulary. */
  getStatus: (item: T) => string;
  /** Everything the search box should match against, joined however the caller likes. */
  getSearchText: (item: T) => string;
  renderItem: (item: T) => React.ReactNode;
  /** Hides the record from this staff list. Never a delete — see the header. */
  onRemove?: (item: T) => void;
  emptyIcon: LucideIcon;
  emptyTitle?: string;
  emptyHint?: string;
  defaultOpen?: boolean;
}) {
  const [open, setOpen] = React.useState(defaultOpen);
  const [query, setQuery] = React.useState('');
  const [status, setStatus] = React.useState<string>('all');

  // Derived, not stored: a stored copy would go stale the moment a record is removed or its
  // status changes, and this list is fed by a live listener in every caller.
  const statuses = React.useMemo(() => {
    const seen = new Set<string>();
    items.forEach((item) => {
      const s = getStatus(item);
      if (s) seen.add(s);
    });
    return Array.from(seen).sort();
  }, [items, getStatus]);

  // Mock defense 2026-10-21 (M11): a period filter and newest/oldest order on every history list.
  const [period, setPeriod] = React.useState<HistoryPeriod>('all');
  const [oldestFirst, setOldestFirst] = React.useState(false);

  const filtered = React.useMemo(() => {
    const q = query.trim().toLowerCase();
    const now = new Date();
    const kept = items.filter((item) => {
      if (status !== 'all' && getStatus(item) !== status) return false;
      if (!inPeriod(recordTime(item as object), period, now)) return false;
      if (!q) return true;
      return getSearchText(item).toLowerCase().includes(q);
    });
    const ordered = newestFirst(kept as object[]) as T[];
    return oldestFirst ? ordered.reverse() : ordered;
  }, [items, query, status, period, oldestFirst, getStatus, getSearchText]);

  return (
    <Card className="mt-8">
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <CardTitle className="flex items-center gap-2">
              {title}
              <Badge variant="secondary">{items.length}</Badge>
            </CardTitle>
            {description ? (
              <p className="mt-1 text-sm text-muted-foreground">{description}</p>
            ) : null}
          </div>
          <Button
            variant="outline"
            size="sm"
            onClick={() => setOpen((v) => !v)}
            aria-expanded={open}
          >
            {open ? (
              <>
                <ChevronUp className="mr-1 h-4 w-4" /> Hide
              </>
            ) : (
              <>
                <ChevronDown className="mr-1 h-4 w-4" /> Show
              </>
            )}
          </Button>
        </div>
      </CardHeader>

      {open ? (
        <CardContent className="space-y-4">
          {items.length === 0 ? (
            <EmptyState icon={emptyIcon} title={emptyTitle} hint={emptyHint} />
          ) : (
            <>
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
                <div className="relative flex-1">
                  <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                  <Input
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder="Search history..."
                    className="pl-9"
                    aria-label={`Search ${title.toLowerCase()}`}
                  />
                </div>
                <Select value={period} onValueChange={(value) => setPeriod(value as HistoryPeriod)}>
                  <SelectTrigger className="w-full sm:w-40" aria-label={`${title}: period`}>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {HISTORY_PERIODS.map((p) => (
                      <SelectItem key={p.value} value={p.value}>{p.label}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <Select value={oldestFirst ? 'oldest' : 'newest'} onValueChange={(value) => setOldestFirst(value === 'oldest')}>
                  <SelectTrigger className="w-full sm:w-36" aria-label={`${title}: order`}>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="newest">Newest first</SelectItem>
                    <SelectItem value="oldest">Oldest first</SelectItem>
                  </SelectContent>
                </Select>
                {statuses.length > 1 ? (
                  <div className="flex flex-wrap gap-2">
                    <Button
                      size="sm"
                      variant={status === 'all' ? 'default' : 'outline'}
                      onClick={() => setStatus('all')}
                    >
                      All
                    </Button>
                    {statuses.map((s) => (
                      <Button
                        key={s}
                        size="sm"
                        variant={status === s ? 'default' : 'outline'}
                        onClick={() => setStatus(s)}
                      >
                        {s}
                      </Button>
                    ))}
                  </div>
                ) : null}
              </div>

              {/* The count is stated in words rather than left to the reader to infer from a
                  shortened list -- a filter that silently removes rows is how someone concludes
                  a record was deleted. */}
              <p className="text-xs text-muted-foreground">
                Showing {filtered.length} of {items.length}
              </p>

              {filtered.length === 0 ? (
                <EmptyState
                  icon={Search}
                  title="Nothing matches that search."
                  hint="Clear the search or pick another status."
                />
              ) : (
                // Team QA 2026-10-22: the resolved list had no page navigation.
                <PagedList
                  items={filtered}
                  label={title.toLowerCase()}
                  className="space-y-3"
                  renderItem={(item) => (
                    <div
                      key={getKey(item)}
                      className="flex flex-col gap-3 rounded-surface border border-border p-4 sm:flex-row sm:items-start sm:justify-between"
                    >
                      <div className="min-w-0 flex-1">
                        {renderItem(item)}
                        <RecordDates record={item as object} className="mt-2 text-xs text-muted-foreground" />
                      </div>
                      {onRemove ? (
                        <Button
                          size="sm"
                          variant="outline"
                          className="shrink-0"
                          onClick={() => onRemove(item)}
                          aria-label="Remove from history"
                          title="Remove from history (the customer keeps their copy)"
                        >
                          <X className="mr-1 h-4 w-4" />
                          Remove
                        </Button>
                      ) : null}
                    </div>
                  )}
                />
              )}
            </>
          )}
        </CardContent>
      ) : null}
    </Card>
  );
}
