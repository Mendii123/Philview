import { describe, it, expect, vi, beforeEach } from 'vitest';
import { canRunAccountsAction, moneyField, normaliseCustomerEmail } from '@/lib/accountsAdmin';

/**
 * /api/accounts (2026-10-18 scope audit): archiving disables the Firebase Auth account so the
 * Android app cannot sign it in either; New Customer creates a real sign-in account; an email edit
 * reaches Auth.
 */
const state = vi.hoisted(() => ({
  callerRole: 'accountant' as string,
  docs: {} as Record<string, Record<string, unknown> | undefined>,
  authUpdates: [] as Array<{ uid: string; props: Record<string, unknown> }>,
  revoked: [] as string[],
  created: [] as Array<Record<string, unknown>>,
  updateUserError: null as null | { code: string },
  createUserError: null as null | { code: string },
  setDocs: [] as Array<{ id: string; data: Record<string, unknown> }>,
  updatedDocs: [] as Array<{ id: string; data: Record<string, unknown> }>,
  deletedUsers: [] as string[],
  deleteUserError: null as null | { code: string },
  recursiveDeleted: [] as string[],
  authClaims: undefined as Record<string, unknown> | undefined,
  getUserError: null as null | { code: string },
}));

vi.mock('firebase-admin/app', () => ({ getApps: () => [{}], initializeApp: () => ({}) }));
vi.mock('firebase-admin/auth', () => ({
  getAuth: () => ({
    verifyIdToken: async () => ({ uid: 'caller' }),
    updateUser: async (uid: string, props: Record<string, unknown>) => {
      if (state.updateUserError) throw state.updateUserError;
      state.authUpdates.push({ uid, props });
    },
    revokeRefreshTokens: async (uid: string) => {
      state.revoked.push(uid);
    },
    createUser: async (props: Record<string, unknown>) => {
      if (state.createUserError) throw state.createUserError;
      state.created.push(props);
      return { uid: 'new-uid' };
    },
    generatePasswordResetLink: async () => 'https://link',
    getUser: async () => {
      if (state.getUserError) throw state.getUserError;
      return { customClaims: state.authClaims };
    },
    deleteUser: async (uid: string) => {
      if (state.deleteUserError) throw state.deleteUserError;
      state.deletedUsers.push(uid);
    },
  }),
}));
vi.mock('firebase-admin/firestore', () => ({
  getFirestore: () => ({
    recursiveDelete: async (ref: { id: string }) => {
      state.recursiveDeleted.push(ref.id);
    },
    collection: () => ({
      doc: (id: string) => ({
        id,
        get: async () => ({ data: () => (id === 'caller' ? { role: state.callerRole } : state.docs[id]) }),
        set: async (data: Record<string, unknown>) => {
          state.setDocs.push({ id, data });
        },
        update: async (data: Record<string, unknown>) => {
          state.updatedDocs.push({ id, data });
        },
      }),
    }),
  }),
}));
vi.mock('@/lib/rateLimit', () => ({ checkRateLimit: async () => ({ limited: false }), RATE_LIMIT_ENFORCE: true }));

import { POST } from '@/app/api/accounts/route';

const call = (body: Record<string, unknown>) =>
  POST(new Request('http://localhost/api/accounts', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer t' },
    body: JSON.stringify(body),
  }));

beforeEach(() => {
  delete process.env.RESEND_API_KEY;
  state.callerRole = 'accountant';
  state.docs = { 'cust-1': { role: 'client', archived: true }, 'broker-1': { role: 'broker', archived: false } };
  state.authUpdates = [];
  state.revoked = [];
  state.created = [];
  state.updateUserError = null;
  state.createUserError = null;
  state.setDocs = [];
  state.updatedDocs = [];
  state.deletedUsers = [];
  state.deleteUserError = null;
  state.recursiveDeleted = [];
  state.authClaims = { role: 'client' };
  state.getUserError = null;
});

describe('/api/accounts sync-archived', () => {
  it('disables an archived account and ends its sessions', async () => {
    const res = await call({ action: 'sync-archived', targetUid: 'cust-1' });
    expect(res.status).toBe(200);
    expect(state.authUpdates).toEqual([{ uid: 'cust-1', props: { disabled: true } }]);
    expect(state.revoked).toEqual(['cust-1']);
  });

  it('re-enables a restored account', async () => {
    state.callerRole = 'director';
    const res = await call({ action: 'sync-archived', targetUid: 'broker-1' });
    expect(res.status).toBe(200);
    expect(state.authUpdates).toEqual([{ uid: 'broker-1', props: { disabled: false } }]);
    expect(state.revoked).toEqual([]);
  });

  it('accepts a record with no sign-in account behind it', async () => {
    state.updateUserError = { code: 'auth/user-not-found' };
    expect((await call({ action: 'sync-archived', targetUid: 'cust-1' })).status).toBe(200);
  });

  it('refuses a role that does not archive accounts', async () => {
    state.callerRole = 'broker';
    expect((await call({ action: 'sync-archived', targetUid: 'cust-1' })).status).toBe(403);
    expect(state.authUpdates).toEqual([]);
  });
});

describe('/api/accounts create-customer', () => {
  it('creates a verified sign-in account and the customer record under its uid', async () => {
    const res = await call({ action: 'create-customer', name: 'Ana Cruz', email: ' Ana@Example.com ', phone: '0917', balance: '1000', credits: '', debits: '', available: '' });
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ ok: true, uid: 'new-uid', welcomeMail: 'not-configured', available: 1000 });
    expect(state.created).toEqual([{ email: 'ana@example.com', emailVerified: true, displayName: 'Ana Cruz' }]);
    expect(state.setDocs[0]).toMatchObject({ id: 'new-uid', data: { role: 'client', email: 'ana@example.com', balance: 1000, archived: false } });
  });

  it('answers 409 for an email that already has an account', async () => {
    state.createUserError = { code: 'auth/email-already-exists' };
    expect((await call({ action: 'create-customer', name: 'Ana', email: 'ana@example.com' })).status).toBe(409);
    expect(state.setDocs).toEqual([]);
  });

  it('is the accountant\'s alone', async () => {
    state.callerRole = 'broker';
    expect((await call({ action: 'create-customer', name: 'Ana', email: 'ana@example.com' })).status).toBe(403);
    expect(state.created).toEqual([]);
  });
});

describe('/api/accounts update-customer-email', () => {
  it('moves the sign-in email with the record', async () => {
    const res = await call({ action: 'update-customer-email', targetUid: 'cust-1', email: 'new@example.com' });
    expect(res.status).toBe(200);
    expect(state.authUpdates).toEqual([{ uid: 'cust-1', props: { email: 'new@example.com', emailVerified: true } }]);
    expect(state.updatedDocs[0]).toMatchObject({ id: 'cust-1', data: { email: 'new@example.com' } });
  });

  it('never touches a staff account', async () => {
    expect((await call({ action: 'update-customer-email', targetUid: 'broker-1', email: 'x@example.com' })).status).toBe(403);
    expect(state.authUpdates).toEqual([]);
  });

  it('keeps the record when the email belongs to another account', async () => {
    state.updateUserError = { code: 'auth/email-already-exists' };
    expect((await call({ action: 'update-customer-email', targetUid: 'cust-1', email: 'x@example.com' })).status).toBe(409);
    expect(state.updatedDocs).toEqual([]);
  });
});

describe('/api/accounts delete-customer (scope 7.4)', () => {
  it('deletes an archived customer: sign-in account first, then the record', async () => {
    const res = await call({ action: 'delete-customer', targetUid: 'cust-1' });
    expect(res.status).toBe(200);
    expect(state.deletedUsers).toEqual(['cust-1']);
    expect(state.recursiveDeleted).toEqual(['cust-1']);
  });

  it('refuses an account that is not archived', async () => {
    state.docs['cust-1'] = { role: 'client', archived: false };
    const res = await call({ action: 'delete-customer', targetUid: 'cust-1' });
    expect(res.status).toBe(409);
    expect(state.deletedUsers).toEqual([]);
    expect(state.recursiveDeleted).toEqual([]);
  });

  it('is the accountant role alone, and only for customers', async () => {
    state.docs['broker-1'] = { role: 'broker', archived: true };
    expect((await call({ action: 'delete-customer', targetUid: 'broker-1' })).status).toBe(403);
    state.callerRole = 'director';
    expect((await call({ action: 'delete-customer', targetUid: 'cust-1' })).status).toBe(403);
    expect(state.deletedUsers).toEqual([]);
  });

  it('refuses when the sign-in account itself carries a staff role, whatever the record says', async () => {
    state.authClaims = { role: 'director', sf_required: true };
    expect((await call({ action: 'delete-customer', targetUid: 'cust-1' })).status).toBe(403);
    expect(state.deletedUsers).toEqual([]);
    expect(state.recursiveDeleted).toEqual([]);
  });

  it('deletes a record with no sign-in account, but keeps it when Auth fails otherwise', async () => {
    state.getUserError = { code: 'auth/user-not-found' };
    expect((await call({ action: 'delete-customer', targetUid: 'cust-1' })).status).toBe(200);
    expect(state.deletedUsers).toEqual([]);
    expect(state.recursiveDeleted).toEqual(['cust-1']);
    state.recursiveDeleted = [];
    state.getUserError = null;
    state.deleteUserError = { code: 'auth/internal-error' };
    expect((await call({ action: 'delete-customer', targetUid: 'cust-1' })).status).toBe(500);
    expect(state.recursiveDeleted).toEqual([]);
  });
});

describe('accountsAdmin helpers', () => {
  it('never lets anyone sync their own account', () => {
    expect(canRunAccountsAction('sync-archived', 'owner', { uid: 'a', role: 'owner', callerUid: 'a' })).toBe(false);
  });

  it('syncs only the accounts each role archives', () => {
    const t = (role: 'client' | 'broker' | 'director' | 'owner') => ({ uid: 't', role, callerUid: 'c' });
    expect(canRunAccountsAction('sync-archived', 'accountant', t('client'))).toBe(true);
    expect(canRunAccountsAction('sync-archived', 'accountant', t('director'))).toBe(false);
    expect(canRunAccountsAction('sync-archived', 'director', t('broker'))).toBe(true);
    expect(canRunAccountsAction('sync-archived', 'director', t('client'))).toBe(false);
    expect(canRunAccountsAction('sync-archived', 'owner', t('director'))).toBe(true);
    expect(canRunAccountsAction('sync-archived', 'owner', t('owner'))).toBe(false);
  });

  it('normalises emails and money fields', () => {
    expect(normaliseCustomerEmail(' A@B.co ')).toBe('a@b.co');
    expect(normaliseCustomerEmail('not-an-email')).toBeNull();
    expect(moneyField('12.5')).toBe(12.5);
    expect(moneyField('abc')).toBe(0);
    expect(moneyField('')).toBe(0);
  });
});
