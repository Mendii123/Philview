#!/usr/bin/env node
/**
 * One-off (2026-10-13): the DATA half of the QA pass of 2026-10-13. The code half is in the same
 * pull request; these are records that were already wrong and that no screen can put right.
 *
 * Named targets carry a GUARD, as in `cleanup-demo-junk.js`: the record must still look like what
 * was measured (read-only, 2026-10-13), or it is skipped and reported. A missing target counts as
 * done, so the script is safe to run twice.
 *
 *   - three appointments that exist twice (a double submit, seconds apart, all Cancelled): the later
 *     copy is deleted, and only while its twin still exists
 *   - one Confirmed appointment from April for "Metro Heights", a property that does not exist
 *   - three billing inquiries filed as "General Inquiry" are relabelled "Billing & Payments" (new
 *     ones get that label from the app)
 *   - Villa Hasen and its parcel become Reserved: it carries an approved payment schedule, which
 *     the approval route now does by itself for every new one
 *   - the "Malolos Heights Estate" venue gets its town as a note
 *
 * One RULE, not a list: every "... Pending Approval" notice whose request is no longer pending is
 * deleted. Deciding a request now clears them (`/api/approve-pending`); these are the 83 left from
 * before, which read as payments still waiting.
 *
 * Usage (reads production either way, so both need GOOGLE_APPLICATION_CREDENTIALS in the shell):
 *   node scripts/cleanup-qa-2026-10-13.js            # dry run: prints every change, writes nothing
 *   node scripts/cleanup-qa-2026-10-13.js --apply    # writes them in ONE batch
 */

const PROJECT_ID = 'philview-f38b8';
const DEMO_CLIENT = 'pdsW4kb16zOrwWWdWYfXQtGSPQ02';
const VILLA_HASEN = 'faquGAMpwTg9C8LnfQCE';

const duplicate = (id, twin, date) => ({
  op: 'delete',
  path: `appointments/${id}`,
  why: `second copy of a Cancelled appointment on ${date}`,
  guard: async (d, db) =>
    d.status === 'Cancelled' && d.date === date && (await db.doc(`appointments/${twin}`).get()).exists,
});
const billingInquiry = (id) => ({
  op: 'update',
  path: `inquiries/${id}`,
  why: 'billing inquiry labelled "General Inquiry"',
  guard: async (d) => d.department === 'accountant' && d.propertyName === 'General Inquiry',
  values: { propertyName: 'Billing & Payments' },
});
const hasSchedule = async (db) =>
  (await db.doc('paymentSchedules/BAi3r8gxhuAlDRwtgroB').get()).data()?.propertyId === VILLA_HASEN;

const TARGETS = [
  duplicate('4QcScAGJ9uVGAylKATzR', 'qDqgLLq4Bh4ukq1eOzEn', '2026-01-31'),
  duplicate('4Pw59rjaILwyGlvBk4K2', 'YCXJp8m3vqO01RGJEqqU', '2026-06-23'),
  duplicate('ZiTLtsYthgQUBW1gRE7V', 'hjiWQVA3lx9wtmW3j6iH', '2026-10-02'),
  {
    op: 'delete',
    path: 'appointments/e7QztogtOwuZG7RRVqW2',
    why: 'Confirmed appointment of 13 Apr 2026 for "Metro Heights", which is not a listing',
    guard: async (d) => d.propertyName === 'Metro Heights' && d.date === '2026-04-13' && d.status === 'Confirmed',
  },
  billingInquiry('EZ9tk2v0sgiJX8wi9iwV'),
  billingInquiry('VpXVUVR8t9aQ8d9rOdBT'),
  billingInquiry('pvWBfPEPUBIinF8PbBXJ'),
  {
    op: 'update',
    path: `properties/${VILLA_HASEN}`,
    why: 'Villa Hasen has an approved payment schedule and still reads Available',
    guard: async (d, db) => d.status === 'Available' && d.lotId === 'blk8-lot9' && (await hasSchedule(db)),
    values: { status: 'Reserved' },
  },
  {
    op: 'update',
    path: 'lots/blk8-lot9',
    why: "Villa Hasen's parcel",
    guard: async (d, db) => d.status === 'available' && d.propertyId === VILLA_HASEN && (await hasSchedule(db)),
    values: { status: 'reserved' },
  },
  {
    op: 'update',
    path: 'venues/k7I00sOEt2BQ8CsZbysO',
    why: 'venue with no address',
    guard: async (d) => d.name === 'Malolos Heights Estate' && !d.notes,
    values: { notes: 'Malolos, Bulacan' },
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
    if (!(await target.guard(data, db))) {
      console.log(`  SKIPPED  ${target.path}  no longer looks like: ${target.why}`);
      continue;
    }
    if (target.op === 'delete') {
      batch.delete(ref);
      console.log(`  delete   ${target.path}  ${target.why}`);
    } else {
      batch.update(ref, { ...target.values, updatedAt: FieldValue.serverTimestamp() });
      const before = Object.fromEntries(Object.keys(target.values).map((key) => [key, data[key] ?? null]));
      console.log(`  update   ${target.path}  ${JSON.stringify(before)} -> ${JSON.stringify(target.values)}  ${target.why}`);
    }
    changes += 1;
  }

  // The rule: a "... Pending Approval" notice outlives its request only by mistake.
  const stillPending = new Set(
    (await db.collection('pendingApprovals').where('status', '==', 'pending').get()).docs.map((d) => d.id)
  );
  const notices = (await db.collection('notifications').get()).docs.filter(
    (d) => /Pending Approval$/.test(String(d.data().title ?? '')) && !stillPending.has(String(d.data().relatedId ?? ''))
  );
  if (changes + notices.length > 450) {
    console.error(`${notices.length} notices would not fit one batch with the rest. Nothing written.`);
    process.exit(1);
  }
  notices.forEach((d) => batch.delete(d.ref));
  changes += notices.length;
  console.log(`  delete   ${notices.length} "Pending Approval" notice(s) whose request is already decided (${stillPending.size} request(s) still pending are kept)`);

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
