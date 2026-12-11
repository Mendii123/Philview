import { describe, it, expect, beforeAll, vi } from 'vitest';
import type { Firestore } from 'firebase-admin/firestore';

// Real integration test against the Firestore emulator (FIRESTORE_EMULATOR_HOST), not a
// mocked unit test — it exercises the actual runTransaction claim/race logic and the
// validation guards added for B7/B8, which a fully-mocked firestore module can't verify.
// Skipped by default (including in plain `npm run test`) since it needs the emulator running.
// Run via: firebase emulators:exec --only firestore "npx vitest run src/__tests__/approve-pending-route.test.ts"
const hasEmulator = !!process.env.FIRESTORE_EMULATOR_HOST;

// Stable refs (vi.hoisted) so the staff_account block can assert what the route asked Auth to do.
const authMocks = vi.hoisted(() => ({
  createUser: vi.fn(async (input: { email: string; displayName: string; password: string }) => ({
    uid: `staff-uid-${input.email.split('@')[0]}`,
  })),
  setCustomUserClaims: vi.fn(async () => {}),
}));

// The account's temporary-password mark asks Auth for passwordUpdatedAt over the network; the
// tests pin what is written, not that call (tempPasswordServer is tested on its own).
vi.mock('@/lib/tempPasswordServer', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/tempPasswordServer')>()),
  temporaryPasswordFields: vi.fn(async () => ({ mustChangePassword: true, tempPasswordSetAt: 1_790_000_000_000 })),
}));

vi.mock('firebase-admin/auth', () => ({
  getAuth: vi.fn(() => ({
    verifyIdToken: vi.fn(async (token: string) => ({ uid: token })),
    createUser: authMocks.createUser,
    setCustomUserClaims: authMocks.setCustomUserClaims,
  })),
}));

// The staff_account branch emails through Resend when a key is set. Nothing here may send mail.
const resendSend = vi.hoisted(() => vi.fn<(message: Record<string, unknown>) => Promise<{ error?: { message: string } }>>(async () => ({})));
vi.mock('resend', () => ({
  Resend: function Resend() {
    return { emails: { send: resendSend } };
  },
}));

describe.skipIf(!hasEmulator)('approve-pending route — Firestore emulator integration (B7/B8)', () => {
  let db: Firestore;
  let POST: typeof import('@/app/api/approve-pending/route').POST;

  beforeAll(async () => {
    const { getApps, initializeApp } = await import('firebase-admin/app');
    const { getFirestore } = await import('firebase-admin/firestore');
    const app = getApps().length > 0 ? getApps()[0]! : initializeApp({ projectId: 'demo-philview-rules-test' });
    db = getFirestore(app);
    ({ POST } = await import('@/app/api/approve-pending/route'));
    await db.doc('users/director-1').set({ role: 'director', name: 'Test Director' });
    // No staff activity waits for the Owner (2026-10-21): the submitting accountant carries out its
    // own record, so that accountant is every test's default caller. The Owner decides staff accounts.
    await db.doc('users/owner-1').set({ role: 'owner', name: 'Test Owner' });
    await db.doc('users/accountant-1').set({ role: 'accountant', name: 'Test Accountant' });
    // 30s: hooks default to 10s, not the 5s tests get. This does two dynamic imports
    // plus a Firestore write over a cold gRPC connection, so it is the next thing to
    // time out on a slow runner once the tests themselves were raised.
  }, 30_000);

  const makeRequest = (body: Record<string, unknown>, idToken = 'accountant-1') =>
    new Request('http://localhost/api/approve-pending', {
      method: 'POST',
      headers: { 'content-type': 'application/json', Authorization: `Bearer ${idToken}` },
      body: JSON.stringify(body),
    });

  describe('double-execution race (B7)', () => {
    it('only executes once when two approve requests race for the same pendingId', async () => {
      const customerId = 'race-customer-1';
      const pendingId = 'race-pending-1';
      await db.doc(`users/${customerId}`).set({ role: 'client', name: 'Race Customer', available: 0 });
      await db.doc(`accountBalances/${customerId}`).set({ availableBalance: 0, reservedAmount: 0, totalPaid: 0 });
      await db.doc(`pendingApprovals/${pendingId}`).set({
        type: 'financial_transaction',
        status: 'pending',
        submittedBy: 'accountant-1',
        submittedByName: 'Test Accountant',
        submittedAt: new Date().toISOString(),
        summary: 'Race test transaction',
        data: { customerId, type: 'payment', amount: 500, description: 'Race test payment' },
      });

      const [resA, resB] = await Promise.all([
        POST(makeRequest({ pendingId, action: 'approve' })),
        POST(makeRequest({ pendingId, action: 'approve' })),
      ]);
      const [jsonA, jsonB] = await Promise.all([resA.json(), resB.json()]);

      const statuses = [resA.status, resB.status].sort();
      expect(statuses).toEqual([200, 409]);
      const okResult = resA.status === 200 ? jsonA : jsonB;
      expect(okResult.ok).toBe(true);

      const txSnap = await db.collection('transactions').where('customerId', '==', customerId).get();
      expect(txSnap.size).toBe(1);

      const finalPending = await db.doc(`pendingApprovals/${pendingId}`).get();
      expect(finalPending.data()?.status).toBe('approved');
      expect(finalPending.data()?.processing).toBe(false);
      // 30s for the same reason as the respond-quotation race test: two concurrent
      // runTransaction calls, one of which is meant to abort and retry. This one passed
      // locally, but it is the same shape as the one that timed out under load, and a
      // CI runner is slower — raised pre-emptively rather than after a red build.
    }, 30_000);

    it('rejects a second, later approve attempt after the first already completed', async () => {
      const customerId = 'race-customer-2';
      const pendingId = 'race-pending-2';
      await db.doc(`users/${customerId}`).set({ role: 'client', name: 'Race Customer 2', available: 0 });
      await db.doc(`accountBalances/${customerId}`).set({ availableBalance: 0, reservedAmount: 0, totalPaid: 0 });
      await db.doc(`pendingApprovals/${pendingId}`).set({
        type: 'financial_transaction',
        status: 'pending',
        submittedBy: 'accountant-1',
        submittedByName: 'Test Accountant',
        submittedAt: new Date().toISOString(),
        summary: 'Sequential test transaction',
        data: { customerId, type: 'payment', amount: 250, description: 'Sequential test payment' },
      });

      const res1 = await POST(makeRequest({ pendingId, action: 'approve' }));
      expect(res1.status).toBe(200);

      const res2 = await POST(makeRequest({ pendingId, action: 'approve' }));
      expect(res2.status).toBe(409);

      const txSnap = await db.collection('transactions').where('customerId', '==', customerId).get();
      expect(txSnap.size).toBe(1);
    });
  });

  describe('validation guards (B8)', () => {
    it('refuses a transaction for a record that is not a customer (2026-10-21)', async () => {
      await db.doc('users/staff-target').set({ role: 'broker', name: 'A Broker', available: 0 });
      await db.doc('pendingApprovals/staff-target-tx').set({
        type: 'financial_transaction', status: 'pending', submittedBy: 'accountant-1',
        submittedByName: 'Test Accountant', submittedAt: new Date().toISOString(), summary: 's',
        data: { customerId: 'staff-target', type: 'payment', amount: 1000, description: 'x' },
      });
      expect((await POST(makeRequest({ pendingId: 'staff-target-tx', action: 'approve' }))).status).toBe(400);
      expect((await db.collection('transactions').where('customerId', '==', 'staff-target').get()).size).toBe(0);
      expect((await db.doc('users/staff-target').get()).data()!.available).toBe(0);
    }, 30_000);

    it('refuses an unknown transaction type', async () => {
      await db.doc('users/type-customer').set({ role: 'client', name: 'C', available: 0 });
      await db.doc('pendingApprovals/odd-type-tx').set({
        type: 'financial_transaction', status: 'pending', submittedBy: 'accountant-1',
        submittedByName: 'Test Accountant', submittedAt: new Date().toISOString(), summary: 's',
        data: { customerId: 'type-customer', type: 'bonus', amount: 1000, description: 'x' },
      });
      expect((await POST(makeRequest({ pendingId: 'odd-type-tx', action: 'approve' }))).status).toBe(400);
    }, 30_000);

    it('rejects a zero-amount financial transaction with 400 and writes nothing', async () => {
      const customerId = 'invalid-customer-1';
      const pendingId = 'invalid-pending-1';
      await db.doc(`users/${customerId}`).set({ role: 'client', name: 'Invalid Customer', available: 0 });
      await db.doc(`pendingApprovals/${pendingId}`).set({
        type: 'financial_transaction',
        status: 'pending',
        submittedBy: 'accountant-1',
        submittedByName: 'Test Accountant',
        submittedAt: new Date().toISOString(),
        summary: 'Invalid amount test',
        data: { customerId, type: 'payment', amount: 0, description: 'Zero amount' },
      });

      const res = await POST(makeRequest({ pendingId, action: 'approve' }));
      const json = await res.json();

      expect(res.status).toBe(400);
      expect(json.error).toBe('Enter an amount other than zero.');

      const txSnap = await db.collection('transactions').where('customerId', '==', customerId).get();
      expect(txSnap.size).toBe(0);

      // The claim must be released so a corrected retry isn't permanently locked out (B7 interaction).
      const pendingAfter = await db.doc(`pendingApprovals/${pendingId}`).get();
      expect(pendingAfter.data()?.status).toBe('pending');
      expect(pendingAfter.data()?.processing).toBe(false);
    });

    it('accepts a corrected retry after a validation failure', async () => {
      const customerId = 'invalid-customer-2';
      const pendingId = 'invalid-pending-2';
      await db.doc(`users/${customerId}`).set({ role: 'client', name: 'Invalid Customer 2', available: 0 });
      await db.doc(`accountBalances/${customerId}`).set({ availableBalance: 0, reservedAmount: 0, totalPaid: 0 });
      await db.doc(`pendingApprovals/${pendingId}`).set({
        type: 'financial_transaction',
        status: 'pending',
        submittedBy: 'accountant-1',
        submittedByName: 'Test Accountant',
        submittedAt: new Date().toISOString(),
        summary: 'Invalid then valid',
        data: { customerId, type: 'payment', amount: 0, description: 'Zero amount' },
      });

      const badRes = await POST(makeRequest({ pendingId, action: 'approve' }));
      expect(badRes.status).toBe(400);

      await db.doc(`pendingApprovals/${pendingId}`).update({ 'data.amount': 300 });

      const goodRes = await POST(makeRequest({ pendingId, action: 'approve' }));
      expect(goodRes.status).toBe(200);

      const txSnap = await db.collection('transactions').where('customerId', '==', customerId).get();
      expect(txSnap.size).toBe(1);
    });

    it('rejects a payment schedule with an out-of-range down payment percentage', async () => {
      const customerId = 'invalid-customer-3';
      const pendingId = 'invalid-pending-3';
      await db.doc(`users/${customerId}`).set({ role: 'client', name: 'Invalid Customer 3', available: 0 });
      await db.doc(`pendingApprovals/${pendingId}`).set({
        type: 'payment_schedule',
        status: 'pending',
        submittedBy: 'accountant-1',
        submittedByName: 'Test Accountant',
        submittedAt: new Date().toISOString(),
        summary: 'Invalid schedule test',
        data: {
          customerId,
          propertyId: 'prop-1',
          totalPrice: 1000000,
          downPaymentPercentage: 150,
          interestRate: 5,
          termMonths: 60,
          startDate: new Date().toISOString(),
        },
      });

      const res = await POST(makeRequest({ pendingId, action: 'approve' }));
      const json = await res.json();

      expect(res.status).toBe(400);
      expect(json.error).toBe('Down payment percentage must be between 0 and 100.');

      const scheduleSnap = await db.collection('paymentSchedules').where('customerId', '==', customerId).get();
      expect(scheduleSnap.size).toBe(0);
    });
  });

  /**
   * Q59: the production `transactions` and `paymentSchedules` collections are EMPTY, so these two
   * branches had never executed against real Firestore -- only their guards and their race were
   * covered. That is defence-relevant: "the financial path works" rested on unit-mocked maths.
   *
   * These drive the branches to completion and assert the WRITES, not the response code. They
   * cannot run against production (that would create real ledger rows), which is exactly why the
   * emulator is the only place this gap can be closed from this machine.
   */
  describe('a decision clears the reviewers\' "Pending Approval" notices (QA 2026-10-13)', () => {
    const seed = async (pendingId: string) => {
      await db.doc(`users/notice-customer`).set({ role: 'client', name: 'Notice Customer', email: 'n@x.test', available: 0, credits: 0, debits: 0 });
      await db.doc(`pendingApprovals/${pendingId}`).set({
        type: 'financial_transaction', status: 'pending', submittedBy: 'accountant-1',
        submittedByName: 'Test Accountant', submittedAt: new Date().toISOString(), summary: 'Notice payment',
        data: { customerId: 'notice-customer', type: 'payment', amount: 100, description: 'Notice payment' },
      });
      // What the accountant's submit fans out to the owner and the director.
      for (const uid of ['owner-notice', 'director-notice']) {
        await db.collection('notifications').add({ uid, type: 'system', title: 'Transaction Pending Approval', message: 'm', relatedId: pendingId, read: false });
      }
    };
    const titlesFor = async (pendingId: string) =>
      (await db.collection('notifications').where('relatedId', '==', pendingId).get()).docs.map((d) => d.data().title).sort();

    it('carrying out its own record clears the old pending notices and tells the accountant nothing', async () => {
      await seed('notice-pending-1');
      expect((await POST(makeRequest({ pendingId: 'notice-pending-1', action: 'approve' }))).status).toBe(200);
      // What is left is the Owner/Director activity notice (M1): no "Pending Approval", nothing to the accountant.
      const left = (await db.collection('notifications').where('relatedId', '==', 'notice-pending-1').get()).docs.map((d) => d.data());
      expect(left.every((n) => n.title === 'Transaction Recorded' && n.type === 'system')).toBe(true);
      const roles = await Promise.all(left.map(async (n) => (await db.doc(`users/${n.uid}`).get()).data()?.role));
      expect(roles.length).toBeGreaterThan(0);
      expect(roles.every((role) => role === 'owner' || role === 'director')).toBe(true);
    }, 30_000);

    it('nobody else may act on it: not the Owner, not another accountant (2026-10-21)', async () => {
      await seed('notice-pending-o');
      await db.doc('users/accountant-2').set({ role: 'accountant', name: 'Other Accountant' });
      for (const caller of ['owner-1', 'accountant-2']) {
        expect((await POST(makeRequest({ pendingId: 'notice-pending-o', action: 'approve' }, caller))).status).toBe(403);
      }
      expect((await db.doc('pendingApprovals/notice-pending-o').get()).data()?.status).toBe('pending');
    }, 30_000);

    it('a Director can neither approve nor reject an accountant request (2026-10-20)', async () => {
      await seed('notice-pending-d');
      for (const action of ['approve', 'reject']) {
        expect((await POST(makeRequest({ pendingId: 'notice-pending-d', action }, 'director-1'))).status).toBe(403);
      }
      expect((await db.doc('pendingApprovals/notice-pending-d').get()).data()?.status).toBe('pending');
    }, 30_000);

    it('approval also tells the customer their transaction was recorded (QA 2026-10-20)', async () => {
      await seed('notice-pending-c');
      expect((await POST(makeRequest({ pendingId: 'notice-pending-c', action: 'approve' }))).status).toBe(200);
      const customer = (await db.collection('notifications').where('uid', '==', 'notice-customer').get()).docs.map((d) => d.data());
      expect(customer.map((n) => [n.type, n.title])).toContainEqual(['financial', 'Payment Recorded']);
    }, 30_000);

    it('an accountant record cannot be rejected by anyone (nothing waits for approval)', async () => {
      await seed('notice-pending-2');
      for (const caller of ['accountant-1', 'owner-1']) {
        expect((await POST(makeRequest({ pendingId: 'notice-pending-2', action: 'reject', rejectionReason: 'x' }, caller))).status).toBe(403);
      }
      expect((await db.doc('pendingApprovals/notice-pending-2').get()).data()?.status).toBe('pending');
    }, 30_000);
  });

  describe('a reservation fee marks the unit Reserved, a schedule marks it Sold (QA 2026-10-13, team QA 2026-10-26)', () => {
    const seedUnit = async (key: string, propertyStatus: string, lotStatus: string) => {
      await db.doc(`users/reserve-${key}`).set({ role: 'client', name: 'Reserve Buyer', available: 0, credits: 0, debits: 0 });
      await db.doc(`properties/reserve-prop-${key}`).set({ name: 'Reserve House', status: propertyStatus, lotId: `reserve-lot-${key}` });
      await db.doc(`lots/reserve-lot-${key}`).set({ block: 1, lot: 1, status: lotStatus });
    };
    const submit = (key: string, type: string, data: Record<string, unknown>) =>
      db.doc(`pendingApprovals/reserve-pending-${key}`).set({
        type, status: 'pending', submittedBy: 'accountant-1', submittedByName: 'Test Accountant',
        submittedAt: new Date().toISOString(), summary: 'Reserve', data: { customerId: `reserve-${key}`, propertyId: `reserve-prop-${key}`, ...data },
      });
    const statuses = async (key: string) => [
      (await db.doc(`properties/reserve-prop-${key}`).get()).data()!.status,
      (await db.doc(`lots/reserve-lot-${key}`).get()).data()!.status,
    ];

    it('a schedule moves the listing and its parcel from Available to Sold', async () => {
      await seedUnit('s', 'Available', 'available');
      await submit('s', 'payment_schedule', { propertyName: 'Reserve House', totalPrice: 1_000_000, downPaymentPercentage: 20, interestRate: 0, termMonths: 12, startDate: '2026-01-01' });
      expect((await POST(makeRequest({ pendingId: 'reserve-pending-s', action: 'approve' }))).status).toBe(200);
      expect(await statuses('s')).toEqual(['Sold', 'sold']);
    }, 30_000);

    it('a schedule on a house the same customer reserved moves it from Reserved to Sold', async () => {
      await seedUnit('rs', 'Reserved', 'reserved');
      await submit('rs', 'payment_schedule', { propertyName: 'Reserve House', totalPrice: 1_000_000, downPaymentPercentage: 20, interestRate: 0, termMonths: 12, startDate: '2026-01-01' });
      expect((await POST(makeRequest({ pendingId: 'reserve-pending-rs', action: 'approve' }))).status).toBe(200);
      expect(await statuses('rs')).toEqual(['Sold', 'sold']);
    }, 30_000);

    it('a down payment entered as an amount sets the down payment and derives the percentage', async () => {
      await seedUnit('da', 'Available', 'available');
      await submit('da', 'payment_schedule', { propertyName: 'Reserve House', totalPrice: 1_000_000, downPaymentAmount: 150_000, downPaymentPercentage: 15, interestRate: 0, termMonths: 10, startDate: '2026-01-01' });
      expect((await POST(makeRequest({ pendingId: 'reserve-pending-da', action: 'approve' }))).status).toBe(200);
      const sched = (await db.collection('paymentSchedules').where('customerId', '==', 'reserve-da').get()).docs[0]!.data();
      expect(sched.downPayment).toBe(150_000);
      expect(sched.downPaymentPercentage).toBe(15);
      expect(sched.loanAmount).toBe(850_000);

      await seedUnit('db', 'Available', 'available');
      await submit('db', 'payment_schedule', { propertyName: 'Reserve House', totalPrice: 1_000_000, downPaymentAmount: 1_000_001, downPaymentPercentage: 0, interestRate: 0, termMonths: 10, startDate: '2026-01-01' });
      expect((await POST(makeRequest({ pendingId: 'reserve-pending-db', action: 'approve' }))).status).toBe(400);
    }, 30_000);

    it('refuses a schedule on a house another customer already has a schedule on (team QA 2026-10-25)', async () => {
      await seedUnit('d', 'Reserved', 'reserved');
      await db.doc('paymentSchedules/held-by-other').set({ customerId: 'someone-else', customerName: 'Lumen Clifford', propertyId: 'reserve-prop-d' });
      await submit('d', 'payment_schedule', { propertyName: 'Reserve House', totalPrice: 1_000_000, downPaymentPercentage: 20, interestRate: 0, termMonths: 12, startDate: '2026-01-01' });
      const res = await POST(makeRequest({ pendingId: 'reserve-pending-d', action: 'approve' }));
      expect(res.status).toBe(400);
      // Team QA 2026-10-27 (QC-11): the accountant is told WHO holds it and what frees it.
      expect((await res.json()).error).toBe(
        "That property is already taken. Held by Lumen Clifford through a payment schedule. To free it, use Unlink on that customer's Linked Schedules.",
      );
      const mine = await db.collection('paymentSchedules').where('customerId', '==', 'reserve-d').get();
      expect(mine.empty).toBe(true);
    }, 30_000);

    it('refuses a reservation or payment on a house another customer reserved (one buyer per house)', async () => {
      await seedUnit('h', 'Reserved', 'reserved');
      await db.doc('transactions/held-reservation').set({ customerId: 'someone-else', propertyId: 'reserve-prop-h', type: 'reservation', amount: 50_000 });
      await submit('h', 'financial_transaction', { type: 'payment', amount: 1_000, description: 'Payment' });
      expect((await POST(makeRequest({ pendingId: 'reserve-pending-h', action: 'approve' }))).status).toBe(400);
      expect((await db.collection('transactions').where('customerId', '==', 'reserve-h').get()).empty).toBe(true);
      // The other customer's row turned into a refund: a refund is not a hold, so once the house is
      // Available again it is free (since QE-3 a Reserved status alone also closes it).
      await db.doc('transactions/held-reservation').update({ type: 'refund' });
      await db.doc('properties/reserve-prop-h').update({ status: 'Available' });
      expect((await POST(makeRequest({ pendingId: 'reserve-pending-h', action: 'approve' }))).status).toBe(200);
    }, 30_000);

    it('a reservation fee does the same', async () => {
      await seedUnit('r', 'Available', 'available');
      await submit('r', 'financial_transaction', { type: 'reservation', amount: 50_000, description: 'Reservation fee' });
      expect((await POST(makeRequest({ pendingId: 'reserve-pending-r', action: 'approve' }))).status).toBe(200);
      expect(await statuses('r')).toEqual(['Reserved', 'reserved']);
    }, 30_000);

    it('a payment on the house holds it too (team QA 2026-10-26), a refund does not, and Sold never moves back', async () => {
      await seedUnit('p', 'Available', 'available');
      await submit('p', 'financial_transaction', { type: 'payment', amount: 1_000, description: 'Payment' });
      expect((await POST(makeRequest({ pendingId: 'reserve-pending-p', action: 'approve' }))).status).toBe(200);
      expect(await statuses('p')).toEqual(['Reserved', 'reserved']);

      await seedUnit('f', 'Available', 'available');
      await submit('f', 'financial_transaction', { type: 'refund', amount: 1_000, description: 'Refund' });
      expect((await POST(makeRequest({ pendingId: 'reserve-pending-f', action: 'approve' }))).status).toBe(200);
      expect(await statuses('f')).toEqual(['Available', 'available']);

      await seedUnit('x', 'Sold', 'sold');
      await submit('x', 'financial_transaction', { type: 'reservation', amount: 50_000, description: 'Reservation fee' });
      // Team QA 2026-10-27 (batch 5, QE-3): a Sold house nobody holds is closed to a new reservation.
      const refused = await POST(makeRequest({ pendingId: 'reserve-pending-x', action: 'approve' }));
      expect(refused.status).toBe(400);
      expect((await refused.json()).error).toBe('That property is Sold. Only the customer who holds it can be recorded on it.');
      expect(await statuses('x')).toEqual(['Sold', 'sold']);
      expect((await db.collection('transactions').where('customerId', '==', 'reserve-x').get()).empty).toBe(true);
    }, 30_000);
  });

  describe('unlink for non-payment and transfer to another account (team QA 2026-10-26)', () => {
    const seedHeld = async (key: string) => {
      await db.doc(`users/hold-${key}`).set({ role: 'client', name: `Holder ${key}`, available: 100_000, credits: 150_000, debits: 0 });
      await db.doc(`accountBalances/hold-${key}`).set({ availableBalance: 100_000, reservedAmount: 50_000, totalPaid: 100_000, totalDue: 900_000, monthlyDue: 75_000, paymentScheduleId: `sched-${key}` });
      await db.doc(`properties/hold-prop-${key}`).set({ name: 'Held House', status: 'Sold', lotId: `hold-lot-${key}` });
      await db.doc(`lots/hold-lot-${key}`).set({ block: 2, lot: 2, status: 'sold' });
      await db.doc(`paymentSchedules/sched-${key}`).set({ customerId: `hold-${key}`, propertyId: `hold-prop-${key}`, propertyName: 'Held House', totalPrice: 1_000_000, payments: [] });
      await db.doc(`transactions/hold-res-${key}`).set({ customerId: `hold-${key}`, propertyId: `hold-prop-${key}`, type: 'reservation', amount: 50_000, status: 'completed' });
      await db.doc(`transactions/hold-pay-${key}`).set({ customerId: `hold-${key}`, propertyId: `hold-prop-${key}`, type: 'payment', amount: 100_000, status: 'completed' });
    };
    const submitChange = (key: string, type: string, extra: Record<string, unknown> = {}) =>
      db.doc(`pendingApprovals/change-${key}`).set({
        type, status: 'pending', submittedBy: 'accountant-1', submittedByName: 'Test Accountant', submittedAt: new Date().toISOString(), summary: 'Change',
        data: { scheduleId: `sched-${key}`, customerId: `hold-${key}`, customerName: `Holder ${key}`, propertyId: `hold-prop-${key}`, propertyName: 'Held House', ...extra },
      });

    it('unlink leaves the house Reserved, not Available, while another customer still holds it', async () => {
      await seedHeld('o');
      await db.doc('transactions/other-res-o').set({ customerId: 'someone-else', propertyId: 'hold-prop-o', type: 'reservation', amount: 50_000, status: 'completed' });
      await submitChange('o', 'schedule_cancellation', { reason: 'Non-payment' });
      expect((await POST(makeRequest({ pendingId: 'change-o', action: 'approve' }))).status).toBe(200);
      expect([(await db.doc('properties/hold-prop-o').get()).data()!.status, (await db.doc('lots/hold-lot-o').get()).data()!.status]).toEqual(['Reserved', 'reserved']);
    }, 30_000);

    it('unlinks a permanently deleted customer leftover schedule, and writes them no notice', async () => {
      await seedHeld('d');
      await db.doc('users/hold-d').delete();
      await submitChange('d', 'schedule_cancellation', { reason: 'Non-payment' });
      expect((await POST(makeRequest({ pendingId: 'change-d', action: 'approve' }))).status).toBe(200);
      expect((await db.doc('paymentSchedules/sched-d').get()).exists).toBe(false);
      expect((await db.doc('properties/hold-prop-d').get()).data()!.status).toBe('Available');
      expect((await db.collection('notifications').where('uid', '==', 'hold-d').get()).empty).toBe(true);
    }, 30_000);

    it('unlink keeps the history, frees the house and clears the dues', async () => {
      await seedHeld('u');
      await submitChange('u', 'schedule_cancellation', { reason: 'Non-payment' });
      expect((await POST(makeRequest({ pendingId: 'change-u', action: 'approve' }))).status).toBe(200);
      expect((await db.doc('paymentSchedules/sched-u').get()).exists).toBe(false);
      const kept = (await db.doc('cancelledSchedules/sched-u').get()).data()!;
      expect(kept.customerId).toBe('hold-u');
      expect(kept.cancellationReason).toBe('Non-payment');
      const pay = (await db.doc('transactions/hold-pay-u').get()).data()!;
      expect(pay.amount).toBe(100_000);
      expect(pay.releasedAt).toBeTruthy();
      expect([(await db.doc('properties/hold-prop-u').get()).data()!.status, (await db.doc('lots/hold-lot-u').get()).data()!.status]).toEqual(['Available', 'available']);
      const bal = (await db.doc('accountBalances/hold-u').get()).data()!;
      expect([bal.totalDue, bal.monthlyDue, bal.paymentScheduleId, bal.totalPaid]).toEqual([0, 0, null, 100_000]);
      const notices = (await db.collection('notifications').where('uid', '==', 'hold-u').get()).docs.map((d) => d.data().title);
      expect(notices).toContain('Payment Schedule Cancelled');

      // The released rows no longer hold the house: another customer may now reserve it.
      await db.doc('users/next-buyer-u').set({ role: 'client', name: 'Next Buyer', available: 0, credits: 0, debits: 0 });
      await db.doc('pendingApprovals/next-buyer-u').set({
        type: 'financial_transaction', status: 'pending', submittedBy: 'accountant-1', submittedByName: 'Test Accountant', submittedAt: new Date().toISOString(), summary: 'Next',
        data: { customerId: 'next-buyer-u', propertyId: 'hold-prop-u', type: 'reservation', amount: 20_000, description: 'Reservation' },
      });
      expect((await POST(makeRequest({ pendingId: 'next-buyer-u', action: 'approve' }))).status).toBe(200);
    }, 30_000);

    it('cancel reservation (team QA 2026-10-27, batch 5, QE-1) releases the rows, keeps the money and frees the house', async () => {
      await db.doc('users/res-c').set({ role: 'client', name: 'Ernest', available: 0, credits: 60_000, debits: 0 });
      await db.doc('accountBalances/res-c').set({ availableBalance: 10_000, reservedAmount: 50_000, totalPaid: 10_000 });
      await db.doc('properties/res-prop-c').set({ name: 'Malolos Home II', status: 'Reserved', lotId: 'res-lot-c' });
      await db.doc('lots/res-lot-c').set({ block: 8, lot: 10, status: 'reserved' });
      await db.doc('transactions/res-c-1').set({ customerId: 'res-c', propertyId: 'res-prop-c', type: 'reservation', amount: 50_000, status: 'completed' });
      await db.doc('transactions/res-c-2').set({ customerId: 'res-c', propertyId: 'res-prop-c', type: 'payment', amount: 10_000, status: 'completed' });
      const cancel = (id: string, data: Record<string, unknown>) => db.doc(`pendingApprovals/${id}`).set({
        type: 'reservation_cancellation', status: 'pending', submittedBy: 'accountant-1', submittedByName: 'Test Accountant', submittedAt: new Date().toISOString(), summary: 'Cancel',
        data: { customerId: 'res-c', customerName: 'Ernest', propertyId: 'res-prop-c', propertyName: 'Malolos Home II', ...data },
      });
      await cancel('cancel-c', {});
      expect((await POST(makeRequest({ pendingId: 'cancel-c', action: 'approve' }))).status).toBe(200);
      for (const id of ['res-c-1', 'res-c-2']) {
        const row = (await db.doc(`transactions/${id}`).get()).data()!;
        expect(row.releasedAt).toBeTruthy();
        expect(row.releasedReason).toBe('Reservation cancelled');
      }
      expect([(await db.doc('properties/res-prop-c').get()).data()!.status, (await db.doc('lots/res-lot-c').get()).data()!.status]).toEqual(['Available', 'available']);
      const bal = (await db.doc('accountBalances/res-c').get()).data()!;
      expect([bal.availableBalance, bal.reservedAmount, bal.totalPaid]).toEqual([10_000, 50_000, 10_000]);
      const notices = (await db.collection('notifications').where('uid', '==', 'res-c').get()).docs.map((d) => d.data().title);
      expect(notices).toContain('Reservation Cancelled');

      // Nothing left to cancel now.
      await cancel('cancel-c-again', {});
      const again = await POST(makeRequest({ pendingId: 'cancel-c-again', action: 'approve' }));
      expect(again.status).toBe(400);
      expect((await again.json()).error).toBe('That customer has no reservation or payment on this house.');
    }, 30_000);

    it('a release corrects a house wrongly shown Available while another customer still holds it', async () => {
      await db.doc('users/drift-c').set({ role: 'client', name: 'Drifta', available: 5, credits: 5, debits: 0 });
      await db.doc('accountBalances/drift-c').set({ availableBalance: 5, reservedAmount: 0, totalPaid: 5 });
      await db.doc('properties/drift-prop').set({ name: 'Tierra Vista', status: 'Available', lotId: 'drift-lot' });
      await db.doc('lots/drift-lot').set({ block: 14, lot: 4, status: 'available' });
      await db.doc('transactions/drift-mine').set({ customerId: 'drift-c', propertyId: 'drift-prop', type: 'payment', amount: 5, status: 'completed' });
      await db.doc('transactions/drift-other').set({ customerId: 'someone-else', propertyId: 'drift-prop', type: 'reservation', amount: 500_000, status: 'completed' });
      await db.doc('pendingApprovals/drift-void').set({
        type: 'transaction_void', status: 'pending', submittedBy: 'accountant-1', submittedByName: 'Test Accountant', submittedAt: new Date().toISOString(), summary: 'Void',
        data: { transactionId: 'drift-mine', customerId: 'drift-c', propertyId: 'drift-prop', transactionType: 'payment', amount: 5, reason: 'Test' },
      });
      expect((await POST(makeRequest({ pendingId: 'drift-void', action: 'approve' }))).status).toBe(200);
      expect([(await db.doc('properties/drift-prop').get()).data()!.status, (await db.doc('lots/drift-lot').get()).data()!.status]).toEqual(['Reserved', 'reserved']);
    }, 30_000);

    it('void (team QA batch 6, QF-11) reverses the balance effect, keeps the row and frees the house', async () => {
      await db.doc('users/void-c').set({ role: 'client', name: 'Voida', available: 10_000, credits: 60_000, debits: 0 });
      await db.doc('accountBalances/void-c').set({ availableBalance: 10_000, reservedAmount: 50_000, totalPaid: 10_000 });
      await db.doc('properties/void-prop').set({ name: 'Le Top House', status: 'Reserved', lotId: 'void-lot' });
      await db.doc('lots/void-lot').set({ block: 8, lot: 11, status: 'reserved' });
      await db.doc('transactions/void-res').set({ customerId: 'void-c', propertyId: 'void-prop', type: 'reservation', amount: 50_000, status: 'completed' });
      await db.doc('transactions/void-pay').set({ customerId: 'void-c', propertyId: 'void-prop', type: 'payment', amount: 10_000, status: 'completed' });
      const submitVoid = (id: string, data: Record<string, unknown>) => db.doc(`pendingApprovals/${id}`).set({
        type: 'transaction_void', status: 'pending', submittedBy: 'accountant-1', submittedByName: 'Test Accountant', submittedAt: new Date().toISOString(), summary: 'Void',
        data: { customerId: 'void-c', customerName: 'Voida', propertyId: 'void-prop', propertyName: 'Le Top House', reason: 'Entered twice', ...data },
      });

      // The payment first: the balance and total paid drop, the reservation still holds the house.
      // The record's own claims (type, amount, house) are ignored: the ledger row wins.
      await submitVoid('void-1', { transactionId: 'void-pay', transactionType: 'refund', amount: 999_999, propertyId: 'elsewhere' });
      expect((await POST(makeRequest({ pendingId: 'void-1', action: 'approve' }))).status).toBe(200);
      const record = (await db.doc('pendingApprovals/void-1').get()).data()!.data;
      expect([record.transactionType, record.amount, record.propertyId]).toEqual(['payment', 10_000, 'void-prop']);
      const pay = (await db.doc('transactions/void-pay').get()).data()!;
      expect([pay.status, pay.voidReason, pay.amount]).toEqual(['voided', 'Entered twice', 10_000]);
      expect(pay.releasedAt).toBeTruthy();
      let bal = (await db.doc('accountBalances/void-c').get()).data()!;
      expect([bal.availableBalance, bal.reservedAmount, bal.totalPaid]).toEqual([0, 50_000, 0]);
      expect((await db.doc('properties/void-prop').get()).data()!.status).toBe('Reserved');

      // Then the reservation: nothing holds the house any more.
      await submitVoid('void-2', { transactionId: 'void-res', transactionType: 'reservation', amount: 50_000 });
      expect((await POST(makeRequest({ pendingId: 'void-2', action: 'approve' }))).status).toBe(200);
      bal = (await db.doc('accountBalances/void-c').get()).data()!;
      expect([bal.availableBalance, bal.reservedAmount, bal.totalPaid]).toEqual([0, 0, 0]);
      const user = (await db.doc('users/void-c').get()).data()!;
      expect([user.credits, user.debits, user.available]).toEqual([0, 0, 0]);
      expect([(await db.doc('properties/void-prop').get()).data()!.status, (await db.doc('lots/void-lot').get()).data()!.status]).toEqual(['Available', 'available']);
      const notices = (await db.collection('notifications').where('uid', '==', 'void-c').get()).docs.map((d) => d.data().title);
      expect(notices).toContain('Transaction Voided');

      // A voided row cannot be voided again, another customer's row is refused, and a reason is required.
      await submitVoid('void-3', { transactionId: 'void-pay', transactionType: 'payment', amount: 10_000 });
      const again = await POST(makeRequest({ pendingId: 'void-3', action: 'approve' }));
      expect(again.status).toBe(400);
      expect((await again.json()).error).toBe('Only a completed transaction can be voided.');
      await db.doc('transactions/other-row').set({ customerId: 'someone-else', type: 'payment', amount: 5, status: 'completed' });
      await submitVoid('void-4', { transactionId: 'other-row', transactionType: 'payment', amount: 5 });
      expect((await POST(makeRequest({ pendingId: 'void-4', action: 'approve' }))).status).toBe(400);
      await submitVoid('void-5', { transactionId: 'other-row', transactionType: 'payment', amount: 5, customerId: 'someone-else', reason: '  ' });
      const noReason = await POST(makeRequest({ pendingId: 'void-5', action: 'approve' }));
      expect((await noReason.json()).error).toBe('A reason is required to void a transaction.');
    }, 30_000);

    it('cancel reservation refuses a house on a schedule, and leaves the status alone while another customer still holds it', async () => {
      await seedHeld('cs');
      await db.doc('pendingApprovals/cancel-cs').set({
        type: 'reservation_cancellation', status: 'pending', submittedBy: 'accountant-1', submittedByName: 'Test Accountant', submittedAt: new Date().toISOString(), summary: 'Cancel',
        data: { customerId: 'hold-cs', propertyId: 'hold-prop-cs' },
      });
      const res = await POST(makeRequest({ pendingId: 'cancel-cs', action: 'approve' }));
      expect(res.status).toBe(400);
      expect((await res.json()).error).toMatch(/Unlink/);
      expect((await db.doc('transactions/hold-pay-cs').get()).data()!.releasedAt).toBeUndefined();

      await db.doc('properties/two-prop').set({ name: 'Two Holders', status: 'Reserved' });
      await db.doc('transactions/two-a').set({ customerId: 'two-a', propertyId: 'two-prop', type: 'reservation', amount: 1, status: 'completed' });
      await db.doc('transactions/two-b').set({ customerId: 'two-b', propertyId: 'two-prop', type: 'payment', amount: 1, status: 'completed' });
      await db.doc('pendingApprovals/cancel-two').set({
        type: 'reservation_cancellation', status: 'pending', submittedBy: 'accountant-1', submittedByName: 'Test Accountant', submittedAt: new Date().toISOString(), summary: 'Cancel',
        data: { customerId: 'two-a', propertyId: 'two-prop' },
      });
      expect((await POST(makeRequest({ pendingId: 'cancel-two', action: 'approve' }))).status).toBe(200);
      expect((await db.doc('properties/two-prop').get()).data()!.status).toBe('Reserved');
    }, 30_000);

    it('transfer moves the schedule, the rows and the money to the other customer', async () => {
      await seedHeld('t');
      await db.doc('users/receiver-t').set({ role: 'client', name: 'Receiver', email: 'r@x.test', available: 0, credits: 0, debits: 0 });
      await submitChange('t', 'property_transfer', { toCustomerId: 'receiver-t', toCustomerName: 'Receiver' });
      expect((await POST(makeRequest({ pendingId: 'change-t', action: 'approve' }))).status).toBe(200);
      const sched = (await db.doc('paymentSchedules/sched-t').get()).data()!;
      expect(sched.customerId).toBe('receiver-t');
      expect(sched.transferredFrom.customerId).toBe('hold-t');
      expect((await db.collection('transactions').where('customerId', '==', 'receiver-t').get()).size).toBe(2);
      const from = (await db.doc('accountBalances/hold-t').get()).data()!;
      expect([from.availableBalance, from.reservedAmount, from.totalPaid, from.totalDue, from.paymentScheduleId]).toEqual([0, 0, 0, 0, null]);
      const to = (await db.doc('accountBalances/receiver-t').get()).data()!;
      expect([to.availableBalance, to.reservedAmount, to.totalPaid, to.paymentScheduleId]).toEqual([100_000, 50_000, 100_000, 'sched-t']);
      expect((await db.doc('users/receiver-t').get()).data()!.credits).toBe(150_000);
      expect((await db.doc('users/hold-t').get()).data()!.credits).toBe(0);
      expect((await db.doc('properties/hold-prop-t').get()).data()!.status).toBe('Sold');
      const received = (await db.collection('notifications').where('uid', '==', 'receiver-t').get()).docs.map((d) => d.data().title);
      expect(received).toContain('Property Transferred to You');
    }, 30_000);

    it('refuses a transfer to staff, to the same customer, or of a schedule that is not theirs', async () => {
      await seedHeld('x');
      await submitChange('x', 'property_transfer', { toCustomerId: 'accountant-1' });
      expect((await POST(makeRequest({ pendingId: 'change-x', action: 'approve' }))).status).toBe(400);
      await db.doc('pendingApprovals/change-x').update({ 'data.toCustomerId': 'hold-x' });
      expect((await POST(makeRequest({ pendingId: 'change-x', action: 'approve' }))).status).toBe(400);
      await db.doc('pendingApprovals/change-x').update({ 'data.toCustomerId': 'receiver-t', 'data.customerId': 'someone-else' });
      expect((await POST(makeRequest({ pendingId: 'change-x', action: 'approve' }))).status).toBe(400);
      expect((await db.doc('paymentSchedules/sched-x').get()).data()!.customerId).toBe('hold-x');
    }, 30_000);
  });

  describe('the financial branches actually execute (Q59)', () => {
    it('a payment writes the ledger row AND the aggregate together', async () => {
      const customerId = 'q59-payment';
      const pendingId = 'q59-pending-payment';
      await db.doc(`users/${customerId}`).set({ role: 'client', name: 'Q59 Payer', email: 'q59@x.test', available: 0, credits: 0, debits: 0 });
      await db.doc(`pendingApprovals/${pendingId}`).set({
        type: 'financial_transaction', status: 'pending', submittedBy: 'accountant-1',
        submittedByName: 'Test Accountant', submittedAt: new Date().toISOString(), summary: 'Q59 payment',
        data: { customerId, type: 'payment', amount: 500, description: 'Q59 down payment' },
      });

      expect((await POST(makeRequest({ pendingId, action: 'approve' }))).status).toBe(200);

      const tx = (await db.collection('transactions').where('customerId', '==', customerId).get()).docs[0]!.data();
      expect(tx.amount).toBe(500);
      expect(tx.status).toBe('completed');
      expect(tx.balanceBefore).toBe(0);
      expect(tx.balanceAfter).toBe(500);
      // `financial.ts` writes the row and the aggregate in ONE runTransaction precisely so these
      // cannot disagree; a stale aggregate is the documented failure mode of editing one alone.
      const bal = (await db.doc(`accountBalances/${customerId}`).get()).data()!;
      expect(bal.availableBalance).toBe(500);
      expect(bal.totalPaid).toBe(500);
      expect(bal.reservedAmount).toBe(0);
      const user = (await db.doc(`users/${customerId}`).get()).data()!;
      expect(user.available).toBe(500);
      expect(user.credits).toBe(500);
    }, 30_000);

    it('a reservation moves reservedAmount, NOT availableBalance, and is excluded from totalPaid', async () => {
      // The one branch in createFinancialTransaction with its own rule, and there is no
      // "unreserve" type -- a reservation can only be offset by a later refund/adjustment.
      const customerId = 'q59-reservation';
      const pendingId = 'q59-pending-reservation';
      await db.doc(`users/${customerId}`).set({ role: 'client', name: 'Q59 Reserver', available: 0, credits: 0, debits: 0 });
      await db.doc(`accountBalances/${customerId}`).set({ availableBalance: 0, reservedAmount: 0, totalPaid: 0 });
      await db.doc(`pendingApprovals/${pendingId}`).set({
        type: 'financial_transaction', status: 'pending', submittedBy: 'accountant-1',
        submittedByName: 'Test Accountant', submittedAt: new Date().toISOString(), summary: 'Q59 reservation',
        data: { customerId, type: 'reservation', amount: 1000, description: 'Q59 lot reservation' },
      });

      expect((await POST(makeRequest({ pendingId, action: 'approve' }))).status).toBe(200);

      const bal = (await db.doc(`accountBalances/${customerId}`).get()).data()!;
      expect(bal.reservedAmount).toBe(1000);
      expect(bal.availableBalance).toBe(0);
      expect(bal.totalPaid).toBe(0);
      // ...but it DOES count toward the ledger totals, which is the easy half to get wrong.
      const user = (await db.doc(`users/${customerId}`).get()).data()!;
      expect(user.credits).toBe(1000);
      expect(user.available).toBe(0);
    }, 30_000);

    it('a refund is signed negative and reduces the balance', async () => {
      const customerId = 'q59-refund';
      const pendingId = 'q59-pending-refund';
      await db.doc(`users/${customerId}`).set({ role: 'client', name: 'Q59 Refundee', available: 0, credits: 0, debits: 0 });
      await db.doc(`accountBalances/${customerId}`).set({ availableBalance: 800, reservedAmount: 0, totalPaid: 800 });
      await db.doc(`pendingApprovals/${pendingId}`).set({
        type: 'financial_transaction', status: 'pending', submittedBy: 'accountant-1',
        submittedByName: 'Test Accountant', submittedAt: new Date().toISOString(), summary: 'Q59 refund',
        data: { customerId, type: 'refund', amount: 300, description: 'Q59 partial refund' },
      });

      expect((await POST(makeRequest({ pendingId, action: 'approve' }))).status).toBe(200);

      const tx = (await db.collection('transactions').where('customerId', '==', customerId).get()).docs[0]!.data();
      expect(tx.amount).toBe(-300);
      const bal = (await db.doc(`accountBalances/${customerId}`).get()).data()!;
      expect(bal.availableBalance).toBe(500);
      expect(bal.totalPaid).toBe(500);
      const user = (await db.doc(`users/${customerId}`).get()).data()!;
      expect(user.debits).toBe(-300);
    }, 30_000);

    it('a payment schedule amortises the loan and nets off what was already paid', async () => {
      const customerId = 'q59-schedule';
      const propertyId = 'q59-property';
      await db.doc(`users/${customerId}`).set({ role: 'client', name: 'Q59 Buyer', available: 0, credits: 0, debits: 0 });
      // A completed transaction against this property must be netted off `totalPrice`; that is
      // what `amountAlreadyPaid` exists for and it is only reachable by executing the branch.
      await db.collection('transactions').add({
        customerId, propertyId, status: 'completed', amount: 100_000, type: 'payment',
        description: 'Q59 prior payment',
      });
      const pendingId = 'q59-pending-schedule';
      await db.doc(`pendingApprovals/${pendingId}`).set({
        type: 'payment_schedule', status: 'pending', submittedBy: 'accountant-1',
        submittedByName: 'Test Accountant', submittedAt: new Date().toISOString(), summary: 'Q59 schedule',
        data: {
          customerId, propertyId, propertyName: 'Q59 House', totalPrice: 1_100_000,
          downPaymentPercentage: 20, interestRate: 0, termMonths: 12,
          startDate: '2026-01-01',
        },
      });

      expect((await POST(makeRequest({ pendingId, action: 'approve' }))).status).toBe(200);

      const sched = (await db.collection('paymentSchedules').where('customerId', '==', customerId).get()).docs[0]!.data();
      expect(sched.amountAlreadyPaid).toBe(100_000);
      expect(sched.originalPropertyPrice).toBe(1_100_000);
      expect(sched.totalPrice).toBe(1_000_000);          // remaining after the prior payment
      expect(sched.downPayment).toBe(200_000);           // 20% of the REMAINING, not the original
      expect(sched.loanAmount).toBe(800_000);
      // 0% interest removes the amortisation formula from the equation, so the only thing left to
      // verify is the division and the ROUNDING -- 800000/12 is 66666.666..., and the schedule
      // stores 66666.67 because every currency value goes through roundCurrency to centavos. A
      // raw `800_000 / 12` here fails, which is the assertion telling the truth about the contract.
      expect(sched.totalInterest).toBe(0);
      expect(sched.monthlyAmortization).toBe(66_666.67);
      expect(sched.payments.length).toBe(12);
    }, 30_000);

    // B97. Every financial write goes through this route, and until 2026-10-12 it never reconciled:
    // production showed Total Due PHP 0 beside an approved schedule, and a paid month stayed unpaid.
    it('approving a schedule writes what is due onto the balance, without re-crediting the prior payment', async () => {
      const customerId = 'q59-schedule';
      const sched = (await db.collection('paymentSchedules').where('customerId', '==', customerId).get()).docs[0]!;
      // The 100,000 paid before the schedule already reduced its price; it must not also pay periods.
      expect(sched.data().payments.every((p: { status: string; paidAmount: number }) => p.status !== 'paid' && p.paidAmount === 0)).toBe(true);
      const bal = (await db.doc(`accountBalances/${customerId}`).get()).data()!;
      expect(bal.totalDue).toBe(800_000);
      expect(bal.monthlyDue).toBe(66_666.67);
      expect(bal.paymentScheduleId).toBe(sched.id);
    }, 30_000);

    it('an approved payment for that property pays the first period and lowers what is due', async () => {
      const customerId = 'q59-schedule';
      const pendingId = 'q59-pending-first-month';
      await db.doc(`pendingApprovals/${pendingId}`).set({
        type: 'financial_transaction', status: 'pending', submittedBy: 'accountant-1',
        submittedByName: 'Test Accountant', submittedAt: new Date().toISOString(), summary: 'Q59 first month',
        data: { customerId, propertyId: 'q59-property', type: 'payment', amount: 66_666.67, description: 'Q59 first month' },
      });

      expect((await POST(makeRequest({ pendingId, action: 'approve' }))).status).toBe(200);

      const sched = (await db.collection('paymentSchedules').where('customerId', '==', customerId).get()).docs[0]!.data();
      expect(sched.payments[0].status).toBe('paid');
      expect(sched.payments[0].paidAmount).toBe(66_666.67);
      expect(sched.payments[1].paidAmount).toBe(0);
      expect(sched.amountAlreadyPaid).toBe(166_666.67);
      const bal = (await db.doc(`accountBalances/${customerId}`).get()).data()!;
      expect(bal.totalDue).toBe(733_333.33);
      expect(bal.monthlyDue).toBe(66_666.67);
      expect(bal.nextPaymentDate.toDate().getTime()).toBe(sched.payments[1].dueDate.toDate().getTime());
      // The ledger half still holds beside it.
      expect(bal.availableBalance).toBe(66_666.67);
    }, 30_000);
  });

  // The property_listing branch had NEVER RUN anywhere until this block (2026-09-23). Production's
  // pendingApprovals holds no property_listing submission at all -- the only approval that has ever
  // executed there is one staff_account, on 2026-07-09 -- and every lots/{id}.propertyId in
  // production was written by relocate-properties-to-estate.js, not by this route. So the back-link's
  // "approval time, not submit time" design and its best-effort failure handling were untested
  // prose. These assert the WRITES, the same standard as the Q59 block above.
  describe('the property_listing branch and its lot back-link actually execute', () => {
    const listing = (propertyId: string, lotId: string | null) => ({
      propertyId,
      lotId,
      name: `Listing ${propertyId}`,
      location: 'Blk 8 Lot 20, Malolos Heights Estate, Malolos, Bulacan',
      type: 'House and Lot',
      status: 'Available',
      price: 4_250_000,
      description: 'Two-storey design on a corner parcel.',
      features: ['Carport'],
      coordinates: { lat: 14.8659, lng: 120.8254 },
      mapAddress: 'Malolos, Bulacan',
      mapInput: 'Malolos Heights Estate',
      googleMapsUrl: '',
      stories: 2,
      arModels: {},
      image: '',
      lotArea: 120,
    });

    const submitListing = async (pendingId: string, data: ReturnType<typeof listing>) =>
      db.doc(`pendingApprovals/${pendingId}`).set({
        type: 'property_listing', status: 'pending', submittedBy: 'accountant-1',
        submittedByName: 'Test Accountant', submittedAt: new Date().toISOString(),
        summary: `New listing ${data.name}`, data,
      });

    it.each([0, -1, NaN, Infinity])('refuses a lot-only listing with invalid area %s before creating it', async (lotArea) => {
      await submitListing('lot-invalid', { ...listing('lot-invalid-prop', null), type: 'Lot Only', lotArea });
      const res = await POST(makeRequest({ pendingId: 'lot-invalid', action: 'approve' }));
      expect(res.status).toBe(400);
      expect((await db.doc('properties/lot-invalid-prop').get()).exists).toBe(false);
    }, 30_000);

    it('refuses an old pending lot-only listing that omitted area', async () => {
      const data: Partial<ReturnType<typeof listing>> = { ...listing('lot-missing-prop', null), type: 'Lot Only' };
      delete data.lotArea;
      await db.doc('pendingApprovals/lot-missing').set({ type: 'property_listing', status: 'pending', submittedBy: 'accountant-1', data });
      expect((await POST(makeRequest({ pendingId: 'lot-missing', action: 'approve' }))).status).toBe(400);
      expect((await db.doc('properties/lot-missing-prop').get()).exists).toBe(false);
    }, 30_000);

    it.each([null, 40000])('calculates a new lot-only total using the linked rate %s or plan rate', async (pricePerSqm) => {
      const id = `lot-priced-${pricePerSqm ?? 'default'}`;
      await db.doc(`lots/${id}`).set({ areaSqm: 96.5, pricePerSqm, propertyId: null });
      await submitListing(id, { ...listing(id, id), type: 'Lot Only', lotArea: 96.5, price: 0 });
      const res = await POST(makeRequest({ pendingId: id, action: 'approve' }));
      expect(res.status).toBe(200);
      const saved = (await db.doc(`properties/${id}`).get()).data()!;
      expect(saved.price).toBe(96.5 * (pricePerSqm ?? 34000));
      expect(saved.priceBasis).toBe(pricePerSqm ? 'parcel-rate' : 'lot-area-estimate');
    }, 30_000);

    it('approval creates the property AND points its parcel at it, touching nothing else on the lot', async () => {
      const lotId = 'blk8-lot20-test';
      await db.doc(`lots/${lotId}`).set({ block: 8, number: 20, status: 'available', areaSqm: 120, propertyId: null });
      await submitListing('listing-pending-1', listing('listing-prop-1', lotId));

      const res = await POST(makeRequest({ pendingId: 'listing-pending-1', action: 'approve' }));
      expect(res.status).toBe(200);
      const body = await res.json();
      expect(body.resultId).toBe('listing-prop-1');
      // Only a staff_account approval ever carries credentials (see the last block).
      expect(body).not.toHaveProperty('staffCredentials');

      const property = (await db.doc('properties/listing-prop-1').get()).data()!;
      expect(property).toMatchObject({ name: 'Listing listing-prop-1', price: 4_250_000, lotId, type: 'House and Lot' });
      expect(property.createdAt).toBe(property.updatedAt);

      const lot = (await db.doc(`lots/${lotId}`).get()).data()!;
      expect(lot.propertyId).toBe('listing-prop-1');
      // Linking a design to a parcel is NOT selling the parcel -- a lot is not a property.
      expect(lot.status).toBe('available');
      expect(lot).toMatchObject({ block: 8, number: 20, areaSqm: 120 });

      const pending = (await db.doc('pendingApprovals/listing-pending-1').get()).data()!;
      expect(pending).toMatchObject({ status: 'approved', processing: false, reviewedBy: 'accountant-1' });
      // The accountant carried out its own listing, so it is not told "approved".
      const notices = await db.collection('notifications').where('relatedId', '==', 'listing-pending-1').get();
      expect(notices.docs.map((d) => d.data().title)).not.toContain('Request Approved');
    }, 30_000);

    it('a property placed on bare map (lotId null) writes no lot at all', async () => {
      const bystander = 'blk9-lot1-bystander';
      await db.doc(`lots/${bystander}`).set({ block: 9, number: 1, status: 'available', propertyId: null });
      await submitListing('listing-pending-2', listing('listing-prop-2', null));

      expect((await POST(makeRequest({ pendingId: 'listing-pending-2', action: 'approve' }))).status).toBe(200);

      expect((await db.doc('properties/listing-prop-2').get()).exists).toBe(true);
      expect((await db.doc(`lots/${bystander}`).get()).data()!.propertyId).toBeNull();
    }, 30_000);

    it('a back-link that FAILS does not fail the approval the approver just watched succeed', async () => {
      // The parcel id points at no document, so lots/{id}.update() throws NOT_FOUND inside the
      // route's own try/catch. The property must still exist and the approval must still stand.
      await submitListing('listing-pending-3', listing('listing-prop-3', 'lot-that-does-not-exist'));

      const res = await POST(makeRequest({ pendingId: 'listing-pending-3', action: 'approve' }));
      expect(res.status).toBe(200);

      expect((await db.doc('properties/listing-prop-3').get()).exists).toBe(true);
      expect((await db.doc('pendingApprovals/listing-pending-3').get()).data()!.status).toBe('approved');
      // update() never creates: a failed link must not conjure a phantom parcel either.
      expect((await db.doc('lots/lot-that-does-not-exist').get()).exists).toBe(false);
    }, 30_000);

    // 2026-10-21: nobody reviews a record before it runs any more, so the route checks what a
    // reviewer used to: a new id, and a parcel that is not already another design's.
    it('refuses to overwrite an existing property, and leaves it untouched', async () => {
      await db.doc('properties/listing-existing').set({ name: 'Original', price: 1 });
      await submitListing('listing-pending-x', listing('listing-existing', null));
      expect((await POST(makeRequest({ pendingId: 'listing-pending-x', action: 'approve' }))).status).toBe(400);
      expect((await db.doc('properties/listing-existing').get()).data()).toEqual({ name: 'Original', price: 1 });
    }, 30_000);

    it('never takes a parcel already linked to another design', async () => {
      const lotId = 'blk8-lot22-taken';
      await db.doc(`lots/${lotId}`).set({ block: 8, number: 22, status: 'reserved', propertyId: 'someone-else' });
      await submitListing('listing-pending-y', listing('listing-prop-y', lotId));
      expect((await POST(makeRequest({ pendingId: 'listing-pending-y', action: 'approve' }))).status).toBe(200);
      expect((await db.doc(`lots/${lotId}`).get()).data()!.propertyId).toBe('someone-else');
    }, 30_000);

    it('nothing is claimed until the listing is carried out -- the link is written then, not at submit', async () => {
      const lotId = 'blk8-lot21-test';
      await db.doc(`lots/${lotId}`).set({ block: 8, number: 21, status: 'available', propertyId: null });
      await submitListing('listing-pending-4', listing('listing-prop-4', lotId));

      // A refused call (here, a reject, which nobody may do now) leaves everything untouched.
      expect((await POST(makeRequest({ pendingId: 'listing-pending-4', action: 'reject', rejectionReason: 'Wrong lot' }))).status).toBe(403);
      expect((await db.doc('properties/listing-prop-4').get()).exists).toBe(false);
      expect((await db.doc(`lots/${lotId}`).get()).data()!.propertyId).toBeNull();
      expect((await db.doc('pendingApprovals/listing-pending-4').get()).data()!.status).toBe('pending');
    }, 30_000);
  });

  // QA #4 review. The route generates the new account's password, and until this block nobody
  // ever received it: the response was { ok, resultId }, the email does not send in production,
  // and a @philview.org address has no mailbox for a password reset. The approving Owner is now
  // the delivery path, so the response must carry the password ONCE and nothing may persist it.
  describe('the staff_account branch hands the temporary password to the approving owner', () => {
    beforeAll(async () => {
      vi.stubEnv('RESEND_API_KEY', '');
      await db.doc('users/owner-1').set({ role: 'owner', name: 'Test Owner' });
    }, 30_000);

    const submitStaff = async (pendingId: string, data: { name: string; email: string; role: string; forwardTo?: string }) =>
      db.doc(`pendingApprovals/${pendingId}`).set({
        type: 'staff_account', status: 'pending', submittedBy: 'director-1',
        submittedByName: 'Test Director', submittedByRole: 'director', submittedAt: new Date().toISOString(),
        summary: `New ${data.role} account: ${data.name} (${data.email})`, data,
      });

    it('returns the credentials, creates the Auth user with that same password, and stores it nowhere', async () => {
      const { validatePassword } = await import('@/lib/passwordPolicy');
      const staff = { name: 'Juan Dela Cruz', email: 'juan.delacruz@philview.org', role: 'broker' };
      await submitStaff('staff-pending-1', staff);

      const res = await POST(makeRequest({ pendingId: 'staff-pending-1', action: 'approve' }, 'owner-1'));
      expect(res.status).toBe(200);
      const body = await res.json();
      expect(body).toMatchObject({ ok: true, resultId: 'staff-uid-juan.delacruz' });
      expect(Object.keys(body.staffCredentials).sort()).toEqual(['email', 'temporaryPassword']);
      expect(body.staffCredentials.email).toBe(staff.email);

      const password: string = body.staffCredentials.temporaryPassword;
      // Strong enough for the product's own policy, so the staff member can sign in with it as-is.
      expect(validatePassword(password)).toBe(true);
      expect(password.length).toBeGreaterThanOrEqual(20);
      // It is the password the account was actually created with, not a second value.
      expect(authMocks.createUser).toHaveBeenCalledWith({
        email: staff.email, displayName: staff.name, password,
      });

      const user = (await db.doc('users/staff-uid-juan.delacruz').get()).data()!;
      expect(user).toMatchObject({ name: staff.name, email: staff.email, role: 'broker', archived: false });
      // 2026-10-01: the generated password is temporary -- the account must replace it at first sign-in.
      expect(user).toMatchObject({ mustChangePassword: true, tempPasswordSetAt: 1_790_000_000_000 });
      const pending = (await db.doc('pendingApprovals/staff-pending-1').get()).data()!;
      expect(pending).toMatchObject({ status: 'approved', processing: false, reviewedBy: 'owner-1' });
      const notices = (await db.collection('notifications').where('relatedId', '==', 'staff-pending-1').get()).docs
        .map((d) => d.data());
      expect(notices).toHaveLength(1);
      expect(notices[0]!.message).toBe(
        'Your staff account request for Juan Dela Cruz (broker, juan.delacruz@philview.org) was approved by Test Owner.'
      );
      // Nothing that was written carries the password.
      for (const written of [user, pending, ...notices]) {
        expect(JSON.stringify(written)).not.toContain(password);
      }
    }, 30_000);

    it('gives two accounts two different passwords', async () => {
      await submitStaff('staff-pending-2', { name: 'Ana Reyes', email: 'ana.reyes@philview.org', role: 'accountant' });
      await submitStaff('staff-pending-3', { name: 'Ben Cruz', email: 'ben.cruz@philview.org', role: 'marketing' });
      const first = await (await POST(makeRequest({ pendingId: 'staff-pending-2', action: 'approve' }, 'owner-1'))).json();
      const second = await (await POST(makeRequest({ pendingId: 'staff-pending-3', action: 'approve' }, 'owner-1'))).json();
      expect(first.staffCredentials.temporaryPassword).not.toBe(second.staffCredentials.temporaryPassword);
    }, 30_000);

    it('a director cannot approve one, so a password never goes to anyone but the owner', async () => {
      await submitStaff('staff-pending-4', { name: 'Cara Lim', email: 'cara.lim@philview.org', role: 'broker' });
      authMocks.createUser.mockClear();

      const res = await POST(makeRequest({ pendingId: 'staff-pending-4', action: 'approve' }, 'director-1'));
      expect(res.status).toBe(403);
      expect(await res.json()).not.toHaveProperty('staffCredentials');
      expect(authMocks.createUser).not.toHaveBeenCalled();
      expect((await db.doc('pendingApprovals/staff-pending-4').get()).data()!.status).toBe('pending');
    }, 30_000);

    it('a rejection creates no account and returns no credentials', async () => {
      await submitStaff('staff-pending-5', { name: 'Dan Uy', email: 'dan.uy@philview.org', role: 'broker' });
      authMocks.createUser.mockClear();

      const res = await POST(
        makeRequest({ pendingId: 'staff-pending-5', action: 'reject', rejectionReason: 'Not hiring' }, 'owner-1')
      );
      expect(res.status).toBe(200);
      expect(await res.json()).toEqual({ ok: true });
      expect(authMocks.createUser).not.toHaveBeenCalled();
    }, 30_000);

    // Staff mail forwarding (src/lib/staffMailForward.ts): the request carries the personal inbox
    // the new @philview.org address should forward to.
    it('a bad forwarding email refuses BEFORE any account exists', async () => {
      await submitStaff('staff-pending-6', { name: 'Eva Go', email: 'eva.go@philview.org', role: 'broker', forwardTo: 'eva@philview.org' });
      authMocks.createUser.mockClear();

      const res = await POST(makeRequest({ pendingId: 'staff-pending-6', action: 'approve' }, 'owner-1'));
      expect(res.status).toBe(400);
      expect(authMocks.createUser).not.toHaveBeenCalled();
      expect((await db.doc('pendingApprovals/staff-pending-6').get()).data()!.status).toBe('pending');
    }, 30_000);

    it('without a Cloudflare connection the account is still created, says so, and leaks no personal inbox', async () => {
      vi.stubEnv('CLOUDFLARE_EMAIL_ROUTING_TOKEN', '');
      await submitStaff('staff-pending-7', { name: 'Fe Tan', email: 'fe.tan@philview.org', role: 'accountant', forwardTo: 'fe.personal@gmail.com' });

      const res = await POST(makeRequest({ pendingId: 'staff-pending-7', action: 'approve' }, 'owner-1'));
      expect(res.status).toBe(200);
      const body = await res.json();
      expect(body).toMatchObject({ ok: true, mailForward: 'not-configured' });
      expect(body.staffCredentials.email).toBe('fe.tan@philview.org');
      const notices = (await db.collection('notifications').where('relatedId', '==', 'staff-pending-7').get()).docs.map((d) => d.data());
      expect(notices).toHaveLength(1);
      expect(JSON.stringify(notices[0])).not.toContain('fe.personal@gmail.com');
      expect(JSON.stringify((await db.doc('users/staff-uid-fe.tan').get()).data())).not.toContain('fe.personal@gmail.com');
    }, 30_000);

    // Bench, 2026-10-01: the sign-in details go to the person's OWN inbox. Their new work address
    // receives nothing until its forwarding is confirmed, so mail sent there would be lost.
    it('emails the sign-in details to the personal inbox, and reports it masked', async () => {
      vi.stubEnv('RESEND_API_KEY', 're_test');
      resendSend.mockClear();
      await submitStaff('staff-pending-9', { name: 'Gia Uy', email: 'gia.uy@philview.org', role: 'broker', forwardTo: 'gia.personal@gmail.com' });

      const res = await POST(makeRequest({ pendingId: 'staff-pending-9', action: 'approve' }, 'owner-1'));
      vi.stubEnv('RESEND_API_KEY', '');
      expect(res.status).toBe(200);
      const body = await res.json();

      expect(resendSend).toHaveBeenCalledTimes(1);
      const message = resendSend.mock.calls[0][0] as { from: string; to: string; text: string; html: string };
      expect(message.to).toBe('gia.personal@gmail.com');
      expect(message.from).toContain('@philview.org');
      expect(message.text).toContain('gia.uy@philview.org');
      expect(message.text).toContain(body.staffCredentials.temporaryPassword);
      expect(body.credentialsMail).toEqual({ state: 'sent', to: 'g**********l@gmail.com' });
      expect(JSON.stringify(body)).not.toContain('gia.personal@gmail.com');
    }, 30_000);

    it('a failed email still creates the account and says the email failed', async () => {
      vi.stubEnv('RESEND_API_KEY', 're_test');
      resendSend.mockClear();
      resendSend.mockResolvedValueOnce({ error: { message: 'domain not verified' } });
      await submitStaff('staff-pending-10', { name: 'Hal Yu', email: 'hal.yu@philview.org', role: 'marketing', forwardTo: 'hal.personal@gmail.com' });

      const res = await POST(makeRequest({ pendingId: 'staff-pending-10', action: 'approve' }, 'owner-1'));
      vi.stubEnv('RESEND_API_KEY', '');
      expect(res.status).toBe(200);
      const body = await res.json();
      expect(body.credentialsMail.state).toBe('failed');
      expect(body.staffCredentials.email).toBe('hal.yu@philview.org');
      expect((await db.doc('pendingApprovals/staff-pending-10').get()).data()!.status).toBe('approved');
    }, 30_000);

    it('with no personal inbox on the request, the email goes to the account address', async () => {
      vi.stubEnv('RESEND_API_KEY', 're_test');
      resendSend.mockClear();
      await submitStaff('staff-pending-11', { name: 'Ian Sy', email: 'ian.sy@gmail.com', role: 'broker' });

      const res = await POST(makeRequest({ pendingId: 'staff-pending-11', action: 'approve' }, 'owner-1'));
      vi.stubEnv('RESEND_API_KEY', '');
      expect(res.status).toBe(200);
      expect((resendSend.mock.calls[0][0] as { to: string }).to).toBe('ian.sy@gmail.com');
    }, 30_000);

    it('without a mail key nothing is sent and the response says nothing about an email', async () => {
      resendSend.mockClear();
      await submitStaff('staff-pending-12', { name: 'Jo Lim', email: 'jo.lim@philview.org', role: 'broker', forwardTo: 'jo.personal@gmail.com' });

      const res = await POST(makeRequest({ pendingId: 'staff-pending-12', action: 'approve' }, 'owner-1'));
      expect(res.status).toBe(200);
      expect(resendSend).not.toHaveBeenCalled();
      expect(await res.json()).not.toHaveProperty('credentialsMail');
    }, 30_000);

    it('a request from before forwarding existed (no forwardTo) approves exactly as before', async () => {
      await submitStaff('staff-pending-8', { name: 'Gil Sy', email: 'gil.sy@philview.org', role: 'marketing' });
      const body = await (await POST(makeRequest({ pendingId: 'staff-pending-8', action: 'approve' }, 'owner-1'))).json();
      expect(body.ok).toBe(true);
      expect(body).not.toHaveProperty('mailForward');
    }, 30_000);
  });
});
