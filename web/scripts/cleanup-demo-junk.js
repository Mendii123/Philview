#!/usr/bin/env node
/**
 * One-off (2026-10-13): removes the leftover TEST records that no screen can remove, so the demo
 * accounts show clean data at the defense.
 *
 * Every target is named by document id and carries a GUARD: the record must still look like the
 * junk it was when this was written (measured read-only on 2026-10-13), or it is skipped and
 * reported. A target that no longer exists counts as already done, so the script is safe to run
 * twice. Nothing is matched by pattern across a collection.
 *
 * What it does:
 *   - deletes four of the demo client's inquiries whose only staff reply is test text, with their
 *     `responses` history
 *   - deletes four document requests whose note is test text
 *   - deletes the Expired sample quotation, and the retired "Test Ballroom (throwaway)" venue
 *   - deletes the PHP 12,312,312 test transaction and zeroes that account's balance in the same
 *     batch (the account has no payment schedule, so there are no dues to recalculate)
 *   - sets the demo client's accepted quotation totals to its payment schedule's own figures (they
 *     were one centavo apart: the quotation used monthly x term, see `calculateAmortizationTotals`)
 *
 * Usage (reads production either way, so both need GOOGLE_APPLICATION_CREDENTIALS in the shell):
 *   node scripts/cleanup-demo-junk.js            # dry run: prints every change, writes nothing
 *   node scripts/cleanup-demo-junk.js --apply    # writes them in ONE batch
 *
 * Nothing to deploy afterwards: both apps read Firestore live.
 */

const PROJECT_ID = 'philview-f38b8';
const DEMO_CLIENT = 'pdsW4kb16zOrwWWdWYfXQtGSPQ02';
const TEST_CUSTOMER = 'vnS7BXOWnVe6GogrurSjVMLJXdH3'; // philview_customer@gmail.com
const BENCH_TEST = 'XYOhtUAiZsWPKKezFV9DR2cFrER2'; // benchreign155@gmail.com

const demoInquiry = (id, why, test) => ({
  op: 'delete',
  path: `inquiries/${id}`,
  sub: 'responses',
  why,
  guard: (d) => d.userId === DEMO_CLIENT && test(String(d.response ?? '')),
});
const junkRequest = (id, customerId, note) => ({
  op: 'delete',
  path: `documentRequests/${id}`,
  sub: 'staffNotes',
  why: `document request with the note "${note}"`,
  guard: (d) => d.customerId === customerId && String(d.notes ?? '').startsWith(note),
});

const TARGETS = [
  demoInquiry('0RCo5Xx0KO57cPZeMKfu', 'staff reply "hello"', (r) => r === 'hello'),
  demoInquiry('2lfqrsKAvfl8Knk76mjW', 'staff reply "asdasd"', (r) => r === 'asdasd'),
  demoInquiry('6D1LX98KrD1cruv1aZVn', 'staff reply "Follow-up test for the S4.1 history viewer"', (r) =>
    r.startsWith('Follow-up test for the S4.1 history viewer')
  ),
  demoInquiry('jjcEawsR9FfhEoqd1oGG', 'staff reply carrying "(Test verification of Philip\'s ...)"', (r) =>
    /test verification/i.test(r)
  ),
  junkRequest('g4yFVWeEPF68pea6yTvq', DEMO_CLIENT, 'TEST 2026-10-11'),
  junkRequest('wHQc50gt5fODeSAcenDY', TEST_CUSTOMER, 'asdasd'),
  junkRequest('K6Lmoa3vBkc8huXkTKEz', BENCH_TEST, 'xxxx'),
  junkRequest('ypMNAFHYAkARyYFBMwkv', BENCH_TEST, 'ururur'),
  {
    op: 'delete',
    path: 'quotations/xHgv48XKfECMpSBNZzD3',
    why: 'Expired PHP 9,000,000 "Sample quotation for demo account."',
    guard: (d) => d.customerId === DEMO_CLIENT && d.status === 'sent' && d.totalPrice === 9000000,
  },
  {
    op: 'delete',
    path: 'venues/WyLjHM3sGXKmqFjKD4jC',
    why: 'retired venue "Test Ballroom (throwaway)"',
    guard: (d) => d.active === false && /throwaway/i.test(String(d.name ?? '')),
  },
  {
    op: 'delete',
    path: 'transactions/IDVozI3ZHyDPbEkhFUf3',
    why: 'PHP 12,312,312 test payment (description "123123213")',
    guard: (d) => d.customerId === TEST_CUSTOMER && d.amount === 12312312,
  },
  {
    op: 'update',
    path: `accountBalances/${TEST_CUSTOMER}`,
    why: 'balance left by that test payment',
    // No schedule on the account: with one there would be dues to recalculate as well.
    guard: (d) => d.availableBalance === 12312312 && d.totalPaid === 12312312 && !d.paymentScheduleId,
    values: async () => ({ availableBalance: 0, totalPaid: 0 }),
  },
  {
    op: 'update',
    path: 'quotations/b3y7mG0D6iBs35p3H64x',
    why: "accepted quotation's totals, one centavo above its schedule's",
    guard: (d) => d.customerId === DEMO_CLIENT && d.status === 'accepted' && d.estimatedTotalPayable === 11811882.6,
    values: async (db, d) => {
      const schedule = (await db.doc(`paymentSchedules/${d.convertedToScheduleId}`).get()).data();
      if (!schedule || schedule.loanAmount !== d.loanAmount || schedule.monthlyAmortization !== d.estimatedMonthlyAmortization) {
        return null; // not the same loan: leave the quotation alone
      }
      return { estimatedTotalInterest: schedule.totalInterest, estimatedTotalPayable: schedule.totalAmountPayable };
    },
  },
];

async function main() {
  const apply = process.argv.includes('--apply');
  console.log(apply ? '*** APPLY: this WILL write to production ***' : 'DRY RUN -- pass --apply to write');
  if (!process.env.GOOGLE_APPLICATION_CREDENTIALS) {
    console.error('GOOGLE_APPLICATION_CREDENTIALS is not set (the dry run reads production too).');
    process.exit(1);
  }
  const { initializeApp, applicationDefault, getApps } = require('firebase-admin/app');
  const { getFirestore, FieldValue } = require('firebase-admin/firestore');
  if (!getApps().length) initializeApp({ credential: applicationDefault(), projectId: PROJECT_ID });
  const db = getFirestore();
  const batch = db.batch();
  let changes = 0;

  for (const target of TARGETS) {
    const ref = db.doc(target.path);
    const snap = await ref.get();
    if (!snap.exists) {
      console.log(`  gone     ${target.path}  (already done)`);
      continue;
    }
    const data = snap.data();
    if (!target.guard(data)) {
      console.log(`  SKIPPED  ${target.path}  no longer looks like: ${target.why}`);
      continue;
    }
    if (target.op === 'delete') {
      const children = target.sub ? await ref.collection(target.sub).get() : { docs: [] };
      children.docs.forEach((child) => batch.delete(child.ref));
      batch.delete(ref);
      changes += 1 + children.docs.length;
      console.log(`  delete   ${target.path}${children.docs.length ? ` (+${children.docs.length} ${target.sub})` : ''}  ${target.why}`);
    } else {
      const values = await target.values(db, data);
      if (!values) {
        console.log(`  SKIPPED  ${target.path}  could not derive the new values: ${target.why}`);
        continue;
      }
      const stamp = target.path.startsWith('accountBalances/') ? 'lastUpdated' : 'updatedAt';
      batch.update(ref, { ...values, [stamp]: FieldValue.serverTimestamp() });
      changes += 1;
      const before = Object.fromEntries(Object.keys(values).map((key) => [key, data[key]]));
      console.log(`  update   ${target.path}  ${JSON.stringify(before)} -> ${JSON.stringify(values)}  ${target.why}`);
    }
  }

  if (!apply) {
    console.log(`\nDRY RUN: ${changes} document write(s) would be made. Nothing was written. Re-run with --apply.`);
    return;
  }
  if (changes) await batch.commit();
  console.log(`\nDone: ${changes} document write(s) committed.`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
