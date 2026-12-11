#!/usr/bin/env node
// One-off (2026-10-30). Dry run by default; --apply writes.
//   GOOGLE_APPLICATION_CREDENTIALS=<key.json> node scripts/fix-held-house-status.js [--apply]
//
// A house could be left "Available" while a customer still held it (an unlink before web #207 set it
// Available without checking other holders; Tierra Vista was one). /api/approve-pending now settles the
// status on every release, but houses that drifted earlier stay wrong until something touches them.
// This lists every property marked Available that is still held and sets it to Sold (a schedule holds
// it) or Reserved (a reservation or payment does), and its lot to match. It only ever corrects an
// "Available" house; a status staff set by hand on a house nobody holds is left alone.
// The hold rule is the app's: `isHoldingTransaction()` in src/lib/listingAccess.ts.
const admin = require('firebase-admin');

const apply = process.argv.includes('--apply');
admin.initializeApp({ projectId: 'philview-f38b8' });
const db = admin.firestore();

const HOLDING_TYPES = ['reservation', 'payment'];

(async () => {
  const [properties, schedules, transactions] = await Promise.all([
    db.collection('properties').get(),
    db.collection('paymentSchedules').get(),
    db.collection('transactions').get(),
  ]);
  const bySchedule = new Set(schedules.docs.map((d) => d.data().propertyId).filter(Boolean));
  const byRecord = new Set(
    transactions.docs
      .map((d) => d.data())
      .filter((t) => t.propertyId && HOLDING_TYPES.includes(t.type) && !t.releasedAt)
      .map((t) => t.propertyId),
  );

  const fixes = [];
  for (const p of properties.docs) {
    const { name, status, lotId } = p.data();
    if (status !== 'Available') continue;
    const to = bySchedule.has(p.id) ? 'Sold' : byRecord.has(p.id) ? 'Reserved' : null;
    if (!to) continue;
    fixes.push({ id: p.id, name, to, lotId });
    console.log(`  ${p.id}  ${name}: Available -> ${to}${lotId ? ` (lot ${lotId})` : ''}`);
  }
  console.log(`\nProperties: ${properties.size}; Available but held: ${fixes.length}`);

  if (!apply) {
    console.log('DRY RUN: nothing written. Re-run with --apply.');
    return;
  }
  for (const f of fixes) {
    const now = admin.firestore.FieldValue.serverTimestamp();
    await db.doc(`properties/${f.id}`).update({ status: f.to, updatedAt: now });
    if (f.lotId) {
      const lot = db.doc(`lots/${f.lotId}`);
      if ((await lot.get()).data()?.status === 'available') await lot.update({ status: f.to.toLowerCase(), updatedAt: now });
    }
  }
  console.log(`Wrote ${fixes.length} propert${fixes.length === 1 ? 'y' : 'ies'}.`);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
