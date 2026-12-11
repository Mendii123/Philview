import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * QA #22 purchase progress in the rules. The text half pins the block's shape; the emulator half
 * (self-skips without FIRESTORE_EMULATOR_HOST) executes it: the accountant maintains a purchase,
 * the customer reads only their own and never writes, and a record cannot be filed under one
 * customer while naming another.
 */
const rules = readFileSync(join(process.cwd(), 'firestore.rules'), 'utf8');

function block(): string {
  const start = rules.indexOf('match /purchaseProgress/{docId}');
  expect(start, 'purchaseProgress rule block not found').toBeGreaterThan(-1);
  return rules.slice(start, rules.indexOf('allow delete', start) + 60);
}

describe('purchaseProgress rules (text)', () => {
  it('lets financial staff write and the named customer read', () => {
    expect(block()).toMatch(/allow read: if canManageFinancials\(\) \|\|\s*\(isSignedIn\(\) && resource\.data\.customerId == request\.auth\.uid\)/);
    expect(block()).toMatch(/allow create, update: if canManageFinancials\(\) &&/);
  });

  it('binds the document id to the customer and property it names, and the writer to updatedBy', () => {
    expect(block()).toContain("docId == request.resource.data.customerId + '_' + request.resource.data.propertyId");
    expect(block()).toContain('request.resource.data.updatedBy == request.auth.uid');
  });

  it('never grants the customer a write', () => {
    expect(block()).not.toMatch(/allow (create|update|write)[^;]*isSelf|allow (create|update|write)[^;]*customerId == request\.auth\.uid/);
  });
});

const hasEmulator = !!process.env.FIRESTORE_EMULATOR_HOST;
const PROJECT = process.env.GCLOUD_PROJECT ?? 'demo-philview-rules-test';

describe.skipIf(!hasEmulator)('purchaseProgress rules, enforced by the emulator', () => {
  type ClientDb = import('firebase/firestore').Firestore;
  const apps: import('firebase/app').FirebaseApp[] = [];
  const clients = new Map<string, ClientDb>();
  let fs: typeof import('firebase/firestore');

  const USERS: Record<string, string> = { 'pp-acct': 'accountant', 'pp-cust1': 'client', 'pp-cust2': 'client' };
  const valid = (overrides: Record<string, unknown> = {}) => ({
    customerId: 'pp-cust1',
    propertyId: 'prop1',
    propertyName: 'Le Top House',
    steps: { reservation: { status: 'done', updatedAt: '2026-10-01T00:00:00.000Z', note: null } },
    updatedAt: '2026-10-01T00:00:00.000Z',
    updatedBy: 'pp-acct',
    updatedByName: 'Accountant',
    ...overrides,
  });

  beforeAll(async () => {
    const adminApp = await import('firebase-admin/app');
    const app = adminApp.getApps().length > 0 ? adminApp.getApps()[0]! : adminApp.initializeApp({ projectId: PROJECT });
    const admin = (await import('firebase-admin/firestore')).getFirestore(app);
    const { initializeApp } = await import('firebase/app');
    fs = await import('firebase/firestore');
    const [host, port] = process.env.FIRESTORE_EMULATOR_HOST!.split(':');
    for (const [uid, role] of Object.entries(USERS)) {
      await admin.doc(`users/${uid}`).set({ role, name: uid });
      const clientApp = initializeApp({ projectId: PROJECT, apiKey: 'emulator' }, `pp-${uid}`);
      const db = fs.getFirestore(clientApp);
      fs.connectFirestoreEmulator(db, host, Number(port), { mockUserToken: { sub: uid } });
      apps.push(clientApp);
      clients.set(uid, db);
    }
  }, 30_000);

  afterAll(async () => {
    const { deleteApp } = await import('firebase/app');
    await Promise.all(apps.map((a) => deleteApp(a)));
  });

  const ref = (uid: string, id: string) => fs.doc(clients.get(uid)!, `purchaseProgress/${id}`);

  it('the accountant records a purchase', async () => {
    await expect(fs.setDoc(ref('pp-acct', 'pp-cust1_prop1'), valid())).resolves.toBeUndefined();
  });

  it('refuses a record filed under one customer that names another', async () => {
    await expect(fs.setDoc(ref('pp-acct', 'pp-cust2_prop1'), valid())).rejects.toMatchObject({ code: 'permission-denied' });
  });

  it('refuses an extra field, and a writer who signs as someone else', async () => {
    await expect(fs.setDoc(ref('pp-acct', 'pp-cust1_prop1'), valid({ price: 1 }))).rejects.toMatchObject({ code: 'permission-denied' });
    await expect(fs.setDoc(ref('pp-acct', 'pp-cust1_prop1'), valid({ updatedBy: 'pp-cust1' }))).rejects.toMatchObject({ code: 'permission-denied' });
  });

  it('the customer reads their own, by document and by their scoped query', async () => {
    await expect(fs.getDoc(ref('pp-cust1', 'pp-cust1_prop1'))).resolves.toBeTruthy();
    const q = fs.query(fs.collection(clients.get('pp-cust1')!, 'purchaseProgress'), fs.where('customerId', '==', 'pp-cust1'));
    await expect(fs.getDocs(q)).resolves.toBeTruthy();
  });

  it("another customer cannot read it, and the customer cannot change their own", async () => {
    await expect(fs.getDoc(ref('pp-cust2', 'pp-cust1_prop1'))).rejects.toMatchObject({ code: 'permission-denied' });
    await expect(
      fs.setDoc(ref('pp-cust1', 'pp-cust1_prop1'), valid({ updatedBy: 'pp-cust1' }))
    ).rejects.toMatchObject({ code: 'permission-denied' });
  });
});
