/**
 * Staff two-factor sign-in: an emailed six-digit code after the password (Bench's choice, 2026-09-30).
 * Customers are never asked. Pure and client-safe; the crypto and email half is
 * `staffSecondFactorServer.ts`.
 *
 * HOW IT IS ENFORCED — the load-bearing idea. A completed code writes the sign-in's own `auth_time`
 * into the custom claim `sf_auth_time`. Every new sign-in gets a new `auth_time`, so the match holds
 * for exactly one session and the code is asked for again at the next sign-in. Firestore rules,
 * Storage rules and the staff API routes all check it — but ONLY for an account whose token carries
 * `sf_required: true`, which `/api/sync-claims` sets only while [STAFF_SECOND_FACTOR_ENFORCED] is on.
 * With the switch off no account carries the requirement, so every check passes and nothing changes.
 *
 * THE SWITCH IS ON since 2026-10-01 (Bench): philview.org is verified in Resend, so codes send from
 * security@philview.org, and staff addresses are @philview.org, forwarded to each person's own inbox
 * (Cloudflare Email Routing). An account whose inbox cannot receive mail cannot sign in while this is
 * on. Turning it back OFF is safe — each account's requirement is cleared at its next sign-in, when
 * `buildRoleClaims` drops `sf_required`.
 *
 * Demo accounts (`demo+<role>@philview.local`) are exempt: `.local` cannot receive mail, and the E2E
 * suite signs in with them.
 */

export const STAFF_SECOND_FACTOR_ENFORCED = true;

export const STAFF_ROLES = ['owner', 'director', 'broker', 'accountant', 'marketing'] as const;

/** How long an emailed code stays valid, and how many wrong tries it survives. */
export const SECOND_FACTOR_CODE_TTL_MS = 10 * 60_000;
export const SECOND_FACTOR_MAX_ATTEMPTS = 5;

export function isDemoAccountEmail(email: unknown): boolean {
  return typeof email === 'string' && /^demo\+[a-z]+@philview\.local$/i.test(email.trim());
}

/** Whether this account WOULD be asked for a code (independent of the switch). */
export function requiresStaffSecondFactor(input: { role: unknown; email: unknown }): boolean {
  return (
    typeof input.role === 'string' &&
    (STAFF_ROLES as readonly string[]).includes(input.role) &&
    !isDemoAccountEmail(input.email)
  );
}

/** True unless the token requires a code and this sign-in has not completed one. */
export function secondFactorSatisfied(claims: Record<string, unknown>): boolean {
  if (claims.sf_required !== true) return true;
  return (
    typeof claims.auth_time === 'number' &&
    typeof claims.sf_auth_time === 'number' &&
    claims.sf_auth_time === claims.auth_time
  );
}

/** How recent a re-authentication must be for a completed code to carry over to it. */
export const SECOND_FACTOR_CARRY_WINDOW_SECONDS = 10 * 60;
/** How far the re-authentication may sit from the password change it was made for. */
export const SECOND_FACTOR_CARRY_SKEW_SECONDS = 2 * 60;

/**
 * QA 2026-10-19 ("after changing the password it goes back to the code"): choosing a new password
 * re-authenticates, which gives the session a NEW `auth_time`, so the code just completed no longer
 * matches. A code carries over only ACROSS THAT ONE PASSWORD CHANGE: `before` (a token from earlier in
 * this session) had completed it and was signed in before the change, `after` is the same account's
 * token from a re-authentication made around the change, and both are recent. `passwordChangedAtMs`
 * is passed only by the call that saw the temporary password replaced (once per change), so a stolen
 * code-completed token plus the password cannot mint a code-free session on an ordinary account.
 */
export function canCarrySecondFactor(
  before: Record<string, unknown>,
  after: Record<string, unknown>,
  nowSeconds: number,
  passwordChangedAtMs: number,
): boolean {
  const changedAt = passwordChangedAtMs / 1000;
  return (
    Number.isFinite(changedAt) &&
    Math.abs(nowSeconds - changedAt) <= SECOND_FACTOR_CARRY_WINDOW_SECONDS &&
    after.sf_required === true &&
    typeof before.uid === 'string' &&
    before.uid === after.uid &&
    before.sf_required === true &&
    secondFactorSatisfied(before) &&
    typeof before.auth_time === 'number' &&
    typeof after.auth_time === 'number' &&
    after.auth_time >= before.auth_time &&
    before.auth_time <= changedAt &&
    Math.abs(after.auth_time - changedAt) <= SECOND_FACTOR_CARRY_SKEW_SECONDS &&
    nowSeconds - after.auth_time <= SECOND_FACTOR_CARRY_WINDOW_SECONDS
  );
}

/**
 * The custom claims an account should carry. MERGES rather than replaces: `/api/sync-claims` used to
 * set `{ role }` alone, which would silently erase a completed code (`sf_auth_time`) on every sync.
 */
export function buildRoleClaims(
  existing: Record<string, unknown>,
  role: string,
  email: unknown,
  enforced: boolean = STAFF_SECOND_FACTOR_ENFORCED,
): Record<string, unknown> {
  const claims: Record<string, unknown> = { ...existing, role };
  if (enforced && requiresStaffSecondFactor({ role, email })) {
    claims.sf_required = true;
  } else {
    delete claims.sf_required;
  }
  return claims;
}

/** Whether the token's claims differ from what `buildRoleClaims` would set. */
export function claimsNeedSync(
  claims: Record<string, unknown>,
  role: string,
  email: unknown,
  enforced: boolean = STAFF_SECOND_FACTOR_ENFORCED,
): boolean {
  if (claims.role !== role) return true;
  const shouldRequire = enforced && requiresStaffSecondFactor({ role, email });
  return (claims.sf_required === true) !== shouldRequire;
}

/** "b********n@gmail.com": enough to recognise, not enough to harvest. */
export function maskEmail(email: string): string {
  const at = email.indexOf('@');
  if (at < 1) return 'your email';
  const local = email.slice(0, at);
  const domain = email.slice(at);
  if (local.length <= 2) return `${local[0]}*${domain}`;
  return `${local[0]}${'*'.repeat(local.length - 2)}${local[local.length - 1]}${domain}`;
}
