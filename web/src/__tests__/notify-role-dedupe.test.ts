import { describe, it, expect, vi, beforeEach } from 'vitest';

/**
 * One "New Interior Request" notice per review (Bench, 2026-10-03). Production held 12 identical
 * unread notices for ONE interior request: every Android submit posted the same notice to every
 * director. Installed APKs keep doing that, so the route drops an `interior_request` notice for a
 * recipient who already holds an UNREAD one with the same type, title and message. Nothing else
 * is ever deduped: two separate inquiries can share wording.
 */
const { users, existing, batchSets, pushed } = vi.hoisted(() => ({
  users: {} as Record<string, { role: string; archived?: boolean }>,
  existing: [] as Array<Record<string, unknown>>,
  batchSets: [] as Array<Record<string, unknown>>,
  pushed: [] as string[][],
}));

vi.mock('firebase-admin/app', () => ({
  getApps: vi.fn(() => []),
  initializeApp: vi.fn(() => ({ name: '[DEFAULT]' })),
}));

vi.mock('firebase-admin/auth', () => ({
  getAuth: vi.fn(() => ({ verifyIdToken: vi.fn(async (token: string) => ({ uid: token })) })),
}));

vi.mock('@/lib/serverPush', () => ({
  pushToUids: vi.fn(async (_app: unknown, uids: string[]) => {
    pushed.push(uids);
  }),
}));

type Filter = [string, unknown];
const notificationsQuery = (filters: Filter[]) => ({
  where: (field: string, _op: string, value: unknown) => notificationsQuery([...filters, [field, value]]),
  get: async () => ({
    docs: existing
      .filter((n) => filters.every(([f, v]) => n[f] === v))
      .map((n, i) => ({ id: `existing-${i}`, data: () => n })),
  }),
});

vi.mock('firebase-admin/firestore', () => ({
  getFirestore: vi.fn(() => ({
    collection: (name: string) => {
      if (name === 'users') {
        return {
          doc: (id: string) => ({ get: async () => ({ exists: !!users[id], data: () => users[id] }) }),
          where: (_f: string, _op: string, roles: string[]) => ({
            get: async () => ({
              docs: Object.entries(users)
                .filter(([, u]) => roles.includes(u.role))
                .map(([id, u]) => ({ id, data: () => u })),
            }),
          }),
        };
      }
      if (name === 'notifications') {
        return { doc: () => ({ id: `notif-${batchSets.length}` }), ...notificationsQuery([]) };
      }
      throw new Error(`Unexpected collection: ${name}`);
    },
    batch: () => ({
      set: (_ref: unknown, data: Record<string, unknown>) => batchSets.push(data),
      commit: async () => undefined,
    }),
  })),
  FieldValue: { serverTimestamp: () => 'MOCK_TIMESTAMP' },
}));

import { POST } from '@/app/api/notify-role/route';

const INTERIOR = {
  type: 'interior_request',
  title: 'New Interior Request',
  message: 'A customer submitted an interior design for Le Top House.',
};

function post(notification: Record<string, unknown>, caller = 'customer-1') {
  return POST(
    new Request('http://localhost/api/notify-role', {
      method: 'POST',
      headers: { 'content-type': 'application/json', Authorization: `Bearer ${caller}` },
      body: JSON.stringify({ roles: ['director'], notification }),
    })
  );
}

const recipients = () => batchSets.map((n) => n.uid);

describe('/api/notify-role — one interior-request notice per unread duplicate', () => {
  beforeEach(() => {
    batchSets.length = 0;
    existing.length = 0;
    pushed.length = 0;
    Object.keys(users).forEach((k) => delete users[k]);
    users['customer-1'] = { role: 'client' };
    users['director-1'] = { role: 'director' };
    users['director-2'] = { role: 'director' };
    users['customer-2'] = { role: 'client' };
  });

  it('skips a director who already has the same notice unread, and does not push to them', async () => {
    existing.push({ ...INTERIOR, uid: 'director-1', read: false, senderUid: 'customer-1' });
    const res = await post(INTERIOR);
    expect(res.status).toBe(200);
    expect(recipients()).toEqual(['director-2']);
    expect(pushed).toEqual([['director-2']]);
  });

  it('a notice the director already READ does not suppress a new one', async () => {
    existing.push({ ...INTERIOR, uid: 'director-1', read: true, senderUid: 'customer-1' });
    await post(INTERIOR);
    expect(recipients()).toEqual(['director-1', 'director-2']);
  });

  it('a different message (another property) is not a duplicate', async () => {
    existing.push({ ...INTERIOR, uid: 'director-1', read: false });
    await post({ ...INTERIOR, message: 'A customer submitted an interior design for Tierra Vista.' });
    expect(recipients()).toEqual(['director-1', 'director-2']);
  });

  it("another customer's identical notice never suppresses this one (security review)", async () => {
    existing.push({ ...INTERIOR, uid: 'director-1', read: false, senderUid: 'customer-2' });
    await post(INTERIOR, 'customer-1');
    expect(recipients()).toEqual(['director-1', 'director-2']);
  });

  it('an old notice with no sender recorded does not suppress (written before this change)', async () => {
    existing.push({ ...INTERIOR, uid: 'director-1', read: false });
    await post(INTERIOR);
    expect(recipients()).toEqual(['director-1', 'director-2']);
  });

  it('a deduped-type notice records who sent it, so the next one can be matched', async () => {
    await post(INTERIOR);
    expect(batchSets.every((n) => n.senderUid === 'customer-1')).toBe(true);
  });

  it('other notification types are never deduped', async () => {
    users['broker-1'] = { role: 'broker' };
    const inquiry = { type: 'inquiry', title: 'New Inquiry', message: 'A customer sent an inquiry.' };
    existing.push({ ...inquiry, uid: 'broker-1', read: false });
    await POST(
      new Request('http://localhost/api/notify-role', {
        method: 'POST',
        headers: { 'content-type': 'application/json', Authorization: 'Bearer customer-1' },
        body: JSON.stringify({ roles: ['broker'], notification: inquiry }),
      })
    );
    // The Director is added to a customer's inquiry since M1; the broker still gets the duplicate.
    expect(recipients()).toContain('broker-1');
  });
});
