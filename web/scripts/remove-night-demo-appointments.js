#!/usr/bin/env node
// One-off (Appendix E, Figure 206). Dry run by default; --apply deletes.
//   GOOGLE_APPLICATION_CREDENTIALS=<key.json> node scripts/remove-night-demo-appointments.js [--apply]
//
// The demo client holds two Confirmed appointments at 2:00 AM on 28 Oct 2026, made before office hours
// were enforced. This removes the DEMO client's appointments outside 08:00-17:00 and nobody else's: a
// real customer's record is never touched, however odd its time.
const admin = require('firebase-admin');

const DEMO_CLIENT_EMAIL = 'demo+client@philview.local';
const apply = process.argv.includes('--apply');
admin.initializeApp({ projectId: 'philview-f38b8' });
const db = admin.firestore();

const outsideOfficeHours = (time) => {
  const match = /^(\d{1,2}):(\d{2})/.exec(String(time ?? ''));
  if (!match) return false;
  const minutes = Number(match[1]) * 60 + Number(match[2]);
  return minutes < 8 * 60 || minutes >= 17 * 60;
};

(async () => {
  const mine = await db.collection('appointments').where('clientEmail', '==', DEMO_CLIENT_EMAIL).get();
  const targets = mine.docs.filter((d) => outsideOfficeHours(d.data().time));
  console.log(`Demo client's appointments: ${mine.size}. Outside office hours: ${targets.length}`);
  for (const d of targets) {
    const { date, time, status, type } = d.data();
    console.log(`  ${d.id}  ${date} ${time}  ${status}  ${type}`);
  }
  if (!apply) {
    console.log('\nDRY RUN: nothing deleted. Re-run with --apply.');
    return;
  }
  for (const d of targets) await d.ref.delete();
  console.log(`\nDeleted ${targets.length}.`);
})().catch((e) => { console.error(e.message); process.exit(1); });
