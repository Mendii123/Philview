'use client';

import { ClipboardList } from 'lucide-react';
import { Badge } from './ui/badge';
import { Card, CardContent } from './ui/card';
import { DomainStatus } from './DomainStatus';
import { EmptyState } from './EmptyState';
import { SearchablePagedList } from './SearchablePagedList';
import { pendingApprovalTypeLabel } from '@/lib/approvalNotice';
import { activityStatusLabel } from '@/lib/submissionStatus';
import type { PendingApproval } from '@/types/pendingApproval';

/**
 * What the accountant has recorded -- transactions, payment schedules, new listings -- newest first,
 * view only (Bench, 2026-10-21: no staff activity waits for the Owner; the Owner and the Director
 * still see what is happening). One component for both pages, so the two never read differently.
 *
 * Searchable and paged with a type filter (staff QA 2026-10-28): the list had passed 40 records in
 * one unbroken column on both pages.
 */
export function AccountantActivityLog({
  items,
  formatDate,
}: {
  items: PendingApproval[];
  formatDate: (value: string) => string;
}) {
  if (items.length === 0) {
    return (
      <Card>
        <CardContent className="py-4">
          <EmptyState
            icon={ClipboardList}
            title="Nothing recorded yet."
            hint="Transactions, payment schedules and new listings the accountant saves appear here."
          />
        </CardContent>
      </Card>
    );
  }
  const types = Array.from(new Set(items.map((item) => pendingApprovalTypeLabel(item.type))));
  return (
    <SearchablePagedList
      items={items}
      label="records"
      searchPlaceholder="Search by customer, property or amount..."
      getSearchText={(item) => [item.summary, item.submittedByName, pendingApprovalTypeLabel(item.type), item.clientName ?? ''].join(' ')}
      filters={[{ label: 'types', options: types, get: (item) => pendingApprovalTypeLabel(item.type) }]}
      renderItem={(item) => (
        <Card key={item.id}>
          <CardContent className="py-4">
            <div className="flex items-start justify-between gap-4">
              <div className="min-w-0 space-y-1">
                <div className="flex items-center gap-2">
                  <Badge variant="outline" className="text-xs capitalize">
                    {item.type.replace(/_/g, ' ')}
                  </Badge>
                  <span className="figure text-xs text-muted-foreground">{formatDate(item.submittedAt)}</span>
                </div>
                <p className="text-sm font-medium">{item.summary}</p>
                <p className="text-xs text-muted-foreground">By {item.submittedByName}</p>
                {item.status === 'rejected' && item.rejectionReason ? (
                  <p className="text-xs text-muted-foreground">Reason: {item.rejectionReason}</p>
                ) : null}
              </div>
              <DomainStatus domain="approval" status={item.status} label={activityStatusLabel(item.status)} className="shrink-0" />
            </div>
          </CardContent>
        </Card>
      )}
    />
  );
}
