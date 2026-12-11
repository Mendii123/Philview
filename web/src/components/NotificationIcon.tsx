'use client';

import type { ComponentType } from 'react';
import { AlertCircle, Bell, CalendarDays, FileText, Info, Megaphone, MessageSquare, Sofa, UserRound, Wallet } from 'lucide-react';
import type { AppNotification } from '@/lib/notifications';
import { NOTIFICATION_KINDS, notificationKind } from '@/lib/notificationKind';

const ICONS: Record<AppNotification['type'], ComponentType<{ className?: string }>> = {
  appointment: CalendarDays,
  inquiry: MessageSquare,
  financial: Wallet,
  payment_reminder: Bell,
  document_request: FileText,
  interior_request: Sofa,
  interior: Sofa,
  account: UserRound,
  marketing_event: Megaphone,
  system: Info,
};

/** One icon per notification type (mock defense M2), with an exclamation mark when it is important. */
export function NotificationIcon({ type, important }: { type: string; important?: boolean }) {
  const Icon = ICONS[notificationKind(type)];
  return (
    <span className="relative mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center text-muted-foreground">
      <Icon className="h-4 w-4" aria-hidden="true" />
      {important ? (
        <AlertCircle className="absolute -right-1.5 -top-1.5 h-3.5 w-3.5 rounded-pill bg-popover text-destructive" aria-hidden="true" />
      ) : null}
    </span>
  );
}

/** The key under the list: what each icon means, and the exclamation mark. */
export function NotificationLegend() {
  return (
    <ul className="grid grid-cols-1 gap-x-4 gap-y-1.5 px-4 py-3 text-xs text-muted-foreground sm:grid-cols-2">
      {NOTIFICATION_KINDS.map((kind) => (
        <li key={kind.type} className="flex items-center gap-2">
          <NotificationIcon type={kind.type} />
          {kind.label}
        </li>
      ))}
      <li className="flex items-center gap-2">
        <AlertCircle className="h-4 w-4 shrink-0 text-destructive" aria-hidden="true" />
        Needs attention
      </li>
    </ul>
  );
}
