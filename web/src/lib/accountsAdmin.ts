import type { UserRole } from '@/types/user';

/**
 * Who may call each `/api/accounts` action (thesis scope 2026-10-18 audit).
 *
 * - `sync-archived` copies a record's own `archived` flag onto its Firebase Auth `disabled` flag,
 *   and only for the accounts the caller's dashboard archives: the accountant its customers, the
 *   director its broker/accountant/marketing staff, the owner its directors. Never one's own.
 * - `create-customer` and `update-customer-email` are the accountant's "New Customer" and
 *   "Customers: edit Email" (scope 7.4), and act on customer accounts only.
 * - `delete-customer` is scope 7.4's "restored or permanently deleted": the accountant only, a
 *   customer only, and only once ARCHIVED (the route checks the record), never an active account.
 */
export type AccountsAction = 'sync-archived' | 'create-customer' | 'update-customer-email' | 'delete-customer';

/** Whose archive status each role manages (the same one-level-down shape as canDeleteStaffAccount). */
const ARCHIVES: Partial<Record<UserRole, readonly UserRole[]>> = {
  owner: ['director'],
  director: ['broker', 'accountant', 'marketing'],
  accountant: ['client'],
};

export function isAccountsAction(value: unknown): value is AccountsAction {
  return value === 'sync-archived' || value === 'create-customer' || value === 'update-customer-email' || value === 'delete-customer';
}

export function canRunAccountsAction(
  action: AccountsAction,
  callerRole: UserRole | undefined,
  target?: { uid: string; role: UserRole | undefined; callerUid: string }
): boolean {
  if (!callerRole) return false;
  if (action === 'sync-archived') {
    return !!target && target.uid !== target.callerUid && !!target.role && (ARCHIVES[callerRole] ?? []).includes(target.role);
  }
  if (callerRole !== 'accountant') return false;
  if (action === 'create-customer') return true;
  return !!target && target.role === 'client';
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function normaliseCustomerEmail(value: unknown): string | null {
  const email = typeof value === 'string' ? value.trim().toLowerCase() : '';
  return email && email.length <= 254 && EMAIL_PATTERN.test(email) ? email : null;
}

/** A finite number from a form field, or 0. */
export function moneyField(value: unknown): number {
  const parsed = typeof value === 'number' ? value : typeof value === 'string' && value.trim() ? Number(value) : 0;
  return Number.isFinite(parsed) ? parsed : 0;
}
