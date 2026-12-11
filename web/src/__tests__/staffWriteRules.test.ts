import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import { readFileSync } from 'fs';
import { join } from 'path';

/**
 * Q68 — staff UPDATES to `inquiries/`, `appointments/` and `documentRequests/` capped to the fields
 * the app actually writes.
 *
 * Until 2026-09-23 all three were `allow update: if isStaff()` (or `canManageFinancials()`) with no
 * field list, so any staff account could rewrite any field of any customer's record: a marketing
 * coordinator could change an inquiry's `userId`, repoint an appointment at another customer, or
 * edit a document request's `customerId`. `users/` already had the discipline
 * (`accountantProfileUpdateAllowed()`); these three never got it.
 *
 * **The allowlists were derived from the REAL write set, and this file proves it by running the
 * real code.** Every staff-side write to these collections lives in `src/lib/appointments.ts`,
 * `inquiries.ts` and `documentRequests.ts` (nothing in a component writes them directly), and the
 * emulator half below calls those exact functions — under a signed-in staff identity, against the
 * deployed-shape `firestore.rules` the emulator loads — rather than replicas of their payloads. A
 * replica would drift; the function cannot. **A too-narrow list does not fail loudly in production:
 * it is a `permission-denied` on a button a customer is waiting on.**
 */

const RULES = readFileSync(join(process.cwd(), 'firestore.rules'), 'utf8');

/** The field list inside `function <name>() { return changedKeys().hasOnly([...]); }`. */
const allowlist = (name: string): string[] => {
  const m = RULES.match(new RegExp(`function ${name}\\(\\)\\s*\\{[^}]*?hasOnly\\(\\[([^\\]]*)\\]`));
  if (!m) throw new Error(`${name}() not found in firestore.rules`);
  return m[1]
    .split(',')
    .map((s) => s.trim().replace(/^["']|["']$/g, ''))
    .filter(Boolean)
    .sort();
};

/** The body of `match /<path> { ... }` up to the first closing brace at its own indentation. */
const matchBlock = (path: string): string => {
  const start = RULES.indexOf(`match /${path} {`);
  if (start === -1) throw new Error(`match /${path} not found`);
  return RULES.slice(start, RULES.indexOf('\n    }', start));
};

describe('Q68 — the allowlists exist, are wired, and name exactly the real write set', () => {
  it('appointments: status transitions, the staff note, the staff-side dismiss', () => {
    expect(allowlist('staffAppointmentUpdateAllowed')).toEqual(
      // nextReplyBy / lastReplyAt: the reply thread's turn (team QA 2026-10-25, staffReplyTurnAllowed()).
      ['approvedAt', 'cancelledAt', 'completedAt', 'dismissedByStaff', 'handledBy', 'lastReplyAt', 'nextReplyBy', 'responseNote', 'status', 'updatedAt'],
    );
    const update = matchBlock('appointments/{docId}').match(/allow update:[^;]*;/)?.[0] ?? '';
    expect(update).toContain('(isStaff() && staffAppointmentUpdateAllowed())');
    // The customer's own three paths are unchanged, and the bare grant is gone from UPDATE (read
    // keeps `|| isStaff()` on purpose -- staff must see every appointment to action it).
    expect(update).toContain('appointmentOwnerCancel() || appointmentOwnerDismiss() || appointmentOwnerReschedule() || appointmentOwnerReply()');
    expect(update).not.toMatch(/\|\|\s*isStaff\(\);/);
  });

  it('inquiries: the response, its status, the staff-side dismiss', () => {
    expect(allowlist('staffInquiryUpdateAllowed')).toEqual(['dismissedByStaff', 'handledBy', 'lastReplyAt', 'nextReplyBy', 'resolvedAt', 'respondedAt', 'response', 'status', 'updatedAt']);
    const block = matchBlock('inquiries/{docId}');
    // The customer's reply and follow-up branches come first (replyThreadRules.test.ts executes them).
    expect(block).toContain('allow update: if inquiryOwnerReply() || inquiryOwnerFollowUp() || (isStaff() && staffInquiryUpdateAllowed());');
  });

  it('documentRequests: the response fields and the staff-side dismiss', () => {
    expect(allowlist('documentRequestResponseAllowed')).toEqual(
      ['dismissedByStaff', 'respondedAt', 'respondedBy', 'respondedByName', 'staffNote', 'status', 'updatedAt'],
    );
    const block = matchBlock('documentRequests/{docId}');
    // Since 2026-10-03 the update rule is OR'd with the customer's own cancel branch
    // (documentRequestCancelRules.test.ts pins that half); the staff half must still be exactly this.
    expect(block.replace(/\s+/g, ' ')).toContain(
      'allow update: if (canManageFinancials() && documentRequestResponseAllowed()) ||',
    );
  });
});

// ── Emulator half: the real lib functions, as a real signed-in staff member ─────────────────────
const hasEmulator = !!process.env.FIRESTORE_EMULATOR_HOST;
const PROJECT = process.env.GCLOUD_PROJECT ?? 'demo-philview-rules-test';

const { current } = vi.hoisted(() => ({ current: { db: undefined as unknown, uid: '' } }));

// The lib helpers import `db` from firebaseClient, which would otherwise initialise the PRODUCTION
// app. A getter lets each test swap in an emulator client signed in as a different role.
vi.mock('@/lib/firebaseClient', () => ({
  get db() {
    return current.db;
  },
  // handledByStamp() reads the signer; the rules accept a stamp only with the writer's own uid.
  get auth() {
    return { currentUser: current.uid ? { uid: current.uid, displayName: null, email: `${current.uid}@example.invalid` } : null };
  },
}));
// Notifications go through /api/notify-role over fetch; nothing here is about them.
vi.mock('@/lib/notifications', () => ({
  createNotification: vi.fn(async () => {}),
  createNotificationsForRole: vi.fn(async () => {}),
}));

describe.skipIf(!hasEmulator)('Q68 — enforced by the emulator against the real write paths', () => {
  type ClientDb = import('firebase/firestore').Firestore;
  const apps: import('firebase/app').FirebaseApp[] = [];
  const clients = new Map<string, ClientDb>();
  let admin: import('firebase-admin/firestore').Firestore;
  let fs: typeof import('firebase/firestore');
  let appointments: typeof import('@/lib/appointments');
  let inquiries: typeof import('@/lib/inquiries');
  let documentRequests: typeof import('@/lib/documentRequests');

  const as = (uid: string) => {
    current.db = clients.get(uid);
    current.uid = uid;
  };
  const adminData = async (path: string) => (await admin.doc(path).get()).data()!;

  beforeAll(async () => {
    const adminApp = await import('firebase-admin/app');
    const app = adminApp.getApps().length > 0 ? adminApp.getApps()[0]! : adminApp.initializeApp({ projectId: PROJECT });
    admin = (await import('firebase-admin/firestore')).getFirestore(app);

    const { initializeApp } = await import('firebase/app');
    fs = await import('firebase/firestore');
    const [host, port] = process.env.FIRESTORE_EMULATOR_HOST!.split(':');
    for (const uid of ['q68-broker', 'q68-accountant', 'q68-marketing', 'q68-client']) {
      const clientApp = initializeApp({ projectId: PROJECT, apiKey: 'emulator' }, `q68-${uid}`);
      const db = fs.getFirestore(clientApp);
      fs.connectFirestoreEmulator(db, host, Number(port), { mockUserToken: { sub: uid } });
      apps.push(clientApp);
      clients.set(uid, db);
    }

    await Promise.all([
      admin.doc('users/q68-broker').set({ role: 'broker', name: 'Q68 Broker' }),
      admin.doc('users/q68-accountant').set({ role: 'accountant', name: 'Q68 Accountant' }),
      admin.doc('users/q68-marketing').set({ role: 'marketing', name: 'Q68 Marketing' }),
      admin.doc('users/q68-client').set({ role: 'client', name: 'Q68 Client', archived: false }),
    ]);

    appointments = await import('@/lib/appointments');
    inquiries = await import('@/lib/inquiries');
    documentRequests = await import('@/lib/documentRequests');
  }, 30_000);

  afterAll(async () => {
    const { deleteApp } = await import('firebase/app');
    await Promise.all(apps.map((a) => deleteApp(a)));
  });

  const seedAppointment = (id: string) =>
    admin.doc(`appointments/${id}`).set({
      userId: 'q68-client', clientName: 'Q68 Client', clientEmail: 'q68@example.invalid',
      propertyName: 'Tierra Vista', date: '2026-10-01', time: '10:00', status: 'Pending', department: 'broker',
    });
  const seedInquiry = (id: string) =>
    admin.doc(`inquiries/${id}`).set({
      userId: 'q68-client', clientName: 'Q68 Client', subject: 'Viewing', message: 'Is Saturday open?',
      status: 'Open', department: 'broker',
    });
  const seedDocumentRequest = (id: string) =>
    admin.doc(`documentRequests/${id}`).set({
      customerId: 'q68-client', customerName: 'Q68 Client', documentType: 'Contract', status: 'pending',
    });

  describe('every real staff write still succeeds', () => {
    it('appointments: confirm with a note, complete, cancel, dismiss, restore — as each staff role', async () => {
      await seedAppointment('q68-appt-1');
      as('q68-broker');
      await appointments.updateAppointmentStatus('q68-appt-1', 'Confirmed', 'See you Saturday');
      await appointments.updateAppointmentStatus('q68-appt-1', 'Completed');
      as('q68-accountant');
      await appointments.updateAppointmentStatus('q68-appt-1', 'Cancelled', 'Double-booked');
      as('q68-marketing');
      await appointments.updateAppointmentStatus('q68-appt-1', 'Confirmed');
      as('q68-broker');
      await appointments.dismissAppointmentForStaff('q68-appt-1');
      await appointments.restoreAppointmentForStaff('q68-appt-1');

      expect(await adminData('appointments/q68-appt-1')).toMatchObject({
        handledBy: 'q68-marketing',
        status: 'Confirmed', responseNote: 'Double-booked', dismissedByStaff: false, userId: 'q68-client',
      });
    }, 30_000);

    it('inquiries: respond, mark resolved, dismiss, restore — as each staff role', async () => {
      await seedInquiry('q68-inq-1');
      as('q68-broker');
      expect(
        await inquiries.sendInquiryResponse({ id: 'q68-inq-1', userId: 'q68-client' }, 'Yes, 10 AM works.', 'In Progress'),
      ).toBe('sent');
      as('q68-marketing');
      await inquiries.respondToInquiry('q68-inq-1', 'Yes, 10 AM works.', 'Resolved');
      as('q68-accountant');
      await inquiries.dismissInquiryForStaff('q68-inq-1');
      await inquiries.restoreInquiryForStaff('q68-inq-1');

      expect(await adminData('inquiries/q68-inq-1')).toMatchObject({
        response: 'Yes, 10 AM works.', status: 'Resolved', dismissedByStaff: false, userId: 'q68-client',
      });
      // The history row the lib writes alongside is untouched by Q68 and still lands.
      expect((await admin.collection('inquiries/q68-inq-1/responses').get()).size).toBe(2);
    }, 30_000);

    it('documentRequests: approve with a note, deliver with none, dismiss, restore — as the accountant', async () => {
      await seedDocumentRequest('q68-doc-1');
      as('q68-accountant');
      await documentRequests.respondToDocumentRequest('q68-doc-1', 'approved', {
        staffNote: 'Ready Monday', respondedBy: 'q68-accountant', respondedByName: 'Q68 Accountant',
        notifyUid: 'q68-client', documentType: 'Contract',
      });
      await documentRequests.respondToDocumentRequest('q68-doc-1', 'delivered', { notifyUid: 'q68-client' });
      await documentRequests.dismissDocumentRequestForStaff('q68-doc-1');
      await documentRequests.restoreDocumentRequestForStaff('q68-doc-1');

      expect(await adminData('documentRequests/q68-doc-1')).toMatchObject({
        status: 'delivered', customerId: 'q68-client', dismissedByStaff: false,
      });
    }, 30_000);

    it("the customer's own appointment paths are unchanged: cancel, reschedule, dismiss", async () => {
      await seedAppointment('q68-appt-2');
      as('q68-client');
      await appointments.cancelAppointment('q68-appt-2');
      await appointments.rescheduleAppointment('q68-appt-2', '2030-10-08', '14:00');
      await appointments.dismissAppointmentForClient('q68-appt-2');
      expect(await adminData('appointments/q68-appt-2')).toMatchObject({
        status: 'Pending', date: '2030-10-08', dismissedByClient: true,
      });
    }, 30_000);
  });

  describe('and what Q68 exists to stop is refused', () => {
    const rejects = (p: Promise<unknown>) => expect(p).rejects.toMatchObject({ code: 'permission-denied' });

    // Security review 2026-10-22: the inquiry dates are the server's clock, never a typed date.
    it('staff cannot backdate an inquiry answer, or resolve-stamp one that is not Resolved', async () => {
      await seedInquiry('q68-inq-dates');
      as('q68-broker');
      const ref = fs.doc(current.db as ClientDb, 'inquiries/q68-inq-dates');
      await rejects(fs.updateDoc(ref, { response: 'Hi', status: 'Resolved', handledBy: 'q68-broker', respondedAt: new Date('2020-01-01'), updatedAt: fs.serverTimestamp() }));
      await rejects(fs.updateDoc(ref, { response: 'Hi', status: 'In Progress', handledBy: 'q68-broker', resolvedAt: fs.serverTimestamp(), updatedAt: fs.serverTimestamp() }));
      await fs.updateDoc(ref, { response: 'Hi', status: 'Resolved', handledBy: 'q68-broker', respondedAt: fs.serverTimestamp(), resolvedAt: fs.serverTimestamp(), updatedAt: fs.serverTimestamp() });
    }, 30_000);

    // Mock defense 2026-10-21: Philip booked 2:00 AM and times already past.
    it('a customer cannot book or reschedule outside office hours, on a weekend, or in the past', async () => {
      as('q68-client');
      const book = (date: string, time: string) =>
        fs.addDoc(fs.collection(current.db as ClientDb, 'appointments'), {
          userId: 'q68-client', clientName: 'Q68 Client', propertyName: 'Consultation', date, time,
          status: 'Pending', department: 'broker',
        });
      await expect(book('2030-10-08', '10:00')).resolves.toBeDefined();
      await expect(book('2030-10-08', '17:00')).resolves.toBeDefined();
      await rejects(book('2030-10-08', '02:00'));
      await rejects(book('2030-10-08', '17:30'));
      await rejects(book('2030-10-12', '10:00'));
      await rejects(book('2026-10-01', '10:00'));
      await rejects(book('2030-10-08', '10am'));

      await seedAppointment('q68-appt-hours');
      await rejects(appointments.rescheduleAppointment('q68-appt-hours', '2030-10-08', '02:00'));
      await appointments.rescheduleAppointment('q68-appt-hours', '2030-10-09', '09:30');
      expect(await adminData('appointments/q68-appt-hours')).toMatchObject({ date: '2030-10-09', time: '09:30' });
    }, 30_000);

    // One buyer per house (Bench, 2026-10-25): no booking on a house that is not Available.
    it('a customer cannot book a house that is reserved or sold', async () => {
      await admin.doc('properties/q68-open').set({ name: 'Open House', status: 'Available' });
      await admin.doc('properties/q68-taken').set({ name: 'Taken House', status: 'Reserved' });
      as('q68-client');
      const book = (propertyId: string) =>
        fs.addDoc(fs.collection(current.db as ClientDb, 'appointments'), {
          userId: 'q68-client', clientName: 'Q68 Client', propertyId, propertyName: 'X', date: '2030-10-08', time: '10:00',
          status: 'Pending', department: 'broker',
        });
      await expect(book('q68-open')).resolves.toBeDefined();
      await expect(book('n/a')).resolves.toBeDefined();
      await expect(book('')).resolves.toBeDefined();
      await rejects(book('q68-taken'));
    }, 30_000);

    it('a staff member cannot repoint an appointment at another customer', async () => {
      await seedAppointment('q68-appt-3');
      as('q68-broker');
      await rejects(fs.updateDoc(fs.doc(current.db as ClientDb, 'appointments/q68-appt-3'), { userId: 'someone-else' }));
      // Smuggling it in beside a legitimate field does not help: hasOnly judges the whole diff.
      await rejects(
        fs.updateDoc(fs.doc(current.db as ClientDb, 'appointments/q68-appt-3'), {
          status: 'Confirmed', clientEmail: 'attacker@example.invalid',
        }),
      );
      expect((await adminData('appointments/q68-appt-3')).userId).toBe('q68-client');
    }, 30_000);

    it("a marketing coordinator cannot rewrite who an inquiry belongs to or where it is routed", async () => {
      await seedInquiry('q68-inq-2');
      as('q68-marketing');
      await rejects(fs.updateDoc(fs.doc(current.db as ClientDb, 'inquiries/q68-inq-2'), { userId: 'someone-else' }));
      await rejects(
        fs.updateDoc(fs.doc(current.db as ClientDb, 'inquiries/q68-inq-2'), { response: 'x', department: 'marketing' }),
      );
      expect(await adminData('inquiries/q68-inq-2')).toMatchObject({ userId: 'q68-client', department: 'broker' });
    }, 30_000);

    it("the accountant cannot reassign a document request's customer", async () => {
      await seedDocumentRequest('q68-doc-2');
      as('q68-accountant');
      await rejects(
        fs.updateDoc(fs.doc(current.db as ClientDb, 'documentRequests/q68-doc-2'), { customerId: 'someone-else' }),
      );
      expect((await adminData('documentRequests/q68-doc-2')).customerId).toBe('q68-client');
    }, 30_000);

    // QA 2026-10-13 (Q89). The client sheet used to save typed-in balances; making its fields
    // read-only on screen is not a control, this rule is.
    it("the accountant cannot set a customer's balance fields, alone or beside a contact edit", async () => {
      await admin.doc('users/q68-client').set({ role: 'client', name: 'Q68 Client', archived: false, available: 100, credits: 100, debits: 0 });
      as('q68-accountant');
      const customer = fs.doc(current.db as ClientDb, 'users/q68-client');
      const outcomes: string[] = [];
      for (const field of ['available', 'credits', 'debits', 'balance', 'transactions']) {
        outcomes.push(
          await fs.updateDoc(customer, { [field]: field === 'transactions' ? [] : 12_312_312 }).then(
            () => `${field}: WRITTEN`,
            (error: { code?: string }) => `${field}: ${error.code}`,
          ),
        );
      }
      expect(outcomes).toEqual(['available', 'credits', 'debits', 'balance', 'transactions'].map((f) => `${f}: permission-denied`));
      await rejects(fs.updateDoc(customer, { phone: '0917 000 0000', available: 12_312_312 }));
      expect(await adminData('users/q68-client')).toMatchObject({ available: 100, credits: 100 });
    }, 30_000);

    it('control: the accountant can still edit contact details and archive', async () => {
      as('q68-accountant');
      const customer = fs.doc(current.db as ClientDb, 'users/q68-client');
      await fs.updateDoc(customer, { name: 'Q68 Client', email: 'q68@example.invalid', phone: '0917 000 0000', contact: '' });
      await fs.updateDoc(customer, { archived: true, archivedAt: 'now', restoredAt: null });
      await fs.updateDoc(customer, { archived: false, archivedAt: null, restoredAt: 'now' });
      expect(await adminData('users/q68-client')).toMatchObject({ phone: '0917 000 0000', archived: false, available: 100 });
    }, 30_000);

    // 2026-10-18 scope audit: archiving now also disables sign-in, so the accountant's edit and
    // archive rights must stop at customer records -- never a colleague's or a director's.
    it('a staff member cannot stamp someone else as the handler', async () => {
      await seedAppointment('q68-appt-5');
      await seedInquiry('q68-inq-5');
      as('q68-broker');
      await rejects(fs.updateDoc(fs.doc(current.db as ClientDb, 'appointments/q68-appt-5'), { status: 'Confirmed', handledBy: 'q68-marketing' }));
      await rejects(fs.updateDoc(fs.doc(current.db as ClientDb, 'inquiries/q68-inq-5'), { response: 'x', handledBy: 'q68-accountant' }));
      // A status change must carry the writer's own stamp: missing or stale is refused too.
      await rejects(fs.updateDoc(fs.doc(current.db as ClientDb, 'appointments/q68-appt-5'), { status: 'Confirmed' }));
      await rejects(fs.updateDoc(fs.doc(current.db as ClientDb, 'inquiries/q68-inq-5'), { response: 'x', status: 'Resolved' }));
      await fs.updateDoc(fs.doc(current.db as ClientDb, 'appointments/q68-appt-5'), { status: 'Confirmed', handledBy: 'q68-broker' });
    }, 30_000);

    it("the accountant cannot edit or archive a staff member's record", async () => {
      await admin.doc('users/q68-broker').set({ role: 'broker', name: 'Q68 Broker', archived: false });
      as('q68-accountant');
      const staff = fs.doc(current.db as ClientDb, 'users/q68-broker');
      await rejects(fs.updateDoc(staff, { archived: true, archivedAt: 'now', restoredAt: null }));
      await rejects(fs.updateDoc(staff, { email: 'someone-else@example.invalid' }));
      expect(await adminData('users/q68-broker')).toMatchObject({ archived: false });
    }, 30_000);

    // B104: every allowlist used the diff's changedKeys(), which ignores ADDED keys.
    it('B104: a field the record does not have yet cannot be added past an allowlist', async () => {
      await admin.doc('users/q68-client').set({ role: 'client', name: 'Q68 Client', archived: false });
      as('q68-accountant');
      const customer = fs.doc(current.db as ClientDb, 'users/q68-client');
      await rejects(fs.updateDoc(customer, { balance: 12_312_312 }));
      await rejects(fs.updateDoc(customer, { phone: '0917 000 0000', transactions: [] }));

      await seedAppointment('q68-appt-4');
      as('q68-broker');
      await rejects(fs.updateDoc(fs.doc(current.db as ClientDb, 'appointments/q68-appt-4'), { status: 'Confirmed', clientPhone: '0917' }));
      await seedInquiry('q68-inq-3');
      await rejects(fs.updateDoc(fs.doc(current.db as ClientDb, 'inquiries/q68-inq-3'), { response: 'x', assignedTo: 'q68-broker' }));

      as('q68-client');
      const self = fs.doc(current.db as ClientDb, 'users/q68-client');
      await rejects(fs.updateDoc(self, { balance: 5_000 }));
      await rejects(fs.updateDoc(self, { name: 'Q68 Client', isDemo: true }));
      await rejects(fs.updateDoc(self, { archived: fs.deleteField() }));
      expect(await adminData('users/q68-client')).toEqual({ role: 'client', name: 'Q68 Client', archived: false });
    }, 30_000);

    it("B104 control: a customer's sign-in backfill and the staff sign-in write still land", async () => {
      await admin.doc('users/q68-client').set({ role: 'client', name: 'Q68 Client', archived: false });
      as('q68-client');
      // Exactly what every installed APK merges on sign-in (FirestoreRepository.ensureUserProfile).
      await fs.setDoc(
        fs.doc(current.db as ClientDb, 'users/q68-client'),
        { name: 'Q68 Client', email: 'q68@example.invalid', transactions: [], balance: 0, credits: 0.0, debits: 0.0, available: 0.0 },
        { merge: true },
      );
      // A changed money value is still refused for the customer.
      await rejects(fs.updateDoc(fs.doc(current.db as ClientDb, 'users/q68-client'), { balance: 10 }));

      await admin.doc('users/q68-broker').set({ role: 'broker', name: 'Q68 Broker', archived: false });
      as('q68-broker');
      const { ensureUserProfile } = await import('@/lib/userProfile');
      await ensureUserProfile('q68-broker', { allowWrite: true });
      expect(await adminData('users/q68-broker')).toMatchObject({ balance: 0, available: 0 });
    }, 30_000);

    it('control: a broker still cannot answer a document request at all (unchanged role gate)', async () => {
      await seedDocumentRequest('q68-doc-3');
      as('q68-broker');
      await rejects(
        documentRequests.respondToDocumentRequest('q68-doc-3', 'approved', { notifyUid: 'q68-client' }),
      );
    }, 30_000);
  });
});
