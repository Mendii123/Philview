import { ACCOUNT_TEXT_MAX_LENGTH } from './accountFieldLimits';

/**
 * QA #4 (Bench, 2026-10-01): a staff account's email is always `<something>@philview.org`.
 *
 * Both staff-creation forms -- the Owner's New Director and the Director's Create Staff Account
 * request -- let the creator type only the part before the `@`, with the domain shown as a fixed
 * suffix, and build the address here. `philview.org` is the project's own domain (the one 2FA mail
 * is sent from); `.com` was only ever a placeholder in those two forms.
 *
 * **Scope of the rule, deliberately narrow:**
 * - **Creation only, client side.** Sign-in, customer sign-up (web and Android) and every existing
 *   account are untouched. The staff accounts already on gmail.com are NOT migrated.
 * - **Demo accounts are untouched.** `demo+<role>@philview.local` are hardcoded in
 *   `firestore.rules` and `staffSecondFactor.ts`; nothing here can produce or alter one.
 * - **The server does not enforce it.** `/api/approve-pending` still accepts any well-formed email
 *   for a `staff_account`, so a request submitted before this change still approves. This is a
 *   convenience that stops typos and stray domains, not an access control.
 *
 * Pure and Firestore-free, so the node-environment Vitest suite pins it.
 */
export const STAFF_EMAIL_DOMAIN = 'philview.org';
export const STAFF_EMAIL_SUFFIX = `@${STAFF_EMAIL_DOMAIN}`;

/** RFC 5321's limit on the part before the `@`; a longer one is not a deliverable address. */
export const STAFF_EMAIL_LOCAL_PART_MAX_LENGTH = 64;

/**
 * The longest local part a form should let anyone type: the RFC limit, or less if the whole
 * address would otherwise pass QA #7's account-field cap.
 */
export const STAFF_EMAIL_LOCAL_PART_INPUT_MAX = Math.min(
  STAFF_EMAIL_LOCAL_PART_MAX_LENGTH,
  ACCOUNT_TEXT_MAX_LENGTH - STAFF_EMAIL_SUFFIX.length
);

/** Letters, digits and `. _ + -`, starting and ending with a letter or digit, no `..`. */
const LOCAL_PART_PATTERN = /^[a-z0-9](?:[a-z0-9._+-]*[a-z0-9])?$/;

export type StaffEmailResult = { ok: true; email: string } | { ok: false; error: string };

export function buildStaffEmail(localPart: string): StaffEmailResult {
  let local = localPart.trim().toLowerCase();
  // Pasting a whole staff address is harmless -- take the part the form asks for.
  if (local.endsWith(STAFF_EMAIL_SUFFIX)) local = local.slice(0, -STAFF_EMAIL_SUFFIX.length);

  if (!local) {
    return { ok: false, error: `Enter the part of the email before ${STAFF_EMAIL_SUFFIX}.` };
  }
  if (local.includes('@')) {
    return {
      ok: false,
      error: `Type only the part before the @ — ${STAFF_EMAIL_SUFFIX} is added for you.`,
    };
  }
  if (local.length > STAFF_EMAIL_LOCAL_PART_INPUT_MAX) {
    return {
      ok: false,
      error: `The part before ${STAFF_EMAIL_SUFFIX} can be at most ${STAFF_EMAIL_LOCAL_PART_INPUT_MAX} characters.`,
    };
  }
  if (!LOCAL_PART_PATTERN.test(local) || local.includes('..')) {
    return {
      ok: false,
      error:
        'Use only letters, numbers, dots, hyphens, underscores or plus signs, starting and ending with a letter or number.',
    };
  }
  const email = `${local}${STAFF_EMAIL_SUFFIX}`;
  // Unreachable while the domain is this short; kept so a longer domain cannot slip past QA #7.
  if (email.length > ACCOUNT_TEXT_MAX_LENGTH) {
    return { ok: false, error: `The email can be at most ${ACCOUNT_TEXT_MAX_LENGTH} characters.` };
  }
  return { ok: true, email };
}
