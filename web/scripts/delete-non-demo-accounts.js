#!/usr/bin/env node
// Mock defense M19 (Bench, 2026-10-22). Dry run by default; --apply deletes.
//   node --env-file=.env.local scripts/delete-non-demo-accounts.js [--apply]
//
// Deletes every account except the six demo+<role>@philview.local ones -- customers AND staff,
// owner@philview.org included -- but ONLY the accounts (Bench 16:20: "just the accounts, not the data
// done by those accounts"). Per account: the Firebase Auth user, users/{uid} with everything inside it
// (saved Philip chats, wishlist, saved lots, furniture layouts, push tokens, staff notes -- Bench 16:47:
// "delete those with the account"), its own notification inbox, and for staff the @philview.org
// forwarding rule plus staffMailForwards / staffPersonalInboxes / staffSecondFactor. Appointments,
// inquiries, transactions, schedules, balances, quotations, documents, interiors and activity records
// are KEPT; they carry the person's name, so they still read correctly.
const admin = require('firebase-admin');

const apply = process.argv.includes('--apply');
admin.initializeApp({ projectId: 'philview-f38b8' });
const db = admin.firestore();

const DEMO_EMAILS = new Set(
  ['owner', 'director', 'broker', 'accountant', 'marketing', 'client'].map((role) => `demo+${role}@philview.local`)
);
const SUBCOLLECTIONS = ['chat_sessions', 'wishlist', 'savedLots', 'propertyLayouts', 'fcmTokens', 'propertyNotes'];

const cf = (() => {
  const token = process.env.CLOUDFLARE_EMAIL_ROUTING_TOKEN?.trim();
  const accountId = process.env.CLOUDFLARE_ACCOUNT_ID?.trim();
  const zoneId = process.env.CLOUDFLARE_ZONE_ID?.trim();
  return token && accountId && zoneId ? { token, accountId, zoneId } : null;
})();

async function cfDelete(path) {
  const res = await fetch(`https://api.cloudflare.com/client/v4${path}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${cf.token}` },
  });
  const body = await res.json().catch(() => ({}));
  // 404: already gone, which is the state we want.
  if (!res.ok && res.status !== 404) throw new Error(`Cloudflare ${res.status}: ${(body.errors || []).map((e) => e.message).join('; ')}`);
}

async function listAllAuthUsers() {
  const users = [];
  let pageToken;
  do {
    const page = await admin.auth().listUsers(1000, pageToken);
    users.push(...page.users);
    pageToken = page.pageToken;
  } while (pageToken);
  return users;
}

(async () => {
  const [authUsers, userDocs] = await Promise.all([listAllAuthUsers(), db.collection('users').get()]);
  const byUid = new Map();
  for (const u of authUsers) byUid.set(u.uid, { uid: u.uid, email: u.email || '', auth: true, doc: null });
  for (const d of userDocs.docs) {
    const entry = byUid.get(d.id) || { uid: d.id, email: '', auth: false, doc: null };
    entry.doc = d.data();
    if (!entry.email) entry.email = d.data().email || '';
    byUid.set(d.id, entry);
  }

  const keep = [];
  const remove = [];
  for (const entry of byUid.values()) {
    (DEMO_EMAILS.has(entry.email.toLowerCase()) ? keep : remove).push(entry);
  }
  const demoFound = new Set(keep.map((k) => k.email.toLowerCase()));
  const demoMissing = [...DEMO_EMAILS].filter((e) => !demoFound.has(e));

  console.log(`Accounts found: ${byUid.size} (Auth ${authUsers.length}, users/ records ${userDocs.size})`);
  console.log(`KEEP (${keep.length}): ${keep.map((k) => k.email).sort().join(', ')}`);
  if (demoMissing.length) console.log(`  WARNING: demo accounts not found: ${demoMissing.join(', ')}`);
  console.log(`\nDELETE (${remove.length}):`);

  const plan = [];
  for (const entry of remove.sort((a, b) => String(a.doc?.role).localeCompare(String(b.doc?.role)) || a.email.localeCompare(b.email))) {
    const ref = db.collection('users').doc(entry.uid);
    const counts = {};
    if (entry.doc) {
      for (const sub of SUBCOLLECTIONS) {
        const n = (await ref.collection(sub).count().get()).data().count;
        if (n) counts[sub] = n;
      }
    }
    const notices = (await db.collection('notifications').where('uid', '==', entry.uid).count().get()).data().count;
    const forward = (await db.collection('staffMailForwards').doc(entry.uid).get()).data() || null;
    const inbox = (await db.collection('staffPersonalInboxes').doc(entry.uid).get()).exists;
    const secondFactor = (await db.collection('staffSecondFactor').doc(entry.uid).get()).exists;
    plan.push({ entry, notices, forward, inbox, secondFactor });
    const parts = [
      entry.auth ? 'Auth' : 'no Auth',
      entry.doc ? 'record' : 'NO record',
      ...Object.entries(counts).map(([k, v]) => `${k} ${v}`),
      notices ? `notifications ${notices}` : '',
      forward ? `forwarding ${forward.address || ''} -> ${forward.forwardTo || ''}` : '',
      inbox ? 'personal inbox' : '',
      secondFactor ? 'pending 2FA code' : '',
    ].filter(Boolean);
    console.log(`  ${entry.uid}  ${entry.doc?.role ?? '(no role)'}  ${entry.doc?.name ?? ''} <${entry.email}>  ${entry.doc?.archived ? '[archived] ' : ''}${parts.join(' · ')}`);
  }

  const forwards = plan.filter((p) => p.forward);
  if (forwards.length && !cf) console.log(`\nWARNING: ${forwards.length} forwarding rule(s) listed but no Cloudflare credentials in the environment; --apply would delete the records but leave the rules in Cloudflare.`);

  if (!apply) {
    console.log(`\nDRY RUN: ${plan.length} account(s) would be deleted, nothing written. Their appointments, inquiries, transactions, schedules, quotations and documents are kept. Re-run with --apply.`);
    return;
  }

  const failures = [];
  const destinations = new Map();
  for (const { entry, forward } of plan) {
    try {
      if (forward && cf) {
        if (forward.ruleId) await cfDelete(`/zones/${cf.zoneId}/email/routing/rules/${encodeURIComponent(forward.ruleId)}`);
        if (forward.destinationId) destinations.set(forward.destinationId, forward.forwardTo);
      }
      if (entry.auth) {
        await admin.auth().deleteUser(entry.uid).catch((e) => { if (e.code !== 'auth/user-not-found') throw e; });
      }
      await db.recursiveDelete(db.collection('users').doc(entry.uid));
      for (const col of ['staffMailForwards', 'staffPersonalInboxes', 'staffSecondFactor']) await db.collection(col).doc(entry.uid).delete();
      const inbox = await db.collection('notifications').where('uid', '==', entry.uid).get();
      for (let i = 0; i < inbox.docs.length; i += 400) {
        const batch = db.batch();
        inbox.docs.slice(i, i + 400).forEach((d) => batch.delete(d.ref));
        await batch.commit();
      }
    } catch (e) {
      failures.push(`${entry.uid} <${entry.email}>: ${e.message}`);
    }
  }
  // A Cloudflare destination (the personal inbox) goes once no remaining forward uses it.
  for (const [destinationId, forwardTo] of destinations) {
    const stillUsed = await db.collection('staffMailForwards').where('forwardTo', '==', forwardTo).limit(1).get();
    if (stillUsed.empty) await cfDelete(`/accounts/${cf.accountId}/email/routing/addresses/${encodeURIComponent(destinationId)}`).catch((e) => failures.push(`destination ${forwardTo}: ${e.message}`));
  }

  // Read back.
  let left = 0;
  for (const { entry } of plan) {
    const authLeft = await admin.auth().getUser(entry.uid).then(() => true, () => false);
    const docLeft = (await db.collection('users').doc(entry.uid).get()).exists;
    if (authLeft || docLeft) left += 1;
  }
  const demoLeft = (await listAllAuthUsers()).filter((u) => DEMO_EMAILS.has((u.email || '').toLowerCase())).length;
  console.log(`\nDeleted ${plan.length - left}/${plan.length}. Still present after read-back: ${left}. Demo accounts present: ${demoLeft}/6.`);
  if (failures.length) console.log(`Failures:\n  ${failures.join('\n  ')}`);
})().catch((e) => { console.error(e.message); process.exit(1); });
