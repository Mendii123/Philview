#!/usr/bin/env node
// One-off (2026-10-18): the demo client's Villa Hasen viewing on 28 Oct 2026 was marked Completed on
// 12 Oct, so the customer saw a finished visit that had not happened. Staff can no longer do that
// (appointmentDayReached in src/lib/appointmentTime.ts); this puts that one record back to Confirmed.
// Dry run by default; --apply writes. Refuses unless the record is still exactly what was measured.
//   GOOGLE_APPLICATION_CREDENTIALS=<key.json> node scripts/reopen-future-completed-appointment.js [--apply]
const admin = require('firebase-admin');

const ID = 'W4QsiqP1DzOmBetGdGdI';
const apply = process.argv.includes('--apply');

admin.initializeApp({ projectId: 'philview-f38b8' });
const ref = admin.firestore().collection('appointments').doc(ID);

(async () => {
  const snap = await ref.get();
  const a = snap.data();
  if (!a) throw new Error(`appointments/${ID} not found`);
  console.log(`appointments/${ID}: ${a.propertyName} ${a.date} ${a.time} status=${a.status} note=${JSON.stringify(a.responseNote)}`);
  if (a.status !== 'Completed' || a.date !== '2026-10-28' || a.propertyName !== 'Villa Hasen') {
    console.log('Not the record measured on 2026-10-18 (Villa Hasen, 2026-10-28, Completed). Nothing written.');
    return;
  }
  const update = { status: 'Confirmed', responseNote: 'Confirmed', updatedAt: admin.firestore.FieldValue.serverTimestamp() };
  if (!apply) {
    console.log('DRY RUN. Would set', { status: 'Confirmed', responseNote: 'Confirmed' }, '- re-run with --apply.');
    return;
  }
  await ref.update(update);
  const after = (await ref.get()).data();
  console.log(`Wrote. Read back: status=${after.status} note=${JSON.stringify(after.responseNote)}`);
})().catch((e) => { console.error(e.message); process.exit(1); });
