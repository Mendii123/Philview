import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * Photo search v2 reference vectors are Admin SDK only: no client may read or write
 * `propertyEmbeddings/`. The text half pins the explicit deny; the emulator half (self-skips without
 * FIRESTORE_EMULATOR_HOST) proves a signed-in customer and a staff member are refused both ways.
 */
const rules = readFileSync(join(process.cwd(), 'firestore.rules'), 'utf8');

describe('propertyEmbeddings rules (text)', () => {
  it('denies every client read and write', () => {
    const block = /match \/propertyEmbeddings\/\{propertyId\} \{([^}]*)\}/.exec(rules);
    expect(block).not.toBeNull();
    expect(block![1].replace(/\/\/.*$/gm, '').trim()).toBe('allow read, write: if false;');
  });
});

const hasEmulator = !!process.env.FIRESTORE_EMULATOR_HOST;
const PROJECT = process.env.GCLOUD_PROJECT ?? 'demo-philview-rules-test';

describe.skipIf(!hasEmulator)('propertyEmbeddings rules, enforced by the emulator', () => {
  type ClientDb = import('firebase/firestore').Firestore;
  const apps: import('firebase/app').FirebaseApp[] = [];
  const clients = new Map<string, ClientDb>();
  let fs: typeof import('firebase/firestore');

  beforeAll(async () => {
    const adminApp = await import('firebase-admin/app');
    const app = adminApp.getApps().length > 0 ? adminApp.getApps()[0]! : adminApp.initializeApp({ projectId: PROJECT });
    const admin = (await import('firebase-admin/firestore')).getFirestore(app);
    const { initializeApp } = await import('firebase/app');
    fs = await import('firebase/firestore');
    const [host, port] = process.env.FIRESTORE_EMULATOR_HOST!.split(':');
    for (const [uid, role] of [['pe-client', 'client'], ['pe-director', 'director']] as const) {
      await admin.doc(`users/${uid}`).set({ role, name: uid });
      const clientApp = initializeApp({ projectId: PROJECT, apiKey: 'emulator' }, `pe-${uid}`);
      const db = fs.getFirestore(clientApp);
      fs.connectFirestoreEmulator(db, host, Number(port), { mockUserToken: { sub: uid } });
      apps.push(clientApp);
      clients.set(uid, db);
    }
    await admin.doc('propertyEmbeddings/pe-house').set({ model: 'dinov2-small-cls@v1', vectors: [] });
  }, 30_000);

  afterAll(async () => {
    const { deleteApp } = await import('firebase/app');
    await Promise.all(apps.map((a) => deleteApp(a)));
  });

  for (const uid of ['pe-client', 'pe-director']) {
    it(`refuses ${uid} a read and a write`, async () => {
      const ref = fs.doc(clients.get(uid)!, 'propertyEmbeddings/pe-house');
      await expect(fs.getDoc(ref)).rejects.toMatchObject({ code: 'permission-denied' });
      await expect(fs.setDoc(ref, { model: 'x', vectors: [] })).rejects.toMatchObject({ code: 'permission-denied' });
    });
  }
});
