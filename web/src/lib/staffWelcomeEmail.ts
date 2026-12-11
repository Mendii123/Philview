import { maskEmail } from './staffSecondFactor';
import { TEMP_PASSWORD_TTL_DAYS } from './tempPassword';
import { renderEmail } from './emailLayout';

/**
 * The email that carries a newly approved staff account's sign-in details (Bench, 2026-10-01).
 * Pure and client-safe: `/api/approve-pending` sends it, the Owner's dashboard reads its outcome.
 *
 * It goes to the person's OWN inbox, the one their work address will forward to. A brand-new
 * `@philview.org` address cannot receive anything until its owner clicks Cloudflare's confirmation
 * link, so mail sent there at approval time is lost.
 *
 * Best-effort: the approving Owner is still shown the password once, and is told whether this went
 * out, so a failed send never leaves an account nobody can sign in to.
 */

export const STAFF_SIGN_IN_URL = 'https://philview.org/login';

/** The outcome as the approval response reports it. `to` is masked: the inbox is never sent back. */
export type CredentialsMail = { state: 'sent' | 'failed'; to: string };

/** The personal inbox when the request names one; otherwise the account's own address. */
export function staffWelcomeRecipient(staffEmail: string, personalInbox: string | null): string {
  return personalInbox || staffEmail;
}

const ROLE_TITLES: Record<string, string> = {
  owner: 'Owner',
  director: 'Director',
  broker: 'Broker',
  accountant: 'Accountant',
  marketing: 'Marketing Coordinator',
};

export function buildStaffWelcomeEmail(input: {
  name: string;
  role: string;
  email: string;
  temporaryPassword: string;
  /** True when forwarding from the work address to this inbox was set up (confirmed or not yet). */
  forwarded: boolean;
}): { subject: string; text: string; html: string } {
  const title = ROLE_TITLES[input.role] ?? input.role;
  const { html, text } = renderEmail({
    preheader: `Your Philview ${title} account is ready. Your sign-in details are inside.`,
    heading: 'Your Philview account is ready',
    greeting: `Hi ${input.name},`,
    paragraphs: [
      `A ${title} account has been created for you on Philview, the Philstar Marketing & Development Inc. platform. Use the details below to sign in.`,
    ],
    details: [
      { label: 'Work email', value: input.email },
      { label: 'Temporary password', value: input.temporaryPassword },
    ],
    button: { label: 'Sign in to Philview', href: STAFF_SIGN_IN_URL },
    notes: [
      `You will choose your own password the first time you sign in. The temporary password stops working after ${TEMP_PASSWORD_TTL_DAYS} days; after that, use "Forgot password?" on the sign-in page.`,
      ...(input.forwarded
        ? [`Mail sent to ${input.email} is forwarded to this inbox. If Cloudflare emailed you a confirmation link, click it first.`]
        : []),
      'Keep this password to yourself. Philview staff will never ask you for it. If you were not expecting this email, tell your director.',
    ],
  });
  return { subject: 'Your Philview account is ready', text, html };
}

export function credentialsMailResult(to: string, failed: boolean): CredentialsMail {
  return { state: failed ? 'failed' : 'sent', to: maskEmail(to) };
}

/** The outcome in an approval response, or null when no email was attempted. */
export function readCredentialsMail(value: unknown): CredentialsMail | null {
  if (typeof value !== 'object' || value === null) return null;
  const { state, to } = value as { state?: unknown; to?: unknown };
  if (state !== 'sent' && state !== 'failed') return null;
  if (typeof to !== 'string' || !to) return null;
  return { state, to };
}

/** What the Owner's one-time dialog says about delivery. It must never claim a mail that did not go. */
export function describeCredentialsDelivery(mail: CredentialsMail | null): string {
  const once = 'The password cannot be shown again after you close this.';
  if (mail?.state === 'sent') {
    return `These sign-in details were also emailed to ${mail.to}. Save them anyway. ${once}`;
  }
  if (mail?.state === 'failed') {
    return `The email to ${mail.to} could not be sent, so give these sign-in details to the new staff member yourself. ${once}`;
  }
  return `Give these sign-in details to the new staff member yourself. The password is not emailed to them. ${once}`;
}
