#!/usr/bin/env node
// One-off clean-up before the mock defense (Bench, 2026-10-18). Dry run by default; --apply writes.
//   GOOGLE_APPLICATION_CREDENTIALS=<key.json> node scripts/cleanup-2026-10-18.js [--apply]
//
// 1. Closes the staff-account requests still pending from before Directors created accounts
//    directly (PR #145): status rejected, reason "Withdrawn: test request", and deletes the Owner's
//    "Staff Account Pending Approval" notices that point at them.
// 2. Deletes "Paulo" (users/4txQBgu8Cx7r86MaNKj6): an archived broker record with no sign-in
//    account behind it. Refuses unless it is still archived, a broker, and has no Auth user.
const admin = require('firebase-admin');

const apply = process.argv.includes('--apply');
const PAULO = '4txQBgu8Cx7r86MaNKj6';
admin.initializeApp({ projectId: 'philview-f38b8' });
const db = admin.firestore();

(async () => {
  const pending = await db.collection('pendingApprovals')
    .where('type', '==', 'staff_account').where('status', '==', 'pending').get();
  console.log(`Pending staff-account requests: ${pending.size}`);
  const notices = [];
  for (const d of pending.docs) {
    console.log(`  ${d.id}  ${d.data().summary}  (by ${d.data().submittedByName})`);
    const n = await db.collection('notifications').where('relatedId', '==', d.id).get();
    notices.push(...n.docs);
  }
  console.log(`Their notices: ${notices.length}`);

  const pauloRef = db.collection('users').doc(PAULO);
  const paulo = (await pauloRef.get()).data();
  let pauloOk = false;
  if (!paulo) console.log('Paulo: already gone.');
  else {
    let hasAuth = true;
    try { await admin.auth().getUser(PAULO); } catch (e) { hasAuth = e.code !== 'auth/user-not-found'; }
    pauloOk = paulo.archived === true && paulo.role === 'broker' && !hasAuth;
    console.log(`Paulo: ${paulo.name} <${paulo.email}> role=${paulo.role} archived=${paulo.archived} authUser=${hasAuth} -> ${pauloOk ? 'will delete' : 'REFUSED, not as measured'}`);
  }

  if (!apply) {
    console.log('\nDRY RUN: nothing written. Re-run with --apply.');
    return;
  }
  const now = new Date().toISOString();
  const batch = db.batch();
  for (const d of pending.docs) {
    batch.update(d.ref, { status: 'rejected', rejectionReason: 'Withdrawn: test request', reviewedBy: null, reviewedByName: 'Clean-up 2026-10-18', reviewedAt: now });
  }
  for (const n of notices) batch.delete(n.ref);
  if (pauloOk) {
    batch.delete(pauloRef);
    batch.delete(db.collection('staffMailForwards').doc(PAULO));
  }
  await batch.commit();
  const left = await db.collection('pendingApprovals').where('type', '==', 'staff_account').where('status', '==', 'pending').get();
  console.log(`\nWrote. Pending staff-account requests now: ${left.size}. Paulo present: ${(await pauloRef.get()).exists}.`);
})().catch((e) => { console.error(e.message); process.exit(1); });
