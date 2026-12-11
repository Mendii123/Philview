import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { lotDeleteBlock } from '@/lib/lotPricing';

/**
 * The Accountant's lot Delete (Bench, 2026-11-02). The button and the rule must agree: a rule stricter
 * than `lotDeleteBlock()` is a button that fails on click. The emulator half EXECUTES the rule; a seeded
 * lot has no `propertyId` field at all, which a plain read in the rule would deny.
 */
describe('lotDeleteBlock', () => {
  it('passes a free lot, and one taken off sale', () => {
    expect(lotDeleteBlock({ propertyId: null, status: 'available' })).toBeNull();
    expect(lotDeleteBlock({ propertyId: null, status: 'not-available' })).toBeNull();
  });

  it('blocks a lot with a house, or one held', () => {
    expect(lotDeleteBlock({ propertyId: 'house-1', status: 'available' })).toBe('Has a house');
    expect(lotDeleteBlock({ propertyId: null, status: 'reserved' })).toBe('Reserved or sold');
    expect(lotDeleteBlock({ propertyId: null, status: 'sold' })).toBe('Reserved or sold');
  });
});

const hasEmulator = !!process.env.FIRESTORE_EMULATOR_HOST;
const PROJECT = process.env.GCLOUD_PROJECT ?? 'demo-philview-rules-test';

describe.skipIf(!hasEmulator)('lot delete rule (emulator)', () => {
  const ACCOUNTANT = 'lot-delete-accountant';
  const BROKER = 'lot-delete-broker';
  const apps: import('firebase/app').FirebaseApp[] = [];
  const clients = new Map<string, import('firebase/firestore').Firestore>();
  let admin: import('firebase-admin/firestore').Firestore;
  let fs: typeof import('firebase/firestore');

  const remove = (uid: string, id: string) => fs.deleteDoc(fs.doc(clients.get(uid)!, `lots/${id}`));
  const denied = (p: Promise<unknown>) => expect(p).rejects.toMatchObject({ code: 'permission-denied' });

  beforeAll(async () => {
    const adminApp = await import('firebase-admin/app');
    const app = adminApp.getApps().length > 0 ? adminApp.getApps()[0]! : adminApp.initializeApp({ projectId: PROJECT });
    admin = (await import('firebase-admin/firestore')).getFirestore(app);
    const { initializeApp } = await import('firebase/app');
    fs = await import('firebase/firestore');
    const [host, port] = process.env.FIRESTORE_EMULATOR_HOST!.split(':');
    for (const uid of [ACCOUNTANT, BROKER]) {
      const clientApp = initializeApp({ projectId: PROJECT, apiKey: 'emulator' }, `lot-${uid}`);
      const db = fs.getFirestore(clientApp);
      fs.connectFirestoreEmulator(db, host, Number(port), { mockUserToken: { sub: uid } });
      apps.push(clientApp);
      clients.set(uid, db);
    }
    await Promise.all([
      admin.doc(`users/${ACCOUNTANT}`).set({ role: 'accountant' }),
      admin.doc(`users/${BROKER}`).set({ role: 'broker' }),
      admin.doc('lots/seeded-free').set({ status: 'available', source: 'MALOLOS HEIGHTS.pdf' }),
      admin.doc('lots/added-free').set({ status: 'available', source: 'accountant-map', propertyId: null }),
      admin.doc('lots/with-house').set({ status: 'available', propertyId: 'house-1' }),
      admin.doc('lots/held').set({ status: 'reserved' }),
      admin.doc('lots/sold').set({ status: 'sold' }),
      admin.doc('lots/broker-try').set({ status: 'available' }),
      admin.doc('lots/no-status').set({ source: 'MALOLOS HEIGHTS.pdf' }),
    ]);
  });

  afterAll(async () => {
    const { deleteApp } = await import('firebase/app');
    await Promise.all(apps.map((app) => deleteApp(app)));
  });

  it('lets the Accountant delete a free lot from the plan, with no propertyId field', async () => {
    await remove(ACCOUNTANT, 'seeded-free');
    expect((await admin.doc('lots/seeded-free').get()).exists).toBe(false);
  });

  it('lets the Accountant delete a free lot it added', async () => {
    await remove(ACCOUNTANT, 'added-free');
    expect((await admin.doc('lots/added-free').get()).exists).toBe(false);
  });

  it('refuses a lot with a house, a reserved lot, a sold lot and one with no status', async () => {
    await denied(remove(ACCOUNTANT, 'with-house'));
    await denied(remove(ACCOUNTANT, 'held'));
    await denied(remove(ACCOUNTANT, 'sold'));
    await denied(remove(ACCOUNTANT, 'no-status'));
  });

  it('refuses a broker', async () => {
    await denied(remove(BROKER, 'broker-try'));
  });
});
