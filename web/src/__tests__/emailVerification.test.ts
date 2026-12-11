import { describe, it, expect } from 'vitest';
import { EMAIL_VERIFICATION_REQUIRED_SINCE, requiresEmailVerification } from '@/lib/emailVerification';

/**
 * B92: sign-up email verification was a screen, not a gate -- a reload reached the dashboard. The
 * gate applies to CUSTOMER accounts that signed up with a PASSWORD on or after the cutoff and have
 * not verified. Everyone else keeps working exactly as before: staff (created by the director or
 * owner), Google sign-ins (the provider has verified the address), and every account created before
 * the gate existed (demo accounts, test accounts, real customers).
 */
const base = {
  role: 'client',
  emailVerified: false,
  providerIds: ['password'],
  creationTime: 'Wed, 30 Sep 2026 01:19:00 GMT',
};

describe('requiresEmailVerification', () => {
  it('gates a new, unverified, password customer', () => {
    expect(requiresEmailVerification(base)).toBe(true);
  });

  it('lets them through once verified', () => {
    expect(requiresEmailVerification({ ...base, emailVerified: true })).toBe(false);
  });

  it('never gates staff, whoever created them', () => {
    for (const role of ['owner', 'director', 'broker', 'accountant', 'marketing']) {
      expect(requiresEmailVerification({ ...base, role }), role).toBe(false);
    }
  });

  it('never gates a Google sign-in (no password provider)', () => {
    expect(requiresEmailVerification({ ...base, providerIds: ['google.com'] })).toBe(false);
  });

  it('never gates an account created before the cutoff', () => {
    expect(requiresEmailVerification({ ...base, creationTime: 'Mon, 11 Aug 2026 04:00:00 GMT' })).toBe(false);
  });

  it('gates from the cutoff instant itself', () => {
    expect(requiresEmailVerification({ ...base, creationTime: new Date(EMAIL_VERIFICATION_REQUIRED_SINCE).toUTCString() })).toBe(true);
  });

  it('does not lock anyone out on a missing or unreadable creation time', () => {
    // Firebase always supplies one; if it ever does not, failing OPEN keeps the pre-B92 behaviour
    // rather than locking a real customer out of their account.
    expect(requiresEmailVerification({ ...base, creationTime: undefined })).toBe(false);
    expect(requiresEmailVerification({ ...base, creationTime: 'not a date' })).toBe(false);
  });
});
