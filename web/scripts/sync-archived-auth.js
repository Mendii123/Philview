#!/usr/bin/env node
// One-off (2026-10-18 scope audit, B105). Dry run by default; --apply writes.
//   GOOGLE_APPLICATION_CREDENTIALS=<key.json> node scripts/sync-archived-auth.js [--apply]
//
// Archiving now also disables the Firebase Auth account (/api/accounts "sync-archived"), so an
// archived account cannot sign in on Android either. Accounts archived BEFORE that change are still
// enabled in Auth: this disables every users/ record with archived == true whose Auth account is
// enabled, and revokes its sessions. Records with no Auth account are listed and skipped.
const admin = require('firebase-admin');

const apply = process.argv.includes('--apply');
admin.initializeApp({ projectId: 'philview-f38b8' });
const db = admin.firestore();

(async () => {
  const archived = await db.collection('users').where('archived', '==', true).get();
  console.log(`Archived records: ${archived.size}`);
  const toDisable = [];
  for (const d of archived.docs) {
    const { name, email, role } = d.data();
    let state;
    try {
      state = (await admin.auth().getUser(d.id)).disabled ? 'already disabled' : 'ENABLED -> will disable';
    } catch (e) {
      if (e.code !== 'auth/user-not-found') throw e;
      state = 'no Auth account, skipped';
    }
    if (state.startsWith('ENABLED')) toDisable.push(d.id);
    console.log(`  ${d.id}  ${role}  ${name} <${email}>  ${state}`);
  }

  if (!apply) {
    console.log(`\nDRY RUN: ${toDisable.length} to disable, nothing written. Re-run with --apply.`);
    return;
  }
  for (const uid of toDisable) {
    await admin.auth().updateUser(uid, { disabled: true });
    await admin.auth().revokeRefreshTokens(uid);
  }
  const stillEnabled = [];
  for (const uid of toDisable) if (!(await admin.auth().getUser(uid)).disabled) stillEnabled.push(uid);
  console.log(`\nDisabled ${toDisable.length}. Still enabled after read-back: ${stillEnabled.length}${stillEnabled.length ? ` (${stillEnabled.join(', ')})` : ''}.`);
})().catch((e) => { console.error(e.message); process.exit(1); });
