import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * C33 — saved properties / wishlist.
 *
 * Two regressions are worth a tripwire here, and neither would look wrong in review.
 *
 * 1. **Moving the wishlist onto the user document.** An array field is the obvious shape and it is
 *    the one to be suspicious of: web already deleted the `users/{uid}.transactions` mirror after it
 *    grew unbounded toward Firestore's 1MB document limit, and a regression test forbids its return.
 *    A wishlist has exactly the same growth profile. It is also `PERMISSION_DENIED` in practice
 *    until `selfProfileUpdateAllowed()`'s strict `hasOnly([...])` allowlist is widened — and
 *    widening that loosens the rule fencing off `balance`/`transactions`.
 * 2. **Letting staff read it.** A wishlist is a customer's private browsing interest, not a business
 *    record. Granting `isPrivileged()` or `isStaff()` here would be a one-word edit that reads as
 *    helpful and quietly exposes what every customer has been looking at.
 *
 * Like `propertyLayoutRules.test.ts` and `storageRules.test.ts`, this parses the file rather than
 * running the emulator, so it pins STRUCTURE, not behaviour — and it cannot tell you the rules were
 * deployed. Only re-fetching the live ruleset does that, which is the lesson B27 and the interiors
 * rules each cost a day to learn.
 */
const rules = readFileSync(join(process.cwd(), 'firestore.rules'), 'utf8');

function wishlistBlock(): string {
  const start = rules.indexOf('match /users/{userId}/wishlist/{propertyId}');
  expect(start, 'wishlist rule block not found').toBeGreaterThan(-1);
  const end = rules.indexOf('}', rules.indexOf('{', start + 40));
  return rules.slice(start, end + 1);
}

describe('wishlist rules (C33)', () => {
  it('grants the owning customer read and write', () => {
    expect(wishlistBlock()).toContain('allow read, write: if isSelf(userId);');
  });

  it('is a SUBCOLLECTION keyed by propertyId, not an array on the user document', () => {
    // The deterministic doc id is what makes saving twice an overwrite rather than a duplicate.
    expect(rules).toContain('match /users/{userId}/wishlist/{propertyId}');
  });

  it('never grants staff access to a customer wishlist', () => {
    const block = wishlistBlock();
    expect(block).not.toContain('isPrivileged()');
    expect(block).not.toContain('isStaff()');
    expect(block).not.toContain('isAccountant()');
  });

  it('does not admit a wishlist field to the self-profile update allowlist', () => {
    // If `wishlist` ever appears in selfProfileUpdateAllowed()'s hasOnly([...]) list, someone has
    // moved it onto the user document — the unbounded-growth shape this project already deleted
    // once, and a widening of the rule that fences off balance/transactions.
    const start = rules.indexOf('function selfProfileUpdateAllowed');
    expect(start, 'selfProfileUpdateAllowed not found').toBeGreaterThan(-1);
    const allowlist = rules.slice(start, start + 1200);
    expect(allowlist).not.toContain('wishlist');
  });
});

describe('saved lots rules (Q87 L12)', () => {
  function savedLotsBlock(): string {
    const start = rules.indexOf('match /users/{userId}/savedLots/{lotId}');
    expect(start, 'savedLots rule block not found').toBeGreaterThan(-1);
    return rules.slice(start, rules.indexOf('}', rules.indexOf('{', start + 40)) + 1);
  }

  it('is its own self-only collection, never the wishlist and never readable by staff', () => {
    const block = savedLotsBlock();
    expect(block).toContain('allow read, write: if isSelf(userId);');
    expect(block).not.toContain('isPrivileged()');
    expect(block).not.toContain('isStaff()');
  });

  it('is written by the web helper to savedLots, not to wishlist', () => {
    const lib = readFileSync(join(process.cwd(), 'src/lib/wishlist.ts'), 'utf8');
    expect(lib).toMatch(/doc\(db, "users", userId, "savedLots", lotId\)/);
  });
});

// The text half above pins structure; this half EXECUTES the rule as signed-in users in the
// emulator (the documentRequestCancelRules arrangement). Neither proves a deploy.
const hasEmulator = !!process.env.FIRESTORE_EMULATOR_HOST;
const PROJECT = process.env.GCLOUD_PROJECT ?? 'demo-philview-rules-test';

describe.skipIf(!hasEmulator)('saved lots rules (emulator)', () => {
  type ClientDb = import('firebase/firestore').Firestore;
  const OWNER = 'saved-lots-owner';
  const OTHER = 'saved-lots-other';
  const DIRECTOR = 'saved-lots-director';
  const apps: import('firebase/app').FirebaseApp[] = [];
  const clients = new Map<string, ClientDb>();
  let fs: typeof import('firebase/firestore');
  const lotDoc = (uid: string) => fs.doc(clients.get(uid)!, `users/${OWNER}/savedLots/blk8-lot8`);
  const rejects = (p: Promise<unknown>) => expect(p).rejects.toMatchObject({ code: 'permission-denied' });

  beforeAll(async () => {
    const adminApp = await import('firebase-admin/app');
    const app = adminApp.getApps().length > 0 ? adminApp.getApps()[0]! : adminApp.initializeApp({ projectId: PROJECT });
    const admin = (await import('firebase-admin/firestore')).getFirestore(app);
    const { initializeApp } = await import('firebase/app');
    fs = await import('firebase/firestore');
    const [host, port] = process.env.FIRESTORE_EMULATOR_HOST!.split(':');
    for (const uid of [OWNER, OTHER, DIRECTOR]) {
      const clientApp = initializeApp({ projectId: PROJECT, apiKey: 'emulator' }, `saved-lots-${uid}`);
      const db = fs.getFirestore(clientApp);
      fs.connectFirestoreEmulator(db, host, Number(port), { mockUserToken: { sub: uid } });
      apps.push(clientApp);
      clients.set(uid, db);
    }
    await Promise.all([
      admin.doc(`users/${OWNER}`).set({ role: 'client', archived: false }),
      admin.doc(`users/${OTHER}`).set({ role: 'client', archived: false }),
      admin.doc(`users/${DIRECTOR}`).set({ role: 'director' }),
    ]);
  }, 30_000);

  afterAll(async () => {
    const { deleteApp } = await import('firebase/app');
    await Promise.all(apps.map((a) => deleteApp(a)));
  });

  it('the owner can save, read back and remove a lot', async () => {
    await fs.setDoc(lotDoc(OWNER), { lotId: 'blk8-lot8', savedAt: new Date().toISOString() });
    expect((await fs.getDoc(lotDoc(OWNER))).data()?.lotId).toBe('blk8-lot8');
    await fs.deleteDoc(lotDoc(OWNER));
    expect((await fs.getDoc(lotDoc(OWNER))).exists()).toBe(false);
  }, 30_000);

  it('another customer can neither read nor write it', async () => {
    await rejects(fs.getDoc(lotDoc(OTHER)));
    await rejects(fs.setDoc(lotDoc(OTHER), { lotId: 'blk8-lot8', savedAt: 'x' }));
  }, 30_000);

  it('a director cannot read it', async () => {
    await rejects(fs.getDoc(lotDoc(DIRECTOR)));
  }, 30_000);
});
