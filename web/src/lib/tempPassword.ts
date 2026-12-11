/**
 * Temporary passwords for new staff accounts (Bench, 2026-10-01). Pure and client-safe; the
 * Firestore and Auth half is `tempPasswordServer.ts`.
 *
 * Every staff account is created with a server-generated temporary password (an approved
 * `staff_account` request, or the Owner's New Director form). It is shown to the Owner once and
 * emailed to the person's own inbox, so until they replace it, two people know it. The account
 * therefore carries `mustChangePassword: true` and `tempPasswordSetAt` (Auth's own
 * `passwordUpdatedAt` for that password, in ms) on `users/{uid}`, written only by the Admin SDK.
 *
 * - **Changed** is decided by Auth, not by the client: `passwordUpdatedAt` later than
 *   `tempPasswordSetAt`. Any route counts -- the sign-in screen, Profile, or "Forgot password?".
 * - **Required** holds the user on a "Set your own password" screen at sign-in.
 * - **Expired** (not changed within TEMP_PASSWORD_TTL_DAYS of being issued): the server replaces the
 *   password with an unknown random one, so the temporary password stops working, and the only way
 *   in is "Forgot password?", which mails the work address (forwarded to their own inbox).
 *
 * Accounts without the flag -- customers, demo accounts, every account created before this -- are
 * never asked.
 */
import { validatePasswordStrength } from './passwordPolicy';

export const TEMP_PASSWORD_TTL_DAYS = 7;
const DAY_MS = 24 * 60 * 60 * 1000;

export type TempPasswordState = 'none' | 'changed' | 'required' | 'expired';

export interface TempPasswordRecord {
  mustChangePassword?: unknown;
  /** Auth's `passwordUpdatedAt` (ms) for the temporary password. */
  tempPasswordSetAt?: unknown;
  /**
   * Set when the server replaced an expired temporary password with an unknown one. The replacement
   * moves `passwordUpdatedAt`, so `tempPasswordSetAt` is moved with it and this marks the account
   * as expired until the person sets a password of their own.
   */
  tempPasswordExpired?: unknown;
}

/** Reads this module's three fields off any `users/{uid}` document shape. */
function fieldsOf(record: object | null | undefined): TempPasswordRecord {
  return (record ?? {}) as TempPasswordRecord;
}

export function hasTemporaryPassword(record: object | null | undefined): boolean {
  return fieldsOf(record).mustChangePassword === true;
}

export function tempPasswordExpiresAt(setAt: number): number {
  return setAt + TEMP_PASSWORD_TTL_DAYS * DAY_MS;
}

/**
 * Where this account stands. `passwordUpdatedAt` is Auth's current value, or null when the server
 * could not read it. A record with the flag but no readable `tempPasswordSetAt` is treated as
 * required and never as expired: the expiry is only ever applied to a date we actually wrote.
 */
export function tempPasswordState(
  record: object | null | undefined,
  passwordUpdatedAt: number | null,
  now: number,
): TempPasswordState {
  if (!hasTemporaryPassword(record)) return 'none';
  const fields = fieldsOf(record);
  const setAt = typeof fields.tempPasswordSetAt === 'number' && Number.isFinite(fields.tempPasswordSetAt)
    ? fields.tempPasswordSetAt
    : null;
  if (setAt === null) return 'required';
  if (passwordUpdatedAt !== null && passwordUpdatedAt > setAt) return 'changed';
  if (fields.tempPasswordExpired === true) return 'expired';
  return now >= tempPasswordExpiresAt(setAt) ? 'expired' : 'required';
}

/** The line a staff list shows under an account that still has its temporary password. */
export function describeTempPassword(record: object | null | undefined, now: number): string | null {
  if (!hasTemporaryPassword(record)) return null;
  const fields = fieldsOf(record);
  const setAt = typeof fields.tempPasswordSetAt === 'number' ? fields.tempPasswordSetAt : null;
  if (fields.tempPasswordExpired === true || (setAt !== null && now >= tempPasswordExpiresAt(setAt))) {
    return "Temporary password expired before it was changed. They can use \"Forgot password?\" on the sign-in page.";
  }
  return "Hasn't set their own password yet.";
}

/**
 * Checks the "choose your own password" form before anything is sent. Asking for the temporary
 * password again lets the screen re-authenticate (a reload can leave the session too old for a
 * password change) and refuse "changing" it to itself.
 */
export function checkChosenPassword(input: { current: string; next: string; confirm: string }): string | null {
  if (!input.current) return 'Enter the temporary password you signed in with.';
  const strength = validatePasswordStrength(input.next);
  if (strength) return strength;
  if (input.next === input.current) return 'Choose a password that is different from the temporary one.';
  if (input.next !== input.confirm) return 'The new passwords do not match.';
  return null;
}

/** What the screen says when Firebase refuses the change. Unknown codes get a generic retry. */
export function describePasswordChangeError(code: unknown): string {
  switch (code) {
    case 'auth/wrong-password':
    case 'auth/invalid-credential':
    case 'auth/invalid-login-credentials':
      return 'That is not the temporary password for this account. Check the email with your sign-in details.';
    case 'auth/too-many-requests':
      return 'Too many attempts. Wait a few minutes, then try again.';
    case 'auth/weak-password':
      return 'Choose a stronger password.';
    case 'auth/network-request-failed':
      return 'Could not reach the server. Check your connection and try again.';
    case 'auth/user-token-expired':
    case 'auth/requires-recent-login':
      return 'Your session ended. Sign in again with the temporary password.';
    default:
      return 'Your password could not be changed. Try again.';
  }
}
