import { ACCOUNT_TEXT_MAX_LENGTH } from './accountFieldLimits';
import { STAFF_EMAIL_SUFFIX } from './staffEmail';

/**
 * Staff work addresses that actually receive mail (Bench, 2026-10-01).
 *
 * Every new staff account is `<name>@philview.org` (QA #4), and philview.org had no mailbox, so
 * "Forgot password?", the approval temp-password email and staff 2FA codes reached nobody. Each new
 * address is now made real by **Cloudflare Email Routing** (philview.org's DNS is on Cloudflare):
 * mail to `maria@philview.org` is forwarded to the personal inbox the creator enters. Cloudflare
 * sends that inbox a one-time confirmation link; forwarding starts once it is clicked.
 *
 * The routing itself lives in `src/lib/cloudflareEmailRouting.ts` (server only, token in Secret
 * Manager) and `src/lib/staffMailServer.ts`; this module is the pure half the forms and the route
 * share, so the node-environment suite pins it.
 */

/** Admin-SDK-only collection, one doc per staff uid. No rules block, so clients are denied. */
export const STAFF_MAIL_FORWARD_COLLECTION = 'staffMailForwards';

/** Roles whose accounts get a forwarded @philview.org address. Never `client`, never `owner`. */
export const MAIL_FORWARD_ROLES = ['director', 'broker', 'accountant', 'marketing'] as const;
export type MailForwardRole = (typeof MAIL_FORWARD_ROLES)[number];

export type MailForwardState =
  /** Cloudflare has a confirmed destination and an enabled rule: mail arrives. */
  | 'active'
  /** The rule exists but the person has not clicked Cloudflare's confirmation link yet. */
  | 'awaiting-confirmation'
  /** Forwarding was switched off because the account is archived. */
  | 'paused'
  /** A @philview.org account with no forwarding recorded (created before this, or setup failed). */
  | 'not-set-up'
  /** The server has no Cloudflare credentials, so nothing can be set up yet. */
  | 'not-configured';

export type ForwardToResult = { ok: true; email: string } | { ok: false; error: string };

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** The personal inbox a staff address forwards to. */
export function validateForwardTo(raw: string): ForwardToResult {
  const email = raw.trim().toLowerCase();
  if (!email) return { ok: false, error: 'Enter their personal email, where work mail will be forwarded.' };
  if (email.length > ACCOUNT_TEXT_MAX_LENGTH || !EMAIL_PATTERN.test(email)) {
    return { ok: false, error: 'Enter a valid personal email address.' };
  }
  // Forwarding a philview.org address to another one loops, and .local (demo) addresses get no mail.
  if (email.endsWith(STAFF_EMAIL_SUFFIX) || email.endsWith('.local')) {
    return { ok: false, error: `Use their own email (for example Gmail), not a ${STAFF_EMAIL_SUFFIX} address.` };
  }
  return { ok: true, email };
}

/** Only addresses on our own domain can be routed; old gmail-based staff accounts are left alone. */
export function isForwardableStaffAddress(address: string | null | undefined): boolean {
  if (!address) return false;
  const lower = address.trim().toLowerCase();
  return lower.endsWith(STAFF_EMAIL_SUFFIX) && lower.length > STAFF_EMAIL_SUFFIX.length;
}

/**
 * Who may set up or change a staff member's forwarding: the Owner for any staff account (Owners
 * create directors and approve every other staff account), a Director for the broker, accountant
 * and marketing accounts it manages. Mirrors the one-level-down shape of `canDeleteStaffAccount`.
 */
export function canManageStaffMail(callerRole: string | null | undefined, targetRole: string | null | undefined): boolean {
  if (!targetRole || !(MAIL_FORWARD_ROLES as readonly string[]).includes(targetRole)) return false;
  if (callerRole === 'owner') return true;
  if (callerRole === 'director') return targetRole !== 'director';
  return false;
}

export interface MailForwardFacts {
  configured: boolean;
  hasRecord: boolean;
  enabled: boolean;
  destinationVerified: boolean;
}

export function mailForwardState(facts: MailForwardFacts): MailForwardState {
  if (!facts.configured) return 'not-configured';
  if (!facts.hasRecord) return 'not-set-up';
  if (!facts.enabled) return 'paused';
  return facts.destinationVerified ? 'active' : 'awaiting-confirmation';
}

/** One short line for the account lists. `forwardTo` is already masked by the server. */
export function describeMailForward(state: MailForwardState, forwardTo?: string | null): string {
  switch (state) {
    case 'active':
      return forwardTo ? `Mail forwards to ${forwardTo}` : 'Mail forwarding is on';
    case 'awaiting-confirmation':
      return forwardTo
        ? `Waiting for ${forwardTo} to confirm the Cloudflare email`
        : 'Waiting for them to confirm the Cloudflare email';
    case 'paused':
      return 'Mail forwarding paused (account archived)';
    case 'not-set-up':
      return 'Work email has no forwarding yet';
    case 'not-configured':
      return 'Mail forwarding is not connected yet';
  }
}

/** The Cloudflare rule's display name; also how a rule is recognised as ours. */
export function mailForwardRuleName(address: string): string {
  return `Philview staff: ${address}`;
}
