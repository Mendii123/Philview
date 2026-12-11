import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import type { App } from 'firebase-admin/app';
import type { Firestore } from 'firebase-admin/firestore';

/**
 * The server's sign-in check for a temporary password (src/lib/tempPasswordServer.ts). Auth is
 * asked for `passwordUpdatedAt` over Identity Toolkit (fetch is stubbed here); the users doc is a
 * small in-memory fake.
 */
const authMocks = vi.hoisted(() => ({
  updateUser: vi.fn(async () => ({})),
  revokeRefreshTokens: vi.fn(async () => {}),
}));
vi.mock('firebase-admin/auth', () => ({ getAuth: () => authMocks }));
vi.mock('firebase-admin/firestore', () => ({ FieldValue: { delete: () => '__DELETE__' } }));

import { checkTemporaryPassword, lookupPasswordUpdatedAt, newTemporaryPassword, temporaryPasswordFields } from '@/lib/tempPasswordServer';
import { validatePassword } from '@/lib/passwordPolicy';

const DAY = 24 * 60 * 60 * 1000;
const SET_AT = Date.UTC(2026, 9, 1, 8, 0, 0);
const app = {
  options: { projectId: 'demo-project', credential: { getAccessToken: async () => ({ access_token: 'token', expires_in: 3600 }) } },
} as unknown as App;

function fakeDb(initial: Record<string, unknown> | undefined) {
  let doc = initial ? { ...initial } : undefined;
  const update = vi.fn(async (patch: Record<string, unknown>) => {
    doc = { ...doc };
    for (const [key, value] of Object.entries(patch)) {
      if (value === '__DELETE__') delete doc[key];
      else doc[key] = value;
    }
  });
  const db = {
    collection: () => ({ doc: () => ({ get: async () => ({ data: () => doc }), update }) }),
  } as unknown as Firestore;
  return { db, update, read: () => doc };
}

let passwordUpdatedAt: number | null = SET_AT;
const fetchMock = vi.fn(async () => ({
  ok: passwordUpdatedAt !== null,
  json: async () => ({ users: [{ passwordUpdatedAt: String(passwordUpdatedAt) }] }),
}));

beforeEach(() => {
  passwordUpdatedAt = SET_AT;
  vi.stubGlobal('fetch', fetchMock);
  fetchMock.mockClear();
  authMocks.updateUser.mockClear();
  authMocks.revokeRefreshTokens.mockClear();
});
afterEach(() => vi.unstubAllGlobals());

describe('reading when the password was last set', () => {
  it("asks Identity Toolkit's accounts:lookup for this uid, with the server's own token", async () => {
    expect(await lookupPasswordUpdatedAt(app, 'uid-1')).toBe(SET_AT);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, { headers: Record<string, string>; body: string }];
    expect(url).toBe('https://identitytoolkit.googleapis.com/v1/projects/demo-project/accounts:lookup');
    expect(init.headers.Authorization).toBe('Bearer token');
    expect(JSON.parse(init.body)).toEqual({ localId: ['uid-1'] });
  });

  it('is null, never a guess, when Auth cannot be asked', async () => {
    passwordUpdatedAt = null;
    expect(await lookupPasswordUpdatedAt(app, 'uid-1')).toBeNull();
  });

  it("marks a new account with Auth's own timestamp for its temporary password", async () => {
    expect(await temporaryPasswordFields(app, 'uid-1', undefined)).toEqual({ mustChangePassword: true, tempPasswordSetAt: SET_AT });
  });

  it('without Auth, rounds the creation time UP, so the temporary password is never read as "changed"', async () => {
    passwordUpdatedAt = null;
    const created = 'Thu, 01 Oct 2026 08:00:00 GMT';
    const fields = await temporaryPasswordFields(app, 'uid-1', created);
    // Auth stamps the password in ms within that second; the mark must not fall below it.
    expect(fields.tempPasswordSetAt).toBeGreaterThanOrEqual(Date.parse(created) + 1000);
  });
});

describe('the sign-in check', () => {
  it('an account without the flag owes nothing, and Auth is not even asked', async () => {
    const { db } = fakeDb({ role: 'director' });
    expect(await checkTemporaryPassword(app, db, 'uid-1', SET_AT)).toEqual({ required: false });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('still on the temporary password: required, with the date it stops working', async () => {
    const { db, update } = fakeDb({ mustChangePassword: true, tempPasswordSetAt: SET_AT });
    expect(await checkTemporaryPassword(app, db, 'uid-1', SET_AT + DAY)).toEqual({
      required: true,
      expiresAt: new Date(SET_AT + 7 * DAY).toISOString(),
    });
    expect(update).not.toHaveBeenCalled();
  });

  it('once Auth reports a newer password, the flag is cleared and nothing is owed', async () => {
    passwordUpdatedAt = SET_AT + 5_000;
    const { db, read } = fakeDb({ mustChangePassword: true, tempPasswordSetAt: SET_AT, role: 'broker' });
    expect(await checkTemporaryPassword(app, db, 'uid-1', SET_AT + DAY)).toEqual({ required: false, passwordChangedAt: SET_AT + 5_000 });
    expect(read()).not.toHaveProperty('mustChangePassword');
    // Only the call that cleared the flag reports the change.
    expect(await checkTemporaryPassword(app, db, 'uid-1', SET_AT + DAY)).toEqual({ required: false });
    expect(read()).not.toHaveProperty('tempPasswordSetAt');
    expect(read()).toMatchObject({ role: 'broker' });
  });

  it('expired: replaces the password with an unknown one, ends the session, and stays expired', async () => {
    const { db, read } = fakeDb({ mustChangePassword: true, tempPasswordSetAt: SET_AT });
    const replacedAt = SET_AT + 8 * DAY;
    // The replacement itself moves passwordUpdatedAt.
    authMocks.updateUser.mockImplementationOnce(async () => {
      passwordUpdatedAt = replacedAt;
      return {};
    });
    expect(await checkTemporaryPassword(app, db, 'uid-1', SET_AT + 8 * DAY)).toEqual({ required: true, expired: true });
    const [, change] = authMocks.updateUser.mock.calls[0] as unknown as [string, { password: string }];
    expect(change.password.length).toBeGreaterThanOrEqual(20);
    expect(authMocks.revokeRefreshTokens).toHaveBeenCalledWith('uid-1');
    // The mark moved with the replacement, so the replacement is not mistaken for their own password.
    expect(read()).toMatchObject({ mustChangePassword: true, tempPasswordSetAt: replacedAt, tempPasswordExpired: true });

    // Asking again does not replace it a second time.
    expect(await checkTemporaryPassword(app, db, 'uid-1', SET_AT + 9 * DAY)).toEqual({ required: true, expired: true });
    expect(authMocks.updateUser).toHaveBeenCalledTimes(1);

    // A reset through "Forgot password?" is newer still: cleared.
    passwordUpdatedAt = replacedAt + DAY;
    expect(await checkTemporaryPassword(app, db, 'uid-1', SET_AT + 9 * DAY)).toEqual({ required: false, passwordChangedAt: replacedAt + DAY });
    expect(read()).not.toHaveProperty('tempPasswordExpired');
  });
});

describe('newTemporaryPassword', () => {
  it('always passes the product password policy (it failed about 3 times in 100 before 2026-10-09)', () => {
    // base64url promises no digit, so one random draw proves nothing: 2,000 draws would have
    // failed with certainty (0.967^2000) against the old generator.
    const failures = Array.from({ length: 2000 }, () => newTemporaryPassword()).filter((p) => !validatePassword(p));
    expect(failures).toEqual([]);
  });

  it('is long and different every time', () => {
    const a = newTemporaryPassword();
    expect(a.length).toBeGreaterThanOrEqual(20);
    expect(newTemporaryPassword()).not.toBe(a);
  });
});
