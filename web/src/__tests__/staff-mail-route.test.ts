import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const { state } = vi.hoisted(() => ({
  state: {
    token: { uid: 'owner1' } as Record<string, unknown>,
    users: {} as Record<string, Record<string, unknown>>,
    calls: [] as Array<{ fn: string; args: unknown[] }>,
    statusUids: [] as string[],
  },
}));

vi.mock('firebase-admin/app', () => ({ getApps: vi.fn(() => []), initializeApp: vi.fn(() => ({})) }));
vi.mock('firebase-admin/auth', () => ({
  getAuth: vi.fn(() => ({
    verifyIdToken: vi.fn(async (t: string) => {
      if (t !== 'good') throw new Error('bad token');
      return state.token;
    }),
  })),
}));
vi.mock('firebase-admin/firestore', () => ({
  getFirestore: vi.fn(() => ({
    collection: () => ({ doc: (id: string) => ({ get: async () => ({ exists: !!state.users[id], data: () => state.users[id] }) }) }),
  })),
}));
vi.mock('@/lib/rateLimit', () => ({
  RATE_LIMIT_ENFORCE: true,
  checkRateLimit: vi.fn(async () => ({ limited: false, count: 1, limit: 60, retryAfterSeconds: 60 })),
}));
vi.mock('@/lib/staffMailServer', () => ({
  StaffMailInputError: class StaffMailInputError extends Error {},
  provisionStaffMailForward: vi.fn(async (...args: unknown[]) => {
    state.calls.push({ fn: 'provision', args });
    return { state: 'awaiting-confirmation', forwardTo: 'm***a@gmail.com' };
  }),
  readStaffMailForwardStatuses: vi.fn(async (_db: unknown, cfg: unknown, uids: string[]) => {
    state.statusUids = uids;
    return Object.fromEntries(uids.map((u) => [u, { state: cfg ? 'active' : 'not-configured', forwardTo: null }]));
  }),
  resendStaffMailConfirmation: vi.fn(async () => 'sent'),
  setStaffMailForwardEnabled: vi.fn(async (...args: unknown[]) => {
    state.calls.push({ fn: 'setEnabled', args });
    return true;
  }),
}));

import { POST } from '@/app/api/staff-mail/route';

const call = (body: unknown, token = 'good') =>
  POST(
    new Request('https://philview.org/api/staff-mail', {
      method: 'POST',
      headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
      body: JSON.stringify(body),
    })
  );

beforeEach(() => {
  vi.stubEnv('CLOUDFLARE_EMAIL_ROUTING_TOKEN', 'cf');
  vi.stubEnv('CLOUDFLARE_ACCOUNT_ID', 'acct');
  vi.stubEnv('CLOUDFLARE_ZONE_ID', 'zone');
  state.token = { uid: 'owner1' };
  state.calls = [];
  state.statusUids = [];
  state.users = {
    owner1: { role: 'owner' },
    dir1: { role: 'director', email: 'dir1@philview.org' },
    dir2: { role: 'director', email: 'dir2@philview.org' },
    broker1: { role: 'broker', email: 'broker1@philview.org' },
    oldbroker: { role: 'broker', email: 'oldbroker@gmail.com' },
    client1: { role: 'client', email: 'client1@philview.org' },
  };
});

afterEach(() => vi.unstubAllEnvs());

describe('/api/staff-mail access', () => {
  it('needs a valid token', async () => {
    expect((await call({ action: 'status', uids: [] }, '')).status).toBe(401);
    expect((await call({ action: 'status', uids: [] }, 'bad')).status).toBe(401);
  });

  it('refuses anyone but an active Owner or Director', async () => {
    state.token = { uid: 'broker1' };
    expect((await call({ action: 'status', uids: [] })).status).toBe(403);
    state.token = { uid: 'dir1' };
    state.users.dir1.archived = true;
    expect((await call({ action: 'status', uids: [] })).status).toBe(403);
  });

  it('refuses a token that still owes its staff sign-in code', async () => {
    state.token = { uid: 'owner1', sf_required: true, auth_time: 2, sf_auth_time: 1 };
    expect((await call({ action: 'status', uids: [] })).status).toBe(403);
  });

  it("lets a Director change its own staff but not another director's address", async () => {
    state.token = { uid: 'dir1' };
    expect((await call({ action: 'provision', uid: 'dir2', forwardTo: 'x@gmail.com' })).status).toBe(403);
    expect((await call({ action: 'provision', uid: 'broker1', forwardTo: 'x@gmail.com' })).status).toBe(200);
  });

  it('never touches a customer, and refuses an address outside philview.org', async () => {
    expect((await call({ action: 'provision', uid: 'client1', forwardTo: 'x@gmail.com' })).status).toBe(403);
    expect((await call({ action: 'provision', uid: 'oldbroker', forwardTo: 'x@gmail.com' })).status).toBe(400);
  });
});

describe('/api/staff-mail actions', () => {
  it('status reports only accounts the caller manages, on our domain', async () => {
    state.token = { uid: 'dir1' };
    const res = await call({ action: 'status', uids: ['dir1', 'dir2', 'broker1', 'oldbroker', 'client1', 'missing'] });
    expect(res.status).toBe(200);
    expect(state.statusUids).toEqual(['broker1']);
    expect(await res.json()).toEqual({ statuses: { broker1: { state: 'active', forwardTo: null } } });
  });

  it('provisions the target account’s OWN stored address, whatever the body says', async () => {
    const res = await call({ action: 'provision', uid: 'dir1', forwardTo: 'maria@gmail.com', address: 'evil@philview.org' });
    expect(res.status).toBe(200);
    expect(state.calls[0].args[2]).toEqual({ uid: 'dir1', address: 'dir1@philview.org', forwardTo: 'maria@gmail.com' });
  });

  it('pauses and resumes with a boolean only', async () => {
    expect((await call({ action: 'setEnabled', uid: 'dir1', enabled: false })).status).toBe(200);
    expect(state.calls[0]).toMatchObject({ fn: 'setEnabled' });
    expect((await call({ action: 'setEnabled', uid: 'dir1', enabled: 'no' })).status).toBe(400);
  });

  it('answers 503 for a change, and not-configured for status, without Cloudflare credentials', async () => {
    vi.stubEnv('CLOUDFLARE_EMAIL_ROUTING_TOKEN', '');
    expect((await call({ action: 'provision', uid: 'dir1', forwardTo: 'x@gmail.com' })).status).toBe(503);
    const res = await call({ action: 'status', uids: ['dir1'] });
    expect(await res.json()).toEqual({ statuses: { dir1: { state: 'not-configured', forwardTo: null } } });
  });

  it('rejects unknown actions and oversized status requests', async () => {
    expect((await call({ action: 'delete', uid: 'dir1' })).status).toBe(400);
    expect((await call({ action: 'status', uids: Array.from({ length: 101 }, (_, i) => `u${i}`) })).status).toBe(400);
  });
});
