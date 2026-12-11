import type { AppNotification } from '@/lib/notifications';

/**
 * What each notification type is called in the bell's legend (mock defense 2026-10-21, M2: one icon
 * per type, and a key that says what they mean). The icons themselves live in the component; this
 * order is the legend's. Mirrored in Android's `util/NotificationKind.kt`; the tests are the link.
 */
export const NOTIFICATION_KINDS: ReadonlyArray<{ type: AppNotification['type']; label: string }> = [
  { type: 'appointment', label: 'Appointments' },
  { type: 'inquiry', label: 'Inquiries' },
  { type: 'financial', label: 'Payments and quotations' },
  { type: 'payment_reminder', label: 'Payment reminders' },
  { type: 'document_request', label: 'Document requests' },
  { type: 'interior_request', label: 'Interior designs' },
  { type: 'account', label: 'Accounts' },
  { type: 'marketing_event', label: 'Marketing calendar' },
  { type: 'system', label: 'Staff activity and other notices' },
];

/** `interior` / `payment` are older spellings of `interior_request` / `financial`; anything unknown reads as a general notice. */
export function notificationKind(type: string): AppNotification['type'] {
  if (type === 'interior') return 'interior_request';
  // Older Android-only spelling for money notices.
  if (type === 'payment') return 'financial';
  return NOTIFICATION_KINDS.some((kind) => kind.type === type) ? (type as AppNotification['type']) : 'system';
}

// Words in a title that mean something went wrong or needs attention soon.
const IMPORTANT_TITLE = /\b(rejected|declined|cancelled|canceled|failed|overdue|unconfirmed|due tomorrow|not saved)\b/i;

/**
 * M2: "anything important (a failed save, a rejection, an overdue payment, a blocked account) gets
 * an exclamation mark". Read from the title, which every producer on both platforms sets, so an
 * older notice is marked the same way as a new one.
 */
export function isImportantNotification(notification: { type: string; title: string }): boolean {
  return notification.type === 'payment_reminder' || IMPORTANT_TITLE.test(notification.title);
}
