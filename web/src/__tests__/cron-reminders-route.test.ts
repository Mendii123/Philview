import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const { store, writes, pushes } = vi.hoisted(() => ({
  store: {
    appointments: [] as Array<Record<string, unknown>>,
    marketingEvents: [] as Array<Record<string, unknown>>,
    users: {} as Record<string, { role: string; archived?: boolean }>,
    accountBalances: [] as Array<{ id: string; customerId: string; monthlyDue: number; nextPaymentDate: Date }>,
  },
  writes: [] as Array<Record<string, unknown>>,
  pushes: [] as Array<{ uids: string[]; notification: Record<string, unknown> }>,
}));

vi.mock('firebase-admin/app', () => ({
  getApps: vi.fn(() => []),
  initializeApp: vi.fn(() => ({ name: '[DEFAULT]' })),
}));

vi.mock('firebase-admin/firestore', () => ({
  FieldValue: { serverTimestamp: () => 'SERVER_TS' },
  getFirestore: vi.fn(() => ({
    collection: (name: string) => {
      if (name === 'appointments') {
        return {
          where: (_f: string, _op: string, date: string) => ({
            get: async () => ({
              docs: store.appointments
                .filter((a) => a.date === date)
                .map((a) => ({ id: a.id as string, data: () => a })),
            }),
          }),
        };
      }
      if (name === 'marketingEvents') {
        const range = { from: '', to: '' };
        const q = {
          where: (_f: string, op: string, value: string) => {
            if (op === '>=') range.from = value;
            if (op === '<') range.to = value;
            return q;
          },
          get: async () => ({
            docs: store.marketingEvents
              .filter((e) => (e.startAt as string) >= range.from && (e.startAt as string) < range.to)
              .map((e) => ({ id: e.id as string, data: () => e })),
          }),
        };
        return q;
      }
      if (name === 'users') {
        return {
          doc: (id: string) => ({
            get: async () => ({ exists: !!store.users[id], data: () => store.users[id] }),
          }),
          where: (_f: string, _op: string, roles: string[]) => ({
            get: async () => ({
              docs: Object.entries(store.users)
                .filter(([, u]) => roles.includes(u.role))
                .map(([id, u]) => ({ id, data: () => u })),
            }),
          }),
        };
      }
      if (name === 'accountBalances') {
        const range = { from: new Date(0), to: new Date(0) };
        const q = {
          where: (_f: string, op: string, value: Date) => {
            if (op === '>=') range.from = value;
            if (op === '<') range.to = value;
            return q;
          },
          get: async () => ({
            docs: store.accountBalances
              .filter((b) => b.nextPaymentDate >= range.from && b.nextPaymentDate < range.to)
              .map((b) => ({ id: b.id, data: () => b })),
          }),
        };
        return q;
      }
      if (name === 'notifications') {
        return { doc: () => ({ id: `n-${writes.length}` }) };
      }
      throw new Error(`unexpected collection ${name}`);
    },
    batch: () => ({
      set: (_ref: unknown, data: Record<string, unknown>) => writes.push(data),
      commit: async () => {},
    }),
  })),
}));

vi.mock('@/lib/serverPush', () => ({
  pushToUids: vi.fn(async (_app: unknown, uids: string[], notification: Record<string, unknown>) => {
    pushes.push({ uids, notification });
  }),
}));

import { POST } from '@/app/api/cron/reminders/route';

const SECRET = 'test-cron-secret';
const call = (opts: { secret?: string; query?: string } = {}) =>
  POST(
    new Request(`https://philview.org/api/cron/reminders${opts.query ?? ''}`, {
      method: 'POST',
      headers: opts.secret === undefined ? {} : { 'x-cron-secret': opts.secret },
    }),
  );

beforeEach(() => {
  vi.stubEnv('CRON_SECRET', SECRET);
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-10-01T01:20:00.000Z')); // 09:20 Manila -> window 09:00-10:00 on 2 Oct
  store.appointments = [
    { id: 'a1', date: '2026-10-02', time: '09:30', status: 'Confirmed', department: 'broker', userId: 'cust-1', clientName: 'Ana', propertyName: 'Le Top House', type: 'Site Visit' },
    { id: 'a2', date: '2026-10-02', time: '15:00', status: 'Confirmed', department: 'broker', userId: 'cust-1' },
  ];
  store.marketingEvents = [
    { id: 'e1', title: 'Walk-through', type: 'Venue Consultation', status: 'Confirmed', startAt: '2026-10-02T01:45:00.000Z' },
  ];
  store.users = {
    'cust-1': { role: 'client' },
    'broker-1': { role: 'broker' },
    'broker-2': { role: 'broker', archived: true },
    'mkt-1': { role: 'marketing' },
  };
  store.accountBalances = [];
  writes.length = 0;
  pushes.length = 0;
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

describe('POST /api/cron/reminders', () => {
  it('refuses when no secret is configured (fails closed)', async () => {
    vi.stubEnv('CRON_SECRET', '');
    expect((await call({ secret: '' })).status).toBe(503);
    expect(writes).toEqual([]);
  });

  it('refuses a missing or wrong secret', async () => {
    expect((await call()).status).toBe(401);
    expect((await call({ secret: 'nope' })).status).toBe(401);
    expect(writes).toEqual([]);
  });

  it('dry run lists what it would send and writes nothing', async () => {
    const res = await call({ secret: SECRET, query: '?dryRun=1' });
    const body = await res.json();
    expect(res.status).toBe(200);
    expect(body.dryRun).toBe(true);
    expect(body.window).toEqual({ start: '2026-10-02T01:00:00.000Z', end: '2026-10-02T02:00:00.000Z' });
    expect(body.reminders.map((r: { notification: { relatedId: string } }) => r.notification.relatedId)).toEqual(['a1', 'a1', 'e1']);
    expect(writes).toEqual([]);
    expect(pushes).toEqual([]);
  });

  it('writes one notification per recipient, skips archived staff, and pushes to the same people', async () => {
    const body = await (await call({ secret: SECRET })).json();
    expect(body.sent).toBe(3);
    expect(writes.map((w) => [w.uid, w.relatedId, w.read])).toEqual([
      ['cust-1', 'a1', false],
      ['broker-1', 'a1', false],
      ['mkt-1', 'e1', false],
    ]);
    expect(pushes.map((p) => p.uids)).toEqual([['cust-1'], ['broker-1'], ['mkt-1']]);
  });

  it('never reminds a customer uid that is not a client or is archived', async () => {
    store.users['cust-1'] = { role: 'client', archived: true };
    const body = await (await call({ secret: SECRET })).json();
    expect(writes.map((w) => w.uid)).toEqual(['broker-1', 'mkt-1']);
    expect(body.sent).toBe(2);
  });

  it('reminds a customer of an installment due tomorrow, once, in the 09:00 run', async () => {
    store.appointments = [];
    store.marketingEvents = [];
    store.accountBalances = [
      { id: 'cust-1', customerId: 'cust-1', monthlyDue: 12500, nextPaymentDate: new Date('2026-10-01T16:00:00.000Z') }, // 2 Oct 00:00 Manila
      { id: 'cust-2', customerId: 'cust-2', monthlyDue: 9000, nextPaymentDate: new Date('2026-10-02T16:00:00.000Z') }, // 3 Oct: not tomorrow
    ];
    const body = await (await call({ secret: SECRET, query: '?dryRun=1' })).json();
    expect(body.reminders).toEqual([
      expect.objectContaining({
        recipients: { uids: ['cust-1'] },
        notification: expect.objectContaining({ type: 'payment_reminder', title: 'Payment due tomorrow', relatedId: 'payment-cust-1-2026-10-02' }),
      }),
      // And one summary for the accountant (mock defense M1).
      expect.objectContaining({
        recipients: { roles: ['accountant'] },
        notification: expect.objectContaining({
          title: 'Installments due tomorrow',
          message: '1 customer has an installment due tomorrow (2026-10-02). See Customers for their balances.',
        }),
      }),
    ]);

    vi.setSystemTime(new Date('2026-10-01T02:20:00.000Z')); // the 10:00 run: no payment reminders
    expect((await (await call({ secret: SECRET, query: '?dryRun=1' })).json()).reminders).toEqual([]);
  });
});
