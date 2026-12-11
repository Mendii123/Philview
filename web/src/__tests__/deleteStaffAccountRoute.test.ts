import { describe, it, expect, vi, beforeEach } from 'vitest';

/**
 * /api/delete-staff-account when the staff record has no sign-in account behind it (QA 2026-10-18:
 * "Paulo", an archived broker record from before staff accounts were made on the server, could not
 * be deleted). Any other Auth error must still stop the delete before the record goes.
 */
const state = vi.hoisted(() => ({ deleteUserError: null as null | { code: string }, deletedDocs: [] as string[] }));

vi.mock('firebase-admin/app', () => ({ getApps: () => [{}], initializeApp: () => ({}) }));
vi.mock('firebase-admin/auth', () => ({
  getAuth: () => ({
    verifyIdToken: async () => ({ uid: 'director-1' }),
    deleteUser: async () => {
      if (state.deleteUserError) throw state.deleteUserError;
    },
  }),
}));
vi.mock('firebase-admin/firestore', () => ({
  getFirestore: () => ({
    collection: (name: string) => ({
      doc: (id: string) => ({
        get: async () => ({
          exists: true,
          data: () => (id === 'director-1' ? { role: 'director' } : { role: 'broker', archived: true }),
        }),
        delete: async () => {
          // Only the users record is asserted; the saved personal inbox is removed too, best-effort.
          if (name === 'users') state.deletedDocs.push(id);
        },
      }),
    }),
  }),
}));
vi.mock('@/lib/cloudflareEmailRouting', () => ({ getEmailRoutingConfig: () => null }));
vi.mock('@/lib/rateLimit', () => ({ RATE_LIMIT_ENFORCE: true, checkRateLimit: async () => ({ limited: false, retryAfterSeconds: 0 }) }));
const password = vi.hoisted(() => ({ matches: true }));
vi.mock('@/lib/passwordCheckServer', () => ({ passwordMatches: async () => password.matches }));

import { POST } from '@/app/api/delete-staff-account/route';

const call = () =>
  POST(new Request('http://localhost/api/delete-staff-account', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ idToken: 't', targetUid: 'paulo-doc', password: 'secret' }),
  }));

beforeEach(() => {
  state.deleteUserError = null;
  state.deletedDocs = [];
  password.matches = true;
});

describe('/api/delete-staff-account', () => {
  it('deletes nothing on a wrong password (QG-10: the dialog is not the only check)', async () => {
    password.matches = false;
    const res = await call();
    expect(res.status).toBe(403);
    expect(state.deletedDocs).toEqual([]);
  });

  it('deletes a record whose sign-in account does not exist', async () => {
    state.deleteUserError = { code: 'auth/user-not-found' };
    const res = await call();
    expect(res.status).toBe(200);
    expect(state.deletedDocs).toEqual(['paulo-doc']);
  });

  it('keeps the record when Auth fails for any other reason', async () => {
    state.deleteUserError = { code: 'auth/internal-error' };
    const res = await call();
    expect(res.status).toBe(500);
    expect(state.deletedDocs).toEqual([]);
  });

  it('deletes both when the account exists', async () => {
    const res = await call();
    expect(res.status).toBe(200);
    expect(state.deletedDocs).toEqual(['paulo-doc']);
  });
});
