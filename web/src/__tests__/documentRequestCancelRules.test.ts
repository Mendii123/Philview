import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * `documentRequests/{docId}`: a customer may CANCEL their own request, but only while it is still
 * `requested` (Bench, 2026-10-03: "Only 'requested'"), and the cancel may change nothing but
 * `status`, `cancelledAt` and `updatedAt`. Staff responses keep their own branch.
 *
 * Text half pins the structure; the emulator half EXECUTES it as signed-in users (the
 * `propertyLayoutRules.test.ts` arrangement). Neither proves a deploy.
 */
const rules = readFileSync(join(process.cwd(), 'firestore.rules'), 'utf8');

function documentRequestsBlock(): string {
  const start = rules.indexOf('match /documentRequests/{docId} {');
  expect(start, 'documentRequests rule block not found').toBeGreaterThan(-1);
  const end = rules.indexOf('\n    }', start);
  return rules.slice(start, end);
}

describe('documentRequests cancel rule (text)', () => {
  const block = () => documentRequestsBlock().replace(/\s+/g, ' ');

  it('keeps the staff response branch', () => {
    expect(block()).toContain('canManageFinancials() && documentRequestResponseAllowed()');
  });

  it('lets only the owning customer move a requested request to cancelled, touching three keys', () => {
    const b = block();
    expect(b).toContain('resource.data.customerId == request.auth.uid');
    expect(b).toContain("resource.data.status == 'requested'");
    expect(b).toContain("request.resource.data.status == 'cancelled'");
    expect(b).toContain("changedKeys().hasOnly(['status', 'cancelledAt', 'updatedAt'])");
  });
});

const hasEmulator = !!process.env.FIRESTORE_EMULATOR_HOST;
const PROJECT = process.env.GCLOUD_PROJECT ?? 'demo-philview-rules-test';

describe.skipIf(!hasEmulator)('documentRequests cancel rule (emulator)', () => {
  type ClientDb = import('firebase/firestore').Firestore;
  const CUSTOMER = 'dr-cancel-customer';
  const OTHER = 'dr-cancel-other';
  const ACCOUNTANT = 'dr-cancel-accountant';
  const apps: import('firebase/app').FirebaseApp[] = [];
  const clients = new Map<string, ClientDb>();
  let admin: import('firebase-admin/firestore').Firestore;
  let fs: typeof import('firebase/firestore');

  const seed = (id: string, status: string, customerId = CUSTOMER) =>
    admin.doc(`documentRequests/${id}`).set({ customerId, documentType: 'Contract', notes: '', status });
  const update = (uid: string, id: string, data: Record<string, unknown>) =>
    fs.updateDoc(fs.doc(clients.get(uid)!, `documentRequests/${id}`), data);
  const cancel = { status: 'cancelled', cancelledAt: new Date(), updatedAt: new Date() };
  const rejects = (p: Promise<unknown>) => expect(p).rejects.toMatchObject({ code: 'permission-denied' });

  beforeAll(async () => {
    const adminApp = await import('firebase-admin/app');
    const app = adminApp.getApps().length > 0 ? adminApp.getApps()[0]! : adminApp.initializeApp({ projectId: PROJECT });
    admin = (await import('firebase-admin/firestore')).getFirestore(app);
    const { initializeApp } = await import('firebase/app');
    fs = await import('firebase/firestore');
    const [host, port] = process.env.FIRESTORE_EMULATOR_HOST!.split(':');
    for (const uid of [CUSTOMER, OTHER, ACCOUNTANT]) {
      const clientApp = initializeApp({ projectId: PROJECT, apiKey: 'emulator' }, `dr-${uid}`);
      const db = fs.getFirestore(clientApp);
      fs.connectFirestoreEmulator(db, host, Number(port), { mockUserToken: { sub: uid } });
      apps.push(clientApp);
      clients.set(uid, db);
    }
    await Promise.all([
      admin.doc(`users/${CUSTOMER}`).set({ role: 'client', archived: false }),
      admin.doc(`users/${OTHER}`).set({ role: 'client', archived: false }),
      admin.doc(`users/${ACCOUNTANT}`).set({ role: 'accountant' }),
    ]);
  }, 30_000);

  afterAll(async () => {
    const { deleteApp } = await import('firebase/app');
    await Promise.all(apps.map((a) => deleteApp(a)));
  });

  it('the customer can cancel their own requested request', async () => {
    await seed('dr-1', 'requested');
    await update(CUSTOMER, 'dr-1', cancel);
    expect((await admin.doc('documentRequests/dr-1').get()).data()?.status).toBe('cancelled');
  }, 30_000);

  it('an approved request cannot be cancelled by the customer', async () => {
    await seed('dr-2', 'approved');
    await rejects(update(CUSTOMER, 'dr-2', cancel));
  }, 30_000);

  it("another customer's request cannot be cancelled", async () => {
    await seed('dr-3', 'requested');
    await rejects(update(OTHER, 'dr-3', cancel));
  }, 30_000);

  it('a cancel that also changes another field is refused', async () => {
    await seed('dr-4', 'requested');
    await rejects(update(CUSTOMER, 'dr-4', { ...cancel, notes: 'changed' }));
  }, 30_000);

  it('the customer cannot approve their own request', async () => {
    await seed('dr-5', 'requested');
    await rejects(update(CUSTOMER, 'dr-5', { status: 'approved', updatedAt: new Date() }));
  }, 30_000);

  it('the accountant can still respond', async () => {
    await seed('dr-6', 'requested');
    await update(ACCOUNTANT, 'dr-6', { status: 'approved', staffNote: 'ok', updatedAt: new Date() });
    expect((await admin.doc('documentRequests/dr-6').get()).data()?.status).toBe('approved');
  }, 30_000);
});
