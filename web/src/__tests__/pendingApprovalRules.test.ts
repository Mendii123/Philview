import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * `pendingApprovals/{id}` -- a submission must name its own submitter (QA #14 review).
 *
 * `/api/approve-pending` sends its decision notice to `pending.submittedBy` on the Admin SDK, with
 * text built from the pending document's own free-text `data` (QA #14 made the notice name its
 * item). The create rule checked only the caller's ROLE, so an accountant could write any uid into
 * `submittedBy` -- a customer's, the owner's -- and have their own words land in that inbox as a
 * system notice the moment an approver approved or rejected it. That is the forgery B40 closed on
 * `/api/notify-role`, reachable again through the approval route.
 *
 * Two halves, the `staffWriteRules.test.ts` arrangement. The text half parses `firestore.rules` and
 * the four real submit sites; the emulator half EXECUTES the rule as signed-in users. Neither can
 * tell you the rules were deployed -- only re-fetching the live ruleset does that.
 */
const root = process.cwd();
const rules = readFileSync(join(root, 'firestore.rules'), 'utf8');
const src = (...parts: string[]) => readFileSync(join(root, 'src', ...parts), 'utf8');

const BINDING = 'request.resource.data.submittedBy == request.auth.uid';

function pendingApprovalsBlock(): string {
  const start = rules.indexOf('match /pendingApprovals/{docId} {');
  expect(start, 'pendingApprovals rule block not found').toBeGreaterThan(-1);
  return rules.slice(start, rules.indexOf('\n    }', start));
}

/** Every `allow <verbs>: if <condition>;` in the block, comments removed. */
function allowStatements(): Array<{ verbs: string[]; condition: string }> {
  const code = pendingApprovalsBlock().replace(/\/\/.*$/gm, '');
  return [...code.matchAll(/allow\s+([a-z,\s]+?)\s*:\s*if\s+([^;]+);/g)].map((m) => ({
    verbs: m[1].split(',').map((v) => v.trim()),
    condition: m[2].replace(/\s+/g, ' ').trim(),
  }));
}

describe('pendingApprovals rules: the submitter is bound (QA #14 review)', () => {
  it('exactly ONE statement grants create, and it requires submittedBy to be the caller', () => {
    // Rules are OR'd: a second statement covering create would void the binding.
    const creating = allowStatements().filter((s) => s.verbs.includes('create') || s.verbs.includes('write'));
    expect(creating).toHaveLength(1);
    expect(creating[0].condition).toBe(
      `isSignedIn() && (isAccountant() || isRole("director")) && ${BINDING} && (request.resource.data.type != "property_listing" || validLotListingArea(request.resource.data.data))`
    );
  });

  it('judges the INCOMING document (there is no stored one on a create)', () => {
    const create = allowStatements().find((s) => s.verbs.includes('create'))!.condition;
    expect(create).not.toMatch(/(?<!request\.)resource\.data/);
  });

  it('leaves the other verbs as they were', () => {
    const by = (verb: string) => allowStatements().find((s) => s.verbs.includes(verb))?.condition;
    expect(by('read')).toBe('isSignedIn() && (resource.data.submittedBy == request.auth.uid || isPrivileged())');
    // Only the Owner decides (2026-10-20); a Director may still withdraw its own request.
    expect(by('delete')).toBe('isRole("owner")');
    expect(by('update')).toContain('isRole("owner") || (isRole("director") && resource.data.submittedBy == request.auth.uid)');
    // Accountant records run unreviewed since 2026-10-21: no client may rewrite one.
    expect(by('update')).toContain("resource.data.type == 'staff_account'");
    expect(by('update')).not.toContain('isPrivileged()');
    // A client can still never move a pending item's submitter after the fact.
    expect(by('update')).toContain("hasOnly(['status', 'reviewedBy', 'reviewedByName', 'reviewedAt', 'rejectionReason'])");
  });

  it('every real submit already sends the signed-in uid, so the rule refuses none of them', () => {
    const accountant = src('components', 'dashboards', 'AccountantDashboard.tsx');
    const director = src('components', 'dashboards', 'DirectorDashboard.tsx');
    const submits = (source: string) => source.match(/addDoc\(collection\(db, 'pendingApprovals'\)/g)?.length ?? 0;
    const bound = (source: string) => source.match(/submittedBy: currentUser\.id,/g)?.length ?? 0;
    // Transaction, schedule, listing, the unlink/transfer change (team QA 2026-10-26) and the
    // reservation cancellation (team QA 2026-10-27, batch 5) and the transaction void (batch 6, QF-11).
    expect(submits(accountant)).toBe(6);
    expect(bound(accountant)).toBe(6);
    // The Director's staff accounts are created directly since 2026-10-18 (/api/staff-accounts).
    expect(submits(director)).toBe(0);
    // ...and `currentUser.id` IS the Firebase uid the rule compares against.
    expect(src('lib', 'useAuthSession.ts')).toMatch(/id: firebaseUser\.uid,/);
    // No other client code writes the collection.
    for (const file of ['CompanyOwnerDashboard.tsx', 'BrokerDashboard.tsx', 'MarketingCoordinatorDashboard.tsx', 'ClientDashboard.tsx']) {
      expect(submits(src('components', 'dashboards', file)), file).toBe(0);
    }
  });
});

// ── Emulator half: the rule executed, as real signed-in users ───────────────────────────────────
const hasEmulator = !!process.env.FIRESTORE_EMULATOR_HOST;
const PROJECT = process.env.GCLOUD_PROJECT ?? 'demo-philview-rules-test';

describe.skipIf(!hasEmulator)('pendingApprovals rules, enforced by the emulator', () => {
  type ClientDb = import('firebase/firestore').Firestore;
  const apps: import('firebase/app').FirebaseApp[] = [];
  const clients = new Map<string, ClientDb>();
  let admin: import('firebase-admin/firestore').Firestore;
  let fs: typeof import('firebase/firestore');

  const USERS: Record<string, string> = {
    'pa-accountant': 'accountant',
    'pa-director': 'director',
    'pa-owner': 'owner',
    'pa-broker': 'broker',
    'pa-client': 'client',
  };

  /** The shape the dashboards submit, with `submittedBy` chosen by the test. */
  const submission = (submittedBy: string | undefined, type = 'financial_transaction') => ({
    type,
    status: 'pending',
    ...(submittedBy === undefined ? {} : { submittedBy }),
    submittedByName: 'Someone',
    submittedByRole: 'accountant',
    submittedAt: new Date().toISOString(),
    summary: 'A request',
    data: { customerName: 'A customer', type: 'payment', amount: 100 },
  });
  const submit = (as: string, submittedBy: string | undefined, type?: string) =>
    fs.addDoc(fs.collection(clients.get(as)!, 'pendingApprovals'), submission(submittedBy, type));
  const rejects = (p: Promise<unknown>) => expect(p).rejects.toMatchObject({ code: 'permission-denied' });

  beforeAll(async () => {
    const adminApp = await import('firebase-admin/app');
    const app = adminApp.getApps().length > 0 ? adminApp.getApps()[0]! : adminApp.initializeApp({ projectId: PROJECT });
    admin = (await import('firebase-admin/firestore')).getFirestore(app);

    const { initializeApp } = await import('firebase/app');
    fs = await import('firebase/firestore');
    const [host, port] = process.env.FIRESTORE_EMULATOR_HOST!.split(':');
    for (const uid of Object.keys(USERS)) {
      const clientApp = initializeApp({ projectId: PROJECT, apiKey: 'emulator' }, `pending-rules-${uid}`);
      const db = fs.getFirestore(clientApp);
      fs.connectFirestoreEmulator(db, host, Number(port), { mockUserToken: { sub: uid } });
      apps.push(clientApp);
      clients.set(uid, db);
    }
    await Promise.all(
      Object.entries(USERS).map(([uid, role]) => admin.doc(`users/${uid}`).set({ role, name: uid, archived: false }))
    );
  }, 30_000);

  afterAll(async () => {
    const { deleteApp } = await import('firebase/app');
    await Promise.all(apps.map((a) => deleteApp(a)));
  });

  it('rejects lot-only submissions without positive numeric sqm, then accepts decimal area', async () => {
    const db = clients.get('pa-accountant')!;
    for (const lotArea of [null, 0, -1, '96', Infinity, NaN]) {
      await rejects(fs.addDoc(fs.collection(db, 'pendingApprovals'), {
        ...submission('pa-accountant', 'property_listing'), data: { type: 'Lot Only', lotArea },
      }));
    }
    for (const type of [' LOT_ONLY ', 'Commercial-Lot', 'residentiallot', 'Lot']) {
      await rejects(fs.addDoc(fs.collection(db, 'pendingApprovals'), { ...submission('pa-accountant', 'property_listing'), data: { type, lotArea: 0 } }));
    }
    await fs.addDoc(fs.collection(db, 'pendingApprovals'), {
      ...submission('pa-accountant', 'property_listing'), data: { type: 'Lot Only', lotArea: 96.5 },
    });
  }, 30_000);

  it('guards direct lot listing creation and area edits while allowing legacy status updates', async () => {
    const db = clients.get('pa-owner')!;
    const ref = fs.doc(db, 'properties', 'lot-area-rule');
    await rejects(fs.setDoc(ref, { type: 'Lot Only', price: 0 }));
    await rejects(fs.setDoc(ref, { type: 'Lot Only', lotArea: 0, price: 0 }));
    await fs.setDoc(ref, { type: 'Lot Only', lotArea: 96.5, price: 0 });
    await rejects(fs.updateDoc(ref, { lotArea: -1 }));
    await admin.doc('properties/legacy-lot-area-rule').set({ type: 'Lot Only', price: 0, status: 'Available' });
    await fs.updateDoc(fs.doc(db, 'properties', 'legacy-lot-area-rule'), { status: 'Reserved' });
  }, 30_000);

  it('an accountant and a director can each submit under their own uid', async () => {
    const fromAccountant = await submit('pa-accountant', 'pa-accountant');
    const fromDirector = await submit('pa-director', 'pa-director', 'staff_account');
    expect((await admin.doc(`pendingApprovals/${fromAccountant.id}`).get()).data()!.submittedBy).toBe('pa-accountant');
    expect((await admin.doc(`pendingApprovals/${fromDirector.id}`).get()).data()!.submittedBy).toBe('pa-director');
  }, 30_000);

  it("an accountant cannot name a customer, the owner or another staff member as the submitter", async () => {
    await rejects(submit('pa-accountant', 'pa-client'));
    await rejects(submit('pa-accountant', 'pa-owner'));
    await rejects(submit('pa-accountant', 'pa-director'));
    await rejects(submit('pa-director', 'pa-client', 'staff_account'));
  }, 30_000);

  it('a submission that names no submitter at all is refused', async () => {
    await rejects(submit('pa-accountant', undefined));
  }, 30_000);

  it('control: the role gate is unchanged -- a broker or a customer cannot submit even as themselves', async () => {
    await rejects(submit('pa-broker', 'pa-broker'));
    await rejects(submit('pa-client', 'pa-client'));
  }, 30_000);

  it("the Director's own-requests query still reads back what it submitted", async () => {
    await submit('pa-director', 'pa-director', 'staff_account');
    const mine = await fs.getDocs(
      fs.query(
        fs.collection(clients.get('pa-director')!, 'pendingApprovals'),
        fs.where('type', '==', 'staff_account'),
        fs.where('submittedBy', '==', 'pa-director')
      )
    );
    expect(mine.size).toBeGreaterThan(0);
  }, 30_000);

  // Code review 2026-10-21: the Owner could mark an accountant record that never ran "approved".
  it('nobody can rewrite an accountant record from a client; a staff account request still can be', async () => {
    const record = await submit('pa-accountant', 'pa-accountant');
    const decide = (as: string, id: string) =>
      fs.updateDoc(fs.doc(clients.get(as)!, 'pendingApprovals', id), { status: 'approved', reviewedBy: as });
    await rejects(decide('pa-owner', record.id));
    await rejects(decide('pa-director', record.id));
    await rejects(decide('pa-accountant', record.id));

    const request = await submit('pa-director', 'pa-director', 'staff_account');
    await decide('pa-owner', request.id);
    expect((await admin.doc(`pendingApprovals/${request.id}`).get()).data()!.status).toBe('approved');
  }, 30_000);
});
