import { describe, it, expect } from 'vitest';
import {
  TEMP_PASSWORD_TTL_DAYS,
  checkChosenPassword,
  describePasswordChangeError,
  describeTempPassword,
  hasTemporaryPassword,
  tempPasswordExpiresAt,
  tempPasswordState,
} from '@/lib/tempPassword';
import { PASSWORD_MISSING_CLASSES, PASSWORD_TOO_SHORT } from '@/lib/passwordPolicy';

const DAY = 24 * 60 * 60 * 1000;
const SET_AT = Date.UTC(2026, 9, 1, 8, 0, 0);
const flagged = { mustChangePassword: true, tempPasswordSetAt: SET_AT };

describe('which accounts are asked at all', () => {
  it('only an account flagged by the server', () => {
    expect(hasTemporaryPassword(flagged)).toBe(true);
    // Customers, demo accounts and every account created before this carry no flag.
    expect(hasTemporaryPassword({})).toBe(false);
    expect(hasTemporaryPassword(undefined)).toBe(false);
    // A truthy non-boolean is not the flag (only the Admin SDK writes it, as `true`).
    expect(hasTemporaryPassword({ mustChangePassword: 'yes' })).toBe(false);
    expect(tempPasswordState({}, null, SET_AT)).toBe('none');
  });
});

describe('changed, required or expired', () => {
  it('is changed once Auth reports a later password, by any route', () => {
    expect(tempPasswordState(flagged, SET_AT + 1, SET_AT + DAY)).toBe('changed');
    // Even after the expiry date: a password reset through "Forgot password?" clears it.
    expect(tempPasswordState(flagged, SET_AT + 30 * DAY, SET_AT + 30 * DAY)).toBe('changed');
  });

  it('is still required while Auth reports the temporary password itself', () => {
    expect(tempPasswordState(flagged, SET_AT, SET_AT + 60_000)).toBe('required');
    // Changed within the first minute must count: the comparison is exact, with no margin.
    expect(tempPasswordState(flagged, SET_AT + 60_000, SET_AT + 61_000)).toBe('changed');
  });

  it(`expires ${TEMP_PASSWORD_TTL_DAYS} days after it was issued, not before`, () => {
    const expiry = tempPasswordExpiresAt(SET_AT);
    expect(expiry - SET_AT).toBe(TEMP_PASSWORD_TTL_DAYS * DAY);
    expect(tempPasswordState(flagged, SET_AT, expiry - 1)).toBe('required');
    expect(tempPasswordState(flagged, SET_AT, expiry)).toBe('expired');
  });

  it('when Auth cannot be read, it is never reported as changed', () => {
    expect(tempPasswordState(flagged, null, SET_AT + DAY)).toBe('required');
    expect(tempPasswordState(flagged, null, SET_AT + 8 * DAY)).toBe('expired');
  });

  it('stays expired after the server replaced the password, until the person sets their own', () => {
    // The replacement moved passwordUpdatedAt, and tempPasswordSetAt was moved with it.
    const replaced = { mustChangePassword: true, tempPasswordSetAt: SET_AT + 8 * DAY, tempPasswordExpired: true };
    expect(tempPasswordState(replaced, SET_AT + 8 * DAY, SET_AT + 8 * DAY)).toBe('expired');
    expect(describeTempPassword(replaced, SET_AT + 8 * DAY)).toMatch(/expired/);
    // A reset through "Forgot password?" is later still, and clears it.
    expect(tempPasswordState(replaced, SET_AT + 9 * DAY, SET_AT + 9 * DAY)).toBe('changed');
  });

  it('a flag without a readable issue date is required and never expires', () => {
    expect(tempPasswordState({ mustChangePassword: true }, null, SET_AT + 365 * DAY)).toBe('required');
    expect(tempPasswordState({ mustChangePassword: true, tempPasswordSetAt: 'soon' }, SET_AT, SET_AT)).toBe('required');
  });
});

describe('the "choose your own password" form', () => {
  const ok = { current: 'PhilviewTemp123!', next: 'MyOwnPass9#', confirm: 'MyOwnPass9#' };

  it('accepts a strong, different, confirmed password', () => {
    expect(checkChosenPassword(ok)).toBeNull();
  });

  it('needs the temporary password, the policy, a real change and a match -- in that order', () => {
    expect(checkChosenPassword({ ...ok, current: '' })).toMatch(/temporary password/);
    expect(checkChosenPassword({ ...ok, next: 'short', confirm: 'short' })).toBe(PASSWORD_TOO_SHORT);
    expect(checkChosenPassword({ ...ok, next: 'alllowercase1!', confirm: 'alllowercase1!' })).toBe(PASSWORD_MISSING_CLASSES);
    expect(checkChosenPassword({ ...ok, next: ok.current, confirm: ok.current })).toMatch(/different from the temporary/);
    expect(checkChosenPassword({ ...ok, confirm: 'MyOwnPass9$' })).toMatch(/do not match/);
  });

  it('explains a wrong temporary password, and never shows a raw Firebase code', () => {
    expect(describePasswordChangeError('auth/invalid-credential')).toMatch(/not the temporary password/);
    expect(describePasswordChangeError('auth/wrong-password')).toMatch(/not the temporary password/);
    expect(describePasswordChangeError('auth/too-many-requests')).toMatch(/Too many attempts/);
    expect(describePasswordChangeError('auth/something-new')).not.toMatch(/auth\//);
    expect(describePasswordChangeError(undefined)).toMatch(/could not be changed/);
  });
});

describe('what the staff lists say', () => {
  it('nothing for an account without a temporary password', () => {
    expect(describeTempPassword({}, SET_AT)).toBeNull();
  });

  it('says it has not been changed, then that it expired', () => {
    expect(describeTempPassword(flagged, SET_AT + DAY)).toBe("Hasn't set their own password yet.");
    expect(describeTempPassword(flagged, SET_AT + 8 * DAY)).toMatch(/expired.*Forgot password/);
  });
});
