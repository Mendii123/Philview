import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const { state } = vi.hoisted(() => ({
  state: {
    token: {} as Record<string, unknown>,
    users: {} as Record<string, Record<string, unknown>>,
    forwards: {} as Record<string, Record<string, unknown>>,
    inboxes: {} as Record<string, Record<string, unknown>>,
    pending: undefined as Record<string, unknown> | undefined,
    claims: {} as Record<string, unknown>,
    setClaims: [] as Array<Record<string, unknown>>,
    emails: [] as Array<Record<string, unknown>>,
    emailError: null as null | { message: string },
    limited: false,
  },
}));

vi.mock('firebase-admin/app', () => ({ getApps: vi.fn(() => []), initializeApp: vi.fn(() => ({})) }));
vi.mock('firebase-admin/auth', () => ({
  getAuth: vi.fn(() => ({
    verifyIdToken: vi.fn(async (t: string) => {
      if (t !== 'good') throw new Error('bad token');
      return state.token;
    }),
    getUser: vi.fn(async () => ({ customClaims: state.claims })),
    setCustomUserClaims: vi.fn(async (_uid: string, claims: Record<string, unknown>) => {
      state.setClaims.push(claims);
    }),
  })),
}));
vi.mock('firebase-admin/firestore', () => ({
  FieldValue: { serverTimestamp: () => 'TS' },
  getFirestore: vi.fn(() => ({
    collection: (name: string) => ({
      doc: (id: string) =>
        name === 'users'
          ? { get: async () => ({ exists: !!state.users[id], data: () => state.users[id] }) }
          : name === 'staffMailForwards'
          ? { get: async () => ({ exists: !!state.forwards[id], data: () => state.forwards[id] }) }
          : name === 'staffPersonalInboxes'
          ? { get: async () => ({ exists: !!state.inboxes[id], data: () => state.inboxes[id] }) }
          : {
              get: async () => ({ exists: !!state.pending, data: () => state.pending }),
              set: async (data: Record<string, unknown>) => {
                state.pending = data;
              },
              update: async (data: Record<string, unknown>) => {
                state.pending = { ...state.pending, ...data };
              },
              delete: async () => {
                state.pending = undefined;
              },
            },
    }),
  })),
}));
vi.mock('@/lib/rateLimit', () => ({
  RATE_LIMIT_ENFORCE: true,
  checkRateLimit: vi.fn(async () => ({ limited: state.limited, count: 1, limit: 5, retryAfterSeconds: 60 })),
}));
vi.mock('resend', () => ({
  Resend: function Resend() {
    return {
      emails: {
        send: vi.fn(async (message: Record<string, unknown>) => {
          state.emails.push(message);
          return { error: state.emailError };
        }),
      },
    };
  },
}));

import { POST as send } from '@/app/api/staff-2fa/send/route';
import { POST as verify } from '@/app/api/staff-2fa/verify/route';
import { hashSecondFactorCode } from '@/lib/staffSecondFactorServer';

const req = (path: string, body?: unknown, token = 'good') =>
  new Request(`https://philview.org${path}`, {
    method: 'POST',
    headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });

beforeEach(() => {
  vi.stubEnv('RESEND_API_KEY', 're_test');
  state.token = { uid: 'acc-1', email: 'accountant@gmail.com', auth_time: 100, sf_required: true };
  state.users = { 'acc-1': { role: 'accountant', name: 'Acc' } };
  state.forwards = {};
  state.inboxes = {};
  state.pending = undefined;
  state.claims = { role: 'accountant', sf_required: true };
  state.setClaims = [];
  state.emails = [];
  state.emailError = null;
  state.limited = false;
});
afterEach(() => vi.unstubAllEnvs());

describe('POST /api/staff-2fa/send', () => {
  it('rejects a missing or bad token', async () => {
    expect((await send(req('/api/staff-2fa/send', undefined, ''))).status).toBe(401);
    expect((await send(req('/api/staff-2fa/send', undefined, 'bad'))).status).toBe(401);
  });

  it('sends nothing to an account with no requirement (every account while the switch is off)', async () => {
    state.token = { uid: 'acc-1', email: 'accountant@gmail.com', auth_time: 100 };
    expect(await (await send(req('/api/staff-2fa/send'))).json()).toEqual({ required: false });
    expect(state.emails).toEqual([]);
  });

  it('sends nothing to a customer or a demo account even if a claim says otherwise', async () => {
    state.users['acc-1'] = { role: 'client' };
    expect(await (await send(req('/api/staff-2fa/send'))).json()).toEqual({ required: false });
    state.users['acc-1'] = { role: 'accountant' };
    state.token = { ...state.token, email: 'demo+accountant@philview.local' };
    expect(await (await send(req('/api/staff-2fa/send'))).json()).toEqual({ required: false });
    expect(state.emails).toEqual([]);
  });

  it('emails a 6-digit code, stores only its hash, bound to this sign-in', async () => {
    const body = await (await send(req('/api/staff-2fa/send'))).json();
    expect(body).toEqual({ required: true, sentTo: 'a********t@gmail.com' });
    expect(state.emails).toHaveLength(1);
    expect(state.emails[0].to).toBe('accountant@gmail.com');
    expect(state.emails[0].from).toBe('Philview <security@philview.org>');
    const code = /(\d{6})/.exec(String(state.emails[0].text))![1];
    expect(state.pending?.codeHash).toBe(hashSecondFactorCode('acc-1', code));
    expect(JSON.stringify(state.pending)).not.toContain(code);
    expect(state.pending?.authTime).toBe(100);
    expect(state.pending?.attempts).toBe(0);
  });

  // 2026-10-01: a code sent to an unconfirmed @philview.org address bounced, and Resend then
  // suppressed that address, so every later code vanished. Codes go to the personal inbox.
  it('sends to the personal inbox a work address forwards to, never to the work address', async () => {
    state.token = { ...state.token, email: 'broker@philview.org' };
    state.forwards['acc-1'] = { address: 'broker@philview.org', forwardTo: 'broker.personal@gmail.com' };
    const body = await (await send(req('/api/staff-2fa/send'))).json();
    expect(state.emails[0].to).toBe('broker.personal@gmail.com');
    expect(body.sentTo).toBe('b*************l@gmail.com');
    expect(JSON.stringify(body)).not.toContain('broker.personal@gmail.com');
  });

  // Mock defense 2026-10-21: forwarding failed for new accounts, so codes went to @philview.org and bounced.
  it('with no forwarding set up, sends to the personal inbox saved when the account was created', async () => {
    state.token = { ...state.token, email: 'ernest@philview.org' };
    state.inboxes['acc-1'] = { email: 'ernest.personal@gmail.com' };
    await send(req('/api/staff-2fa/send'));
    expect(state.emails[0].to).toBe('ernest.personal@gmail.com');
  });

  // 2026-10-01: the code screen re-sent on every re-render and refresh, flooding the inbox.
  it('sends ONE code per sign-in: asking again emails nothing until Resend is pressed', async () => {
    await send(req('/api/staff-2fa/send'));
    const again = await (await send(req('/api/staff-2fa/send'))).json();
    expect(again).toEqual({ required: true, sentTo: 'a********t@gmail.com', alreadySent: true });
    expect(state.emails).toHaveLength(1);
  });

  it('Resend sends a new code, but not twice within 30 seconds', async () => {
    vi.useFakeTimers({ now: new Date('2026-10-01T12:00:00Z') });
    try {
      await send(req('/api/staff-2fa/send'));
      const tooSoon = await send(req('/api/staff-2fa/send', { resend: true }));
      expect(tooSoon.status).toBe(429);
      expect((await tooSoon.json()).error).toMatch(/Wait 30 seconds/);
      expect(state.emails).toHaveLength(1);

      vi.setSystemTime(new Date('2026-10-01T12:00:31Z'));
      const firstHash = state.pending?.codeHash;
      expect((await send(req('/api/staff-2fa/send', { resend: true }))).status).toBe(200);
      expect(state.emails).toHaveLength(2);
      // The new code replaces the old one.
      expect(state.pending?.codeHash).not.toBe(firstHash);
    } finally {
      vi.useRealTimers();
    }
  });

  it('a NEW sign-in gets its own code without pressing Resend', async () => {
    await send(req('/api/staff-2fa/send'));
    state.token = { ...state.token, auth_time: 200 };
    await send(req('/api/staff-2fa/send'));
    expect(state.emails).toHaveLength(2);
  });

  it('the code is in the email body, never the subject (subjects show on lock screens)', async () => {
    await send(req('/api/staff-2fa/send'));
    const code = /(\d{6})/.exec(String(state.emails[0].text))![1];
    expect(String(state.emails[0].subject)).not.toContain(code);
    expect(String(state.emails[0].html)).toContain(code);
  });

  it('says so, and stores nothing usable, when email is not configured or fails', async () => {
    vi.stubEnv('RESEND_API_KEY', '');
    expect((await send(req('/api/staff-2fa/send'))).status).toBe(503);
    vi.stubEnv('RESEND_API_KEY', 're_test');
    state.emailError = { message: 'domain not verified' };
    expect((await send(req('/api/staff-2fa/send'))).status).toBe(502);
  });

  it('rate-limits sends', async () => {
    state.limited = true;
    expect((await send(req('/api/staff-2fa/send'))).status).toBe(429);
    expect(state.emails).toEqual([]);
  });

  it('refuses an archived account', async () => {
    state.users['acc-1'] = { role: 'accountant', archived: true };
    expect((await send(req('/api/staff-2fa/send'))).status).toBe(403);
  });
});

describe('POST /api/staff-2fa/verify', () => {
  const issue = (code: string, over: Record<string, unknown> = {}) => {
    state.pending = {
      codeHash: hashSecondFactorCode('acc-1', code),
      authTime: 100,
      expiresAt: Date.now() + 60_000,
      attempts: 0,
      ...over,
    };
  };

  it('accepts the right code once: marks THIS sign-in, keeps the other claims, deletes the code', async () => {
    issue('123456');
    const res = await verify(req('/api/staff-2fa/verify', { code: '123456' }));
    expect(await res.json()).toEqual({ ok: true });
    expect(state.setClaims).toEqual([{ role: 'accountant', sf_required: true, sf_auth_time: 100 }]);
    expect(state.pending).toBeUndefined();
    expect((await verify(req('/api/staff-2fa/verify', { code: '123456' }))).status).toBe(400);
  });

  it('counts wrong codes and kills the code at the fifth', async () => {
    issue('123456');
    for (let left = 4; left >= 1; left--) {
      const res = await verify(req('/api/staff-2fa/verify', { code: '000000' }));
      expect(res.status).toBe(400);
      expect((await res.json()).attemptsLeft).toBe(left);
    }
    expect((await verify(req('/api/staff-2fa/verify', { code: '000000' }))).status).toBe(429);
    expect(state.pending).toBeUndefined();
    expect(state.setClaims).toEqual([]);
  });

  it('refuses an expired code, and a code issued for an earlier sign-in', async () => {
    issue('123456', { expiresAt: Date.now() - 1 });
    expect((await verify(req('/api/staff-2fa/verify', { code: '123456' }))).status).toBe(400);
    issue('123456', { authTime: 99 });
    expect((await verify(req('/api/staff-2fa/verify', { code: '123456' }))).status).toBe(400);
    expect(state.setClaims).toEqual([]);
  });

  it('rejects anything that is not six digits without touching the stored code', async () => {
    issue('123456');
    for (const code of ['12345', '1234567', 'abcdef', '', 123456]) {
      expect((await verify(req('/api/staff-2fa/verify', { code }))).status).toBe(400);
    }
    expect(state.pending?.attempts).toBe(0);
  });
});
