import { describe, it, expect } from 'vitest';
import {
  STAFF_SECOND_FACTOR_ENFORCED,
  buildRoleClaims,
  canCarrySecondFactor,
  claimsNeedSync,
  isDemoAccountEmail,
  maskEmail,
  requiresStaffSecondFactor,
  secondFactorSatisfied,
} from '@/lib/staffSecondFactor';

describe('requiresStaffSecondFactor', () => {
  it('applies to every staff role', () => {
    for (const role of ['owner', 'director', 'broker', 'accountant', 'marketing']) {
      expect(requiresStaffSecondFactor({ role, email: 'someone@gmail.com' })).toBe(true);
    }
  });

  it('never applies to customers', () => {
    expect(requiresStaffSecondFactor({ role: 'client', email: 'someone@gmail.com' })).toBe(false);
    expect(requiresStaffSecondFactor({ role: undefined, email: 'someone@gmail.com' })).toBe(false);
  });

  it('exempts the demo accounts, whose .local addresses cannot receive mail', () => {
    expect(isDemoAccountEmail('demo+accountant@philview.local')).toBe(true);
    expect(isDemoAccountEmail('DEMO+Owner@Philview.local')).toBe(true);
    expect(isDemoAccountEmail('demo@philview.local')).toBe(false);
    expect(isDemoAccountEmail('demo+accountant@philview.org')).toBe(false);
    expect(requiresStaffSecondFactor({ role: 'accountant', email: 'demo+accountant@philview.local' })).toBe(false);
  });
});

describe('secondFactorSatisfied', () => {
  it('is satisfied when the account carries no requirement (the state of every account today)', () => {
    expect(secondFactorSatisfied({ role: 'accountant', auth_time: 100 })).toBe(true);
  });

  it('needs the code completed for THIS sign-in once the requirement is set', () => {
    expect(secondFactorSatisfied({ sf_required: true, auth_time: 100 })).toBe(false);
    expect(secondFactorSatisfied({ sf_required: true, auth_time: 100, sf_auth_time: 99 })).toBe(false);
    expect(secondFactorSatisfied({ sf_required: true, auth_time: 100, sf_auth_time: 100 })).toBe(true);
  });

  it('does not accept a string or missing sign-in time as a match', () => {
    expect(secondFactorSatisfied({ sf_required: true, auth_time: '100', sf_auth_time: '100' })).toBe(false);
    expect(secondFactorSatisfied({ sf_required: true })).toBe(false);
  });
});

describe('buildRoleClaims / claimsNeedSync', () => {
  it('keeps claims it does not own, so syncing a role never wipes a completed code', () => {
    expect(buildRoleClaims({ sf_auth_time: 100, other: 'x' }, 'broker', 'a@gmail.com', false)).toEqual({
      sf_auth_time: 100,
      other: 'x',
      role: 'broker',
    });
  });

  it('sets the requirement only when enforcement is on and the account needs it', () => {
    expect(buildRoleClaims({}, 'broker', 'a@gmail.com', true)).toEqual({ role: 'broker', sf_required: true });
    expect(buildRoleClaims({}, 'client', 'a@gmail.com', true)).toEqual({ role: 'client' });
    expect(buildRoleClaims({}, 'broker', 'demo+broker@philview.local', true)).toEqual({ role: 'broker' });
  });

  it('clears the requirement when enforcement is off, so switching it off unlocks everyone on their next sign-in', () => {
    expect(buildRoleClaims({ role: 'broker', sf_required: true }, 'broker', 'a@gmail.com', false)).toEqual({
      role: 'broker',
    });
  });

  it('asks for a sync when the role or the requirement differs from what the token carries', () => {
    expect(claimsNeedSync({ role: 'broker' }, 'broker', 'a@gmail.com', false)).toBe(false);
    expect(claimsNeedSync({ role: 'client' }, 'broker', 'a@gmail.com', false)).toBe(true);
    expect(claimsNeedSync({ role: 'broker' }, 'broker', 'a@gmail.com', true)).toBe(true);
    expect(claimsNeedSync({ role: 'broker', sf_required: true }, 'broker', 'a@gmail.com', false)).toBe(true);
  });
});

describe('maskEmail', () => {
  it('shows enough to recognise the address and no more', () => {
    expect(maskEmail('benchreign@gmail.com')).toBe('b********n@gmail.com');
    expect(maskEmail('ab@x.com')).toBe('a*@x.com');
    expect(maskEmail('not-an-email')).toBe('your email');
  });
});

describe('the switch', () => {
  // Turned on 2026-10-01 by Bench, once philview.org was verified in Resend and staff addresses
  // forwarded to real inboxes. Flipping it back is a deliberate decision, not a test fix.
  it('is ON', () => {
    expect(STAFF_SECOND_FACTOR_ENFORCED).toBe(true);
  });
});

describe('canCarrySecondFactor (QA 2026-10-19: new password sent the account back to the code)', () => {
  // Signed in with the code at 9,000 s; password changed at 9,890 s; re-authenticated at 9,880 s.
  const now = 10_000;
  const changedAtMs = 9_890_000;
  const before = { uid: 'u1', sf_required: true, auth_time: 9_000, sf_auth_time: 9_000 };
  const after = { uid: 'u1', sf_required: true, auth_time: 9_880 };

  it('carries a completed code across the one password change it was made for', () => {
    expect(canCarrySecondFactor(before, after, now, changedAtMs)).toBe(true);
  });

  it('never carries when the earlier session had not completed its code', () => {
    expect(canCarrySecondFactor({ ...before, sf_auth_time: 8_000 }, after, now, changedAtMs)).toBe(false);
    expect(canCarrySecondFactor({ uid: 'u1', sf_required: true, auth_time: 9_000 }, after, now, changedAtMs)).toBe(false);
    // A token minted before the requirement existed proves nothing.
    expect(canCarrySecondFactor({ uid: 'u1', auth_time: 9_000 }, after, now, changedAtMs)).toBe(false);
  });

  it('refuses another account, an older sign-in, or a stale re-authentication', () => {
    expect(canCarrySecondFactor(before, { ...after, uid: 'u2' }, now, changedAtMs)).toBe(false);
    expect(canCarrySecondFactor(before, { ...after, auth_time: 8_999 }, now, changedAtMs)).toBe(false);
    expect(canCarrySecondFactor(before, after, 9_880 + 601, changedAtMs)).toBe(false);
  });

  it('refuses a re-authentication that is not the one around the password change', () => {
    // A fresh sign-in long after the change (stolen code token + password) does not qualify.
    expect(canCarrySecondFactor(before, { ...after, auth_time: 9_890 + 121 }, 9_890 + 130, changedAtMs)).toBe(false);
    // The code session must predate the change.
    expect(canCarrySecondFactor({ ...before, auth_time: 9_895, sf_auth_time: 9_895 }, { ...after, auth_time: 9_896 }, now, changedAtMs)).toBe(false);
    // A change long ago carries nothing now.
    expect(canCarrySecondFactor(before, after, 9_890 + 601, changedAtMs)).toBe(false);
    expect(canCarrySecondFactor(before, after, now, Number.NaN)).toBe(false);
  });

  it('does nothing for an account that is not asked for a code', () => {
    expect(canCarrySecondFactor(before, { uid: 'u1', auth_time: 9_880 }, now, changedAtMs)).toBe(false);
  });
});
