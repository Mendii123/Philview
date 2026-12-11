import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * Staff 2FA in the rules. The text half pins that the gate exists in BOTH rules files and is wired
 * into the role check; the emulator half (self-skips without FIRESTORE_EMULATOR_HOST) proves the
 * three cases against the real engine: no requirement → allowed (every account today), requirement
 * without a completed code → denied, requirement with this sign-in's code → allowed.
 */
const firestoreRules = readFileSync(join(process.cwd(), 'firestore.rules'), 'utf8');
const storageRules = readFileSync(join(process.cwd(), 'storage.rules'), 'utf8');

const GATE = /request\.auth\.token\.get\("sf_required", false\) != true \|\|\s*request\.auth\.token\.get\("sf_auth_time", 0\) == request\.auth\.token\.get\("auth_time", -1\)/;

describe('staff 2FA gate in the rules (text)', () => {
  it('firestore.rules: every role check goes through secondFactorOk()', () => {
    expect(firestoreRules).toMatch(GATE);
    expect(firestoreRules).toMatch(/function isRole\(role\) \{\s*return userRole\(\) == role && secondFactorOk\(\);/);
  });

  it('storage.rules: isStaff() requires it too', () => {
    expect(storageRules).toMatch(GATE);
    expect(storageRules).toMatch(/"marketing"\] &&\s*secondFactorOk\(\);/);
  });
});

const hasEmulator = !!process.env.FIRESTORE_EMULATOR_HOST;
const PROJECT = process.env.GCLOUD_PROJECT ?? 'demo-philview-rules-test';

describe.skipIf(!hasEmulator)('staff 2FA gate, enforced by the emulator', () => {
  type ClientDb = import('firebase/firestore').Firestore;
  const apps: import('firebase/app').FirebaseApp[] = [];
  const clients = new Map<string, ClientDb>();
  let fs: typeof import('firebase/firestore');

  const TOKENS: Record<string, Record<string, unknown>> = {
    'sf-none': {},
    'sf-pending': { sf_required: true, auth_time: 1_790_000_000, sf_auth_time: 1_789_999_000 },
    'sf-done': { sf_required: true, auth_time: 1_790_000_000, sf_auth_time: 1_790_000_000 },
  };

  beforeAll(async () => {
    const adminApp = await import('firebase-admin/app');
    const app = adminApp.getApps().length > 0 ? adminApp.getApps()[0]! : adminApp.initializeApp({ projectId: PROJECT });
    const admin = (await import('firebase-admin/firestore')).getFirestore(app);
    const { initializeApp } = await import('firebase/app');
    fs = await import('firebase/firestore');
    const [host, port] = process.env.FIRESTORE_EMULATOR_HOST!.split(':');
    for (const [uid, claims] of Object.entries(TOKENS)) {
      await admin.doc(`users/${uid}`).set({ role: 'accountant', name: uid });
      const clientApp = initializeApp({ projectId: PROJECT, apiKey: 'emulator' }, `sf-${uid}`);
      const db = fs.getFirestore(clientApp);
      fs.connectFirestoreEmulator(db, host, Number(port), { mockUserToken: { sub: uid, ...claims } });
      apps.push(clientApp);
      clients.set(uid, db);
    }
    await admin.doc('inquiries/sf-inquiry').set({ userId: 'someone-else', department: 'accountant', status: 'New' });
  }, 30_000);

  afterAll(async () => {
    const { deleteApp } = await import('firebase/app');
    await Promise.all(apps.map((a) => deleteApp(a)));
  });

  const readInquiry = (uid: string) => fs.getDoc(fs.doc(clients.get(uid)!, 'inquiries/sf-inquiry'));

  it('allows staff whose account carries no requirement (every account while the switch is off)', async () => {
    await expect(readInquiry('sf-none')).resolves.toBeTruthy();
  });

  it('denies staff who have not completed the code for this sign-in', async () => {
    // The emulator words a denial with rule-debug detail; the code is what a real client sees.
    await expect(readInquiry('sf-pending')).rejects.toMatchObject({ code: 'permission-denied' });
  });

  it('allows staff who completed the code for this sign-in', async () => {
    await expect(readInquiry('sf-done')).resolves.toBeTruthy();
  });
});
