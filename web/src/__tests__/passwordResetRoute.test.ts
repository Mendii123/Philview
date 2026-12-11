import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

/**
 * `/api/password-reset`: Philview's own reset email, to the personal inbox for staff, and never a
 * hint about whether an account exists.
 */
const state = vi.hoisted(() => ({
  users: {} as Record<string, { uid: string }>,
  profiles: {} as Record<string, Record<string, unknown>>,
  forwards: {} as Record<string, Record<string, unknown>>,
  emails: [] as Array<Record<string, unknown>>,
  emailError: null as null | { message: string },
  limited: false,
  linkFor: [] as string[],
}));

vi.mock('firebase-admin/app', () => ({ getApps: () => [{}], initializeApp: () => ({}) }));
vi.mock('firebase-admin/auth', () => ({
  getAuth: () => ({
    getUserByEmail: async (email: string) => {
      const user = state.users[email];
      if (!user) throw Object.assign(new Error('no user'), { code: 'auth/user-not-found' });
      return user;
    },
    generatePasswordResetLink: async (email: string, settings: { url: string }) => {
      state.linkFor.push(email);
      return `https://philview-f38b8.firebaseapp.com/__/auth/action?mode=resetPassword&oobCode=x&continueUrl=${encodeURIComponent(settings.url)}`;
    },
  }),
}));
vi.mock('firebase-admin/firestore', () => ({
  getFirestore: () => ({
    collection: (name: string) => ({
      doc: (id: string) => ({
        get: async () => ({ data: () => (name === 'users' ? state.profiles[id] : state.forwards[id]) }),
      }),
    }),
  }),
}));
vi.mock('@/lib/rateLimit', () => ({
  RATE_LIMIT_ENFORCE: true,
  getClientIp: () => '203.0.113.9',
  checkRateLimit: async () => ({ limited: state.limited, retryAfterSeconds: 60 }),
}));
vi.mock('resend', () => ({
  Resend: function Resend() {
    return {
      emails: {
        send: async (message: Record<string, unknown>) => {
          state.emails.push(message);
          return { error: state.emailError };
        },
      },
    };
  },
}));

import { POST } from '@/app/api/password-reset/route';

const call = (body: unknown) =>
  POST(new Request('https://philview.org/api/password-reset', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }));

beforeEach(() => {
  vi.stubEnv('RESEND_API_KEY', 're_test');
  state.users = {
    'broker@philview.org': { uid: 'b1' },
    'customer@gmail.com': { uid: 'c1' },
    'gone@philview.org': { uid: 'g1' },
  };
  state.profiles = { b1: { name: 'Bea', role: 'broker' }, c1: { name: 'Cora', role: 'client' }, g1: { archived: true } };
  state.forwards = { b1: { forwardTo: 'bea.personal@gmail.com' } };
  state.emails = [];
  state.emailError = null;
  state.limited = false;
  state.linkFor = [];
});
afterEach(() => vi.unstubAllEnvs());

describe('/api/password-reset', () => {
  it("a staff account's link goes to the personal inbox, made for the account's own email", async () => {
    expect(await (await call({ email: ' Broker@Philview.org ' })).json()).toEqual({ ok: true });
    expect(state.linkFor).toEqual(['broker@philview.org']);
    expect(state.emails[0]).toMatchObject({ to: 'bea.personal@gmail.com', from: 'Philview <security@philview.org>', subject: 'Reset your Philview password' });
    expect(String(state.emails[0].text)).toContain('Hi Bea,');
    // Philview's own reset page (QA 2026-10-19), naming the account the inbox is receiving it for.
    expect(String(state.emails[0].text)).toContain('https://philview.org/reset-password#oobCode=x&account=Broker');
    expect(String(state.emails[0].text)).toContain('This link is for your Broker account broker@philview.org.');
  });

  it("a customer's link goes to their own email", async () => {
    await call({ email: 'customer@gmail.com' });
    expect(state.emails[0].to).toBe('customer@gmail.com');
  });

  it('never tells the caller whether an account exists, and sends nothing for none or an archived one', async () => {
    for (const email of ['nobody@gmail.com', 'gone@philview.org']) {
      const res = await call({ email });
      expect(res.status).toBe(200);
      expect(await res.json()).toEqual({ ok: true });
    }
    expect(state.emails).toEqual([]);
  });

  it('refuses a malformed email, and is rate-limited', async () => {
    expect((await call({ email: 'not-an-email' })).status).toBe(400);
    state.limited = true;
    expect((await call({ email: 'customer@gmail.com' })).status).toBe(429);
    expect(state.emails).toEqual([]);
  });

  it('without a mail key answers 503, so the browser falls back to Firebase', async () => {
    vi.stubEnv('RESEND_API_KEY', '');
    expect((await call({ email: 'customer@gmail.com' })).status).toBe(503);
  });

  it('a failed send is reported, not swallowed', async () => {
    state.emailError = { message: 'boom' };
    expect((await call({ email: 'customer@gmail.com' })).status).toBe(502);
  });
});
