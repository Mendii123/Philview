import type { PendingApprovalType } from '@/types/pendingApproval';

/**
 * Who decides a `pendingApprovals/` document, and which ones each role's pages show.
 *
 * **No staff activity waits for the Owner any more (Bench, 2026-10-21).** The accountant's
 * transactions, payment schedules and new listings are still written as a `pendingApprovals/`
 * document -- it is the activity record the Owner and the Director read -- but the accountant's own
 * save carries it out at once through `/api/approve-pending`. Only a `staff_account` request (an
 * older Director request, from before the Director created staff directly) is still the Owner's.
 */

/** What the accountant records; the Owner's and the Director's activity pages list these. */
export const ACCOUNTANT_ACTIVITY_TYPES: readonly PendingApprovalType[] = [
  'financial_transaction',
  'payment_schedule',
  'property_listing',
  'schedule_cancellation',
  'property_transfer',
  'reservation_cancellation',
  'transaction_void',
];

/**
 * The pending types this role still has to act on (the nav badge), or null for "all of them".
 * Only the Owner, and only for an older staff account request.
 */
export function approvalTypesFor(role: string | undefined): readonly PendingApprovalType[] | null {
  if (role === 'owner') return ['staff_account'];
  return [];
}

/**
 * May this caller decide this request? The accountant carries out (approves) its OWN activity
 * record -- that is how a save takes effect -- and never rejects, never acts on anyone else's, and
 * never on a staff account. The Owner decides older staff account requests only.
 */
export function canDecidePendingApproval(
  caller: { uid: string; role: string },
  pending: { type: unknown; submittedBy: unknown },
  action: 'approve' | 'reject'
): boolean {
  if (caller.role === 'accountant') {
    return (
      action === 'approve' &&
      pending.submittedBy === caller.uid &&
      (ACCOUNTANT_ACTIVITY_TYPES as readonly unknown[]).includes(pending.type)
    );
  }
  if (caller.role === 'owner') return pending.type === 'staff_account';
  return false;
}
