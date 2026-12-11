import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * Reply threads on inquiries and appointments take TURNS (team QA 2026-10-25). The customer's side is
 * enforced by `firestore.rules`: a reply only on their turn, and only together with the parent update
 * that hands the turn back (getAfter). Text half pins the structure; the emulator half EXECUTES it.
 */
const rules = readFileSync(join(process.cwd(), 'firestore.rules'), 'utf8');

describe('reply thread rules (text)', () => {
  it('the customer reply requires the turn switch in the same batch', () => {
    const flat = rules.replace(/\s+/g, ' ');
    expect(flat).toContain('getAfter(/databases/$(database)/documents/inquiries/$(docId)).data.get("nextReplyBy", "") == "staff"');
    expect(flat).toContain('getAfter(/databases/$(database)/documents/appointments/$(docId)).data.get("nextReplyBy", "") == "staff"');
    expect(flat).toContain('inquiryOwnerReply() || inquiryOwnerFollowUp() || (isStaff() && staffInquiryUpdateAllowed())');
  });
});

const hasEmulator = !!process.env.FIRESTORE_EMULATOR_HOST;
const PROJECT = process.env.GCLOUD_PROJECT ?? 'demo-philview-rules-test';

describe.skipIf(!hasEmulator)('reply thread rules (emulator)', () => {
  type ClientDb = import('firebase/firestore').Firestore;
  const CUSTOMER = 'rt-customer';
  const OTHER = 'rt-other';
  const BROKER = 'rt-broker';
  const apps: import('firebase/app').FirebaseApp[] = [];
  const clients = new Map<string, ClientDb>();
  let admin: import('firebase-admin/firestore').Firestore;
  let fs: typeof import('firebase/firestore');
  const rejects = (p: Promise<unknown>) => expect(p).rejects.toMatchObject({ code: 'permission-denied' });

  /** The customer's reply exactly as `sendCustomerReply()` writes it. */
  const customerReply = (uid: string, kind: 'inquiries' | 'appointments', id: string, extra: Record<string, unknown> = {}) => {
    const db = clients.get(uid)!;
    const batch = fs.writeBatch(db);
    batch.set(fs.doc(fs.collection(db, kind, id, 'responses')), {
      message: 'Thank you, is Saturday possible?', author: 'client', authorUid: uid, authorName: 'Rt Customer', createdAt: fs.serverTimestamp(),
    });
    batch.update(fs.doc(db, kind, id), { nextReplyBy: 'staff', lastReplyAt: fs.serverTimestamp(), updatedAt: fs.serverTimestamp(), ...extra });
    return batch.commit();
  };

  beforeAll(async () => {
    const adminApp = await import('firebase-admin/app');
    const app = adminApp.getApps().length > 0 ? adminApp.getApps()[0]! : adminApp.initializeApp({ projectId: PROJECT });
    admin = (await import('firebase-admin/firestore')).getFirestore(app);
    const { initializeApp } = await import('firebase/app');
    fs = await import('firebase/firestore');
    const [host, port] = process.env.FIRESTORE_EMULATOR_HOST!.split(':');
    for (const uid of [CUSTOMER, OTHER, BROKER]) {
      const clientApp = initializeApp({ projectId: PROJECT, apiKey: 'emulator' }, `rt-${uid}`);
      const db = fs.getFirestore(clientApp);
      fs.connectFirestoreEmulator(db, host, Number(port), { mockUserToken: { sub: uid } });
      apps.push(clientApp);
      clients.set(uid, db);
    }
    await Promise.all([
      admin.doc(`users/${CUSTOMER}`).set({ role: 'client', archived: false }),
      admin.doc(`users/${OTHER}`).set({ role: 'client', archived: false }),
      admin.doc(`users/${BROKER}`).set({ role: 'broker' }),
    ]);
  }, 30_000);

  afterAll(async () => {
    const { deleteApp } = await import('firebase/app');
    await Promise.all(apps.map((a) => deleteApp(a)));
  });

  it('a customer replies to an inquiry only after staff answered, and that reopens it', async () => {
    await admin.doc('inquiries/rt-i1').set({ userId: CUSTOMER, status: 'New', message: 'Q' });
    await rejects(customerReply(CUSTOMER, 'inquiries', 'rt-i1'));
    await admin.doc('inquiries/rt-i1').update({ status: 'Resolved', response: 'A', nextReplyBy: 'client' });
    await customerReply(CUSTOMER, 'inquiries', 'rt-i1', { status: 'In Progress' });
    const after = (await admin.doc('inquiries/rt-i1').get()).data();
    expect(after).toMatchObject({ nextReplyBy: 'staff', status: 'In Progress' });
    // Out of turn now: a second reply in a row is refused.
    await rejects(customerReply(CUSTOMER, 'inquiries', 'rt-i1'));
  }, 30_000);

  it('a reply without the turn switch, or on someone else\'s record, is refused', async () => {
    await admin.doc('inquiries/rt-i2').set({ userId: CUSTOMER, status: 'Resolved', nextReplyBy: 'client' });
    const db = clients.get(CUSTOMER)!;
    await rejects(fs.addDoc(fs.collection(db, 'inquiries', 'rt-i2', 'responses'), {
      message: 'hi', author: 'client', authorUid: CUSTOMER, createdAt: fs.serverTimestamp(),
    }));
    await rejects(customerReply(OTHER, 'inquiries', 'rt-i2'));
    // Pretending to be staff is refused too.
    await rejects(fs.addDoc(fs.collection(db, 'inquiries', 'rt-i2', 'responses'), {
      message: 'hi', author: 'staff', createdAt: fs.serverTimestamp(),
    }));
  }, 30_000);

  it('appointments: either side starts, then turns alternate; staff hand the turn back', async () => {
    await admin.doc('appointments/rt-a1').set({ userId: CUSTOMER, status: 'Pending', date: '2030-10-07', time: '10:00' });
    await customerReply(CUSTOMER, 'appointments', 'rt-a1');
    await rejects(customerReply(CUSTOMER, 'appointments', 'rt-a1'));
    const staffDb = clients.get(BROKER)!;
    const batch = fs.writeBatch(staffDb);
    batch.set(fs.doc(fs.collection(staffDb, 'appointments', 'rt-a1', 'responses')), {
      message: 'Saturday is closed; Monday works.', author: 'staff', authorUid: BROKER, authorName: 'Philstar team', createdAt: fs.serverTimestamp(),
    });
    batch.update(fs.doc(staffDb, 'appointments', 'rt-a1'), { nextReplyBy: 'client', lastReplyAt: fs.serverTimestamp(), updatedAt: fs.serverTimestamp() });
    await batch.commit();
    await customerReply(CUSTOMER, 'appointments', 'rt-a1');
    expect((await admin.doc('appointments/rt-a1').get()).data()?.nextReplyBy).toBe('staff');
  }, 30_000);

  it('a follow-up is a once-a-day stamp while the inquiry waits on staff', async () => {
    await admin.doc('inquiries/rt-i3').set({ userId: CUSTOMER, status: 'New' });
    const ref = fs.doc(clients.get(CUSTOMER)!, 'inquiries/rt-i3');
    await fs.updateDoc(ref, { followUpAt: fs.serverTimestamp(), updatedAt: fs.serverTimestamp() });
    await rejects(fs.updateDoc(ref, { followUpAt: fs.serverTimestamp(), updatedAt: fs.serverTimestamp() }));
    await admin.doc('inquiries/rt-i4').set({ userId: CUSTOMER, status: 'Resolved', nextReplyBy: 'client' });
    await rejects(fs.updateDoc(fs.doc(clients.get(CUSTOMER)!, 'inquiries/rt-i4'), { followUpAt: fs.serverTimestamp(), updatedAt: fs.serverTimestamp() }));
  }, 30_000);
});
