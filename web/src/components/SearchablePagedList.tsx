'use client';

import React, { useState } from 'react';
import { Search } from 'lucide-react';
import { Input } from './ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from './ui/select';
import { EmptyState } from './EmptyState';
import { PagedList } from './PagedList';
import { ALL, filterList, type ListFilterSpec } from '@/lib/listFilter';

/**
 * A staff list with a search box, one dropdown per filter, a "Showing X of Y" line and pages
 * (team QA 2026-10-27, QC-1..QC-6). The count is said in words for the same reason `HistoryPanel`
 * says it: a filter that silently removes rows is how someone concludes a record was deleted.
 */
export function SearchablePagedList<T>({
  items,
  renderItem,
  label,
  getSearchText,
  searchPlaceholder = 'Search...',
  filters = [],
  getGroup,
  groupTitle,
  className = 'space-y-3',
}: {
  items: readonly T[];
  renderItem: (item: T) => React.ReactNode;
  /** What the rows are, lower case and plural: "appointments". */
  label: string;
  getSearchText: (item: T) => string;
  searchPlaceholder?: string;
  filters?: readonly ListFilterSpec<T>[];
  getGroup?: (item: T) => string;
  groupTitle?: (group: string) => string;
  className?: string;
}) {
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState<string[]>(() => filters.map(() => ALL));
  const filtered = filterList(items, query, getSearchText, filters, selected);

  return (
    <div className="space-y-3">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={searchPlaceholder}
            className="pl-9"
            aria-label={`Search ${label}`}
          />
        </div>
        {filters.map((filter, index) => (
          <Select
            key={filter.label}
            value={selected[index] ?? ALL}
            onValueChange={(value) =>
              setSelected((previous) => previous.map((entry, at) => (at === index ? value : entry)))
            }
          >
            <SelectTrigger className="w-full sm:w-44" aria-label={`Filter ${label} by ${filter.label}`}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL}>All {filter.label}</SelectItem>
              {filter.options.map((option) => (
                <SelectItem key={option} value={option}>
                  {option.charAt(0).toUpperCase() + option.slice(1)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        ))}
      </div>
      <p className="text-xs text-muted-foreground">
        Showing <span className="figure">{filtered.length}</span> of <span className="figure">{items.length}</span>
      </p>
      {filtered.length === 0 && items.length > 0 ? (
        <EmptyState icon={Search} title="Nothing matches that search." hint="Clear the search or pick another filter." />
      ) : (
        <PagedList
          items={filtered}
          renderItem={renderItem}
          label={label}
          className={className}
          getGroup={getGroup}
          groupTitle={groupTitle}
        />
      )}
    </div>
  );
}
