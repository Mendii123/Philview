import { describe, it, expect, beforeAll, vi } from 'vitest';
import type { Firestore } from 'firebase-admin/firestore';

// Real integration test against the Firestore emulator (FIRESTORE_EMULATOR_HOST), not a mocked
// unit test — it exercises the actual runTransaction race-safety and 404/403 enumeration fix
// added for B11, which a fully-mocked firestore module can't verify.
// Skipped by default (including in plain `npm run test`) since it needs the emulator running.
// Run via: firebase emulators:exec --only firestore "npx vitest run src/__tests__/respond-quotation-route.test.ts"
const hasEmulator = !!process.env.FIRESTORE_EMULATOR_HOST;

vi.mock('firebase-admin/auth', () => ({
  getAuth: vi.fn(() => ({
    verifyIdToken: vi.fn(async (token: string) => ({ uid: token })),
  })),
}));

describe.skipIf(!hasEmulator)('respond-quotation route — Firestore emulator integration (B11)', () => {
  let db: Firestore;
  let POST: typeof import('@/app/api/respond-quotation/route').POST;

  beforeAll(async () => {
    const { getApps, initializeApp } = await import('firebase-admin/app');
    const { getFirestore } = await import('firebase-admin/firestore');
    const app = getApps().length > 0 ? getApps()[0]! : initializeApp({ projectId: 'demo-philview-rules-test' });
    db = getFirestore(app);
    ({ POST } = await import('@/app/api/respond-quotation/route'));
    // 30s: hooks default to 10s, not the 5s tests get. Two dynamic imports over a
    // cold gRPC connection — the next thing to time out on a slow runner once the
    // tests themselves were raised.
  }, 30_000);

  const makeRequest = (body: Record<string, unknown>) =>
    new Request('http://localhost/api/respond-quotation', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });

  describe('double-response race (B11)', () => {
    it('only applies one status change when accept/decline race for the same quotation', async () => {
      const quotationId = 'race-quotation-1';
      const customerId = 'race-customer-1';
      await db.doc(`quotations/${quotationId}`).set({
        customerId,
        createdBy: 'accountant-1',
        status: 'sent',
        validUntil: new Date(Date.now() + 86400000).toISOString(),
      });

      const [resA, resB] = await Promise.all([
        POST(makeRequest({ idToken: customerId, quotationId, status: 'accepted' })),
        POST(makeRequest({ idToken: customerId, quotationId, status: 'declined' })),
      ]);

      const statuses = [resA.status, resB.status].sort();
      expect(statuses).toEqual([200, 409]);

      const finalSnap = await db.doc(`quotations/${quotationId}`).get();
      expect(['accepted', 'declined']).toContain(finalSnap.data()?.status);
      // 30s, not the 5s default: this fires two concurrent runTransaction calls at the
      // emulator on purpose, so one of them is *expected* to abort and retry. Under the
      // full suite's parallel load that retry alone can exceed 5s — it timed out here
      // while passing when this file ran on its own. A CI runner is slower than a dev
      // machine, so the default would make this permanently flaky rather than occasionally.
    }, 30_000);
  });

  describe('one buyer per house (2026-10-25)', () => {
    it('refuses to accept a quotation on a house another customer reserved, but allows declining', async () => {
      const base = { customerId: 'late-buyer', createdBy: 'accountant-1', status: 'sent', propertyId: 'held-house', validUntil: new Date(Date.now() + 86400000).toISOString() };
      await db.doc('transactions/held-house-reservation').set({ customerId: 'first-buyer', propertyId: 'held-house', type: 'reservation', amount: 50_000 });
      await db.doc('quotations/late-quote-1').set(base);
      await db.doc('quotations/late-quote-2').set(base);

      const accept = await POST(makeRequest({ idToken: 'late-buyer', quotationId: 'late-quote-1', status: 'accepted' }));
      expect(accept.status).toBe(409);
      expect((await db.doc('quotations/late-quote-1').get()).data()?.status).toBe('sent');

      const decline = await POST(makeRequest({ idToken: 'late-buyer', quotationId: 'late-quote-2', status: 'declined' }));
      expect(decline.status).toBe(200);
    }, 30_000);
  });

  describe('404/403 enumeration fix (B11)', () => {
    it('returns 404 for a quotation that does not exist', async () => {
      const res = await POST(
        makeRequest({ idToken: 'someone', quotationId: 'nonexistent-quotation', status: 'accepted' })
      );
      const json = await res.json();
      expect(res.status).toBe(404);
      expect(json.error).toBe('Quotation not found');
    });

    it('returns the same 404 (not 403) for a quotation that exists but belongs to someone else', async () => {
      const quotationId = 'other-customer-quotation';
      await db.doc(`quotations/${quotationId}`).set({
        customerId: 'the-real-owner',
        createdBy: 'accountant-1',
        status: 'sent',
        validUntil: new Date(Date.now() + 86400000).toISOString(),
      });

      const res = await POST(
        makeRequest({ idToken: 'an-intruder', quotationId, status: 'accepted' })
      );
      const json = await res.json();
      expect(res.status).toBe(404);
      expect(json.error).toBe('Quotation not found');

      const snap = await db.doc(`quotations/${quotationId}`).get();
      expect(snap.data()?.status).toBe('sent');
    });
  });
});
