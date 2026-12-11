import { Badge } from './ui/badge';
import { DomainStatus } from './DomainStatus';
import { PropertyStatus } from './PropertyStatus';
import type { RecentActivityItem } from '@/lib/recentActivity';

/**
 * The tag on an Owner/Director "Recent Activity" row. A STATUS is drawn as the status mark, the
 * same one every other page uses -- the feed used to print it as a filled Badge, so a "New" inquiry
 * was a red chip here and an amber swatch everywhere else (final review of the UI overhaul, #11).
 * A plain label (a role, "Schedule", "Transaction") stays a Badge.
 */
export function ActivityBadge({ item }: { item: RecentActivityItem }) {
  const { status } = item;
  if (!status) return <Badge variant={item.badgeVariant}>{item.badgeText}</Badge>;
  if (status.domain === 'property') return <PropertyStatus status={status.value} />;
  return <DomainStatus domain={status.domain} status={status.value} label={status.label} />;
}
