/**
 * Philview's own reset page (`/reset-password`) for a link Firebase generated (team QA 2026-10-19).
 * Only the one-time `oobCode` is carried over: the page confirms it against Firebase itself. `account`
 * is a display label ("Owner"), so a person who receives resets for several accounts at one personal
 * inbox can tell them apart. Both ride in the URL FRAGMENT, which browsers never send to a server, so
 * the one-time code stays out of request logs, analytics page views and Referer headers. Falls back to
 * Firebase's own link if it carries no code.
 */
export const RESET_PAGE_URL = 'https://philview.org/reset-password';

export function philviewResetLink(firebaseLink: string, accountLabel?: string): string {
  let code: string | null = null;
  try {
    code = new URL(firebaseLink).searchParams.get('oobCode');
  } catch {
    return firebaseLink;
  }
  if (!code) return firebaseLink;
  const fragment = new URLSearchParams({ oobCode: code });
  if (accountLabel) fragment.set('account', accountLabel);
  return `${RESET_PAGE_URL}#${fragment.toString()}`;
}

const ROLE_LABELS: Record<string, string> = {
  owner: 'Owner',
  director: 'Director',
  broker: 'Broker',
  accountant: 'Accountant',
  marketing: 'Marketing Coordinator',
  client: 'Customer',
};

/** "Owner", "Customer", ... for a `users/{uid}.role`; empty for anything else. */
export function accountLabelForRole(role: unknown): string {
  return typeof role === 'string' ? ROLE_LABELS[role] ?? '' : '';
}

/**
 * Philview's own "verify your email" page (team QA 2026-10-25: the link opened Firebase's bare
 * "Verify Email Address" page on philview-f38b8.firebaseapp.com). Same shape as the reset link: only
 * the one-time `oobCode`, in the FRAGMENT. Falls back to Firebase's own link if it carries no code.
 */
export const VERIFY_PAGE_URL = 'https://philview.org/verify-email';

export function philviewVerifyLink(firebaseLink: string): string {
  let code: string | null = null;
  try {
    code = new URL(firebaseLink).searchParams.get('oobCode');
  } catch {
    return firebaseLink;
  }
  return code ? `${VERIFY_PAGE_URL}#${new URLSearchParams({ oobCode: code }).toString()}` : firebaseLink;
}
