import type { AppNotification } from '@/lib/notifications';
import type { User } from '@/types/user';

/**
 * Deep-link destination for a clicked notification, per role. Returns a page id from the role's
 * route map (appRoutes.ts), or null when that role has no sensible destination -- in which case the
 * click just marks the notification read (Gap Register B25). Moved out of Navigation.tsx so it can
 * be unit-tested; the record itself is opened by notificationFocus.ts.
 */
export function getNotificationTargetPage(
  type: AppNotification['type'],
  role: User['role'],
  relatedId?: string,
): string | null {
  switch (type) {
    case 'inquiry':
      if (role === 'client' || role === 'broker' || role === 'accountant' || role === 'marketing') {
        return 'inquiries';
      }
      return role === 'director' ? 'management' : null;
    case 'appointment':
      if (role === 'broker') return 'appointment-requests';
      return role === 'owner' ? null : 'appointments';
    case 'financial':
    case 'payment_reminder':
      // Staff halves since the mock defense (M1): quotation answers and due installments.
      if (role === 'accountant') return 'clients';
      if (role === 'director') return 'management';
      return role === 'client' ? 'balance' : null;
    case 'interior_request':
      // 2026-10-03: a customer's "Interior Design Approved" used to open nothing on web.
      if (role === 'client') return 'interiors';
      return role === 'director' ? 'interior-approvals' : null;
    case 'document_request':
      if (role === 'client') return 'documents';
      return role === 'accountant' ? 'documents' : null;
    case 'system':
    case 'account':
      // Accountant activity notices reach owner/director with type "system"; a new listing also
      // reaches the broker, and a new customer the accountant (M1).
      if (role === 'owner' || role === 'director') return 'approvals';
      if (role === 'broker' && type === 'system') return 'properties';
      if (role === 'accountant' && type === 'account') return 'clients';
      return null;
    default:
      return null;
  }
}
