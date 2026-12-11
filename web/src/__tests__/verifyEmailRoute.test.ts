import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

/** `/api/verify-email` (team QA 2026-10-25): Philview's own verification email, for the caller's own address. */
const state = vi.hoisted(() => ({
  users: {} as Record<string, { email?: string; emailVerified?: boolean }>,
  emails: [] as Array<Record<string, unknown>>,
  limited: false,
}));

vi.mock('firebase-admin/app', () => ({ getApps: () => [{}], initializeApp: () => ({}) }));
vi.mock('firebase-admin/auth', () => ({
  getAuth: () => ({
    verifyIdToken: async (token: string) => {
      if (!state.users[token]) throw new Error('bad token');
      return { uid: token };
    },
    getUser: async (uid: string) => state.users[uid],
    generateEmailVerificationLink: async (email: string) =>
      `https://philview-f38b8.firebaseapp.com/__/auth/action?mode=verifyEmail&oobCode=code-for-${encodeURIComponent(email)}`,
  }),
}));
vi.mock('firebase-admin/firestore', () => ({
  getFirestore: () => ({ collection: () => ({ doc: () => ({ get: async () => ({ data: () => ({ name: 'Cora' }) }) }) }) }),
}));
vi.mock('@/lib/rateLimit', () => ({
  RATE_LIMIT_ENFORCE: true,
  checkRateLimit: async () => ({ limited: state.limited, retryAfterSeconds: 60 }),
}));
vi.mock('resend', () => ({
  Resend: function Resend() {
    return { emails: { send: async (message: Record<string, unknown>) => (state.emails.push(message), { error: null }) } };
  },
}));

import { POST } from '@/app/api/verify-email/route';

const call = (token?: string) =>
  POST(new Request('https://philview.org/api/verify-email', { method: 'POST', headers: token ? { Authorization: `Bearer ${token}` } : {} }));

beforeEach(() => {
  vi.stubEnv('RESEND_API_KEY', 're_test');
  state.users = { c1: { email: 'cora@gmail.com', emailVerified: false }, v1: { email: 'done@gmail.com', emailVerified: true } };
  state.emails = [];
  state.limited = false;
});
afterEach(() => vi.unstubAllEnvs());

describe('/api/verify-email', () => {
  it("sends the caller's own address a link to Philview's page, code in the fragment", async () => {
    const res = await call('c1');
    expect(res.status).toBe(200);
    expect(state.emails).toHaveLength(1);
    expect(state.emails[0].to).toBe('cora@gmail.com');
    expect(String(state.emails[0].html)).toContain('https://philview.org/verify-email#oobCode=code-for-cora%40gmail.com');
    expect(String(state.emails[0].html)).not.toContain('firebaseapp.com');
  });

  it('needs a valid sign-in', async () => {
    expect((await call()).status).toBe(401);
    expect((await call('nobody')).status).toBe(401);
    expect(state.emails).toHaveLength(0);
  });

  it('sends nothing to an address already verified', async () => {
    const res = await call('v1');
    expect(await res.json()).toEqual({ ok: true, alreadyVerified: true });
    expect(state.emails).toHaveLength(0);
  });

  it('is rate limited, and answers 503 without a mail key so the client falls back', async () => {
    state.limited = true;
    expect((await call('c1')).status).toBe(429);
    vi.stubEnv('RESEND_API_KEY', '');
    expect((await call('c1')).status).toBe(503);
  });
});
