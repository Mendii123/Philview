/**
 * B92 -- who must verify their email before reaching the app.
 *
 * Until 2026-09-30 the sign-up "Check your email" step was a screen, not a gate: `emailVerified` was
 * read only by its "I've verified my email" button, so reloading the page (or signing in again later)
 * reached the customer dashboard unverified. This rule is now applied on EVERY route into a session:
 * the sign-in submit (`AuthPage`) and every auth state change (`useAuthSession`), which is what a
 * reload goes through.
 *
 * **Scoped so nobody who could sign in yesterday is locked out today:**
 *   - customers only -- staff accounts are created by the director/owner flow, never self-registered;
 *   - password accounts only -- a Google sign-in's address is verified by Google;
 *   - created on/after `EMAIL_VERIFICATION_REQUIRED_SINCE` -- demo, test and real accounts from before
 *     the gate existed were never asked to verify and are left as they are.
 *
 * **MIRRORED ON ANDROID** in `util/EmailVerification.kt` (same cutoff, same rule) -- the app never
 * sent a verification email at all before B92. No build-time link; the tests on each side are the
 * link, as with `passwordPolicy.ts`. Change both in one pass.
 */
export const EMAIL_VERIFICATION_REQUIRED_SINCE = '2026-09-30T00:00:00Z';

export type VerificationInput = {
  /** The role resolved from `users/{uid}`. */
  role: string;
  emailVerified: boolean;
  /** `user.providerData[].providerId`, e.g. `password`, `google.com`. */
  providerIds: readonly string[];
  /** `user.metadata.creationTime` (an RFC 1123 date string from Firebase). */
  creationTime: string | null | undefined;
};

export function requiresEmailVerification(input: VerificationInput): boolean {
  if (input.role !== 'client') return false;
  if (input.emailVerified) return false;
  if (!input.providerIds.includes('password')) return false;
  const created = input.creationTime ? Date.parse(input.creationTime) : NaN;
  // Fail OPEN on an unreadable timestamp: the pre-B92 behaviour, never a lockout.
  if (Number.isNaN(created)) return false;
  return created >= Date.parse(EMAIL_VERIFICATION_REQUIRED_SINCE);
}
