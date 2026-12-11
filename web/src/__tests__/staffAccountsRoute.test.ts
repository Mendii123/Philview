import { describe, it, expect, vi, beforeEach } from 'vitest';

/**
 * The Owner's New Director route (src/app/api/staff-accounts/route.ts). The account creation itself
 * is src/lib/staffAccountServer.ts, exercised through /api/approve-pending against the emulator;
 * this pins who may call the route and what it refuses before creating anything.
 */
const state = vi.hoisted(() => ({ callerRole: 'owner' as string | undefined, callerArchived: false }));
const createStaffAccount = vi.hoisted(() =>
  vi.fn(async (_app: unknown, _db: unknown, input: { email: string }) => ({
    uid: 'new-director',
    staffCredentials: { email: input.email, temporaryPassword: 'PhilviewTemp123!' },
    mailForward: 'awaiting-confirmation',
    credentialsMail: { state: 'sent', to: 'a***@gmail.com' },
  }))
);

vi.mock('firebase-admin/app', () => ({ getApps: () => [{}], initializeApp: () => ({}) }));
vi.mock('firebase-admin/auth', () => ({
  getAuth: () => ({ verifyIdToken: async (token: string) => ({ uid: token }) }),
}));
vi.mock('firebase-admin/firestore', () => ({
  getFirestore: () => ({
    collection: () => ({
      doc: () => ({ get: async () => ({ data: () => ({ role: state.callerRole, archived: state.callerArchived }) }) }),
    }),
  }),
}));
vi.mock('@/lib/rateLimit', () => ({ RATE_LIMIT_ENFORCE: true, checkRateLimit: async () => ({ limited: false }) }));
vi.mock('@/lib/staffAccountServer', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/staffAccountServer')>()),
  createStaffAccount,
}));

import { POST } from '@/app/api/staff-accounts/route';

const valid = { action: 'create-director', name: 'Ana Cruz', email: 'ana.cruz@philview.org', forwardTo: 'ana.personal@gmail.com' };
const call = (body: unknown, token: string | null = 'owner-1') =>
  POST(
    new Request('http://localhost/api/staff-accounts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: JSON.stringify(body),
    })
  );

beforeEach(() => {
  state.callerRole = 'owner';
  state.callerArchived = false;
  createStaffAccount.mockClear();
});

describe('/api/staff-accounts', () => {
  it('creates a director and hands the credentials back once', async () => {
    const res = await call(valid);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body).toMatchObject({
      ok: true,
      uid: 'new-director',
      staffCredentials: { email: 'ana.cruz@philview.org', temporaryPassword: 'PhilviewTemp123!' },
      mailForward: 'awaiting-confirmation',
      credentialsMail: { state: 'sent', to: 'a***@gmail.com' },
    });
    const input = createStaffAccount.mock.calls[0]![2];
    expect(input).toEqual({ name: 'Ana Cruz', email: 'ana.cruz@philview.org', role: 'director', forwardTo: 'ana.personal@gmail.com' });
    // The personal inbox is never echoed back.
    expect(JSON.stringify(body)).not.toContain('ana.personal@gmail.com');
  });

  it('takes no password from the caller: any sent is ignored', async () => {
    await call({ ...valid, password: 'Chosen123!' });
    expect(JSON.stringify(createStaffAccount.mock.calls[0]![2])).not.toContain('Chosen123!');
  });

  it('is for the Owner only, and never for an archived one', async () => {
    for (const role of ['director', 'broker', 'accountant', 'marketing', 'client', undefined]) {
      state.callerRole = role;
      expect((await call(valid)).status, String(role)).toBe(403);
    }
    state.callerRole = 'owner';
    state.callerArchived = true;
    expect((await call(valid)).status).toBe(403);
    expect((await call(valid, null)).status).toBe(401);
    expect(createStaffAccount).not.toHaveBeenCalled();
  });

  it('refuses before creating anything: unknown action, bad name, non-work email, no personal email', async () => {
    expect((await call({ ...valid, action: 'create-owner' })).status).toBe(400);
    expect((await call({ ...valid, name: 'A' })).status).toBe(400);
    expect((await call({ ...valid, email: 'ana@gmail.com' })).status).toBe(400);
    expect((await call({ ...valid, forwardTo: '' })).status).toBe(400);
    expect((await call({ ...valid, forwardTo: 'ana@philview.org' })).status).toBe(400);
    expect(createStaffAccount).not.toHaveBeenCalled();
  });

  describe('create-staff: a Director creates broker, accountant and marketing accounts directly (2026-10-18)', () => {
    const staff = { ...valid, action: 'create-staff', role: 'broker' };

    it('creates the account with the role asked for, no approval step', async () => {
      state.callerRole = 'director';
      for (const role of ['broker', 'accountant', 'marketing']) {
        createStaffAccount.mockClear();
        const res = await call({ ...staff, role }, 'director-1');
        expect(res.status, role).toBe(200);
        expect(createStaffAccount.mock.calls[0]![2]).toMatchObject({ role, email: 'ana.cruz@philview.org' });
      }
    });

    it('never creates a director or owner, and only a non-archived Director may call it', async () => {
      state.callerRole = 'director';
      for (const role of ['director', 'owner', 'client', undefined]) {
        expect((await call({ ...staff, role }, 'director-1')).status, String(role)).toBe(400);
      }
      for (const callerRole of ['owner', 'broker', 'accountant', 'marketing', 'client']) {
        state.callerRole = callerRole;
        expect((await call(staff, 'x')).status, callerRole).toBe(403);
      }
      state.callerRole = 'director';
      state.callerArchived = true;
      expect((await call(staff, 'director-1')).status).toBe(403);
      expect(createStaffAccount).not.toHaveBeenCalled();
    });

    it('needs a work address and a personal inbox, like the Owner form', async () => {
      state.callerRole = 'director';
      expect((await call({ ...staff, email: 'ana@gmail.com' }, 'director-1')).status).toBe(400);
      expect((await call({ ...staff, forwardTo: '' }, 'director-1')).status).toBe(400);
      expect(createStaffAccount).not.toHaveBeenCalled();
    });
  });

  it('a taken work email is a 409 the Owner can act on', async () => {
    createStaffAccount.mockRejectedValueOnce(Object.assign(new Error('exists'), { code: 'auth/email-already-exists' }));
    const res = await call(valid);
    expect(res.status).toBe(409);
    expect((await res.json()).error).toMatch(/already in use/);
  });
});
