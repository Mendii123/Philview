#!/usr/bin/env node
/**
 * Tells every customer with the Android app installed that a new version is out (QA #20).
 *
 * ## Why this, and not the version gate
 *
 * **APKs v1.10.2 and older have no version gate**, and they call a web hostname that has answered
 * 404 since about 2026-09-14, so nothing the web app says reaches them. Two things still do,
 * because both go through Firebase directly: an in-app notification (`notifications/`, read with
 * the Firestore SDK) and a data-only FCM push (drawn by `PhilviewMessagingService` from
 * `data.title` / `data.body`). This script sends both, once, with this text:
 *
 *   "A new version of Philview is available. Please download it at philview.org."
 *
 * Newer APKs read `appConfig/android` instead (`scripts/seed-app-config.js`).
 *
 * ## It is the LAST of five steps, and it checks the earlier ones before it sends
 *
 *   1. `publish-apk.js --apply`        uploads the APK, repoints `ANDROID_APP_DOWNLOAD_URL`
 *   2. commit + deploy the web app     so philview.org serves the new link
 *   3. deploy `firestore:rules`        so the gate document is readable
 *   4. `seed-app-config.js --apply`    writes `appConfig/android` for the new build
 *   5. this script with `--apply`
 *
 * The notice tells people to go to philview.org, and each customer is notified ONCE per version
 * (see "Re-running" below). Sent early it points every customer at the build they already have,
 * and a corrected re-run then reaches nobody. So `--apply` REFUSES, before writing anything,
 * unless all three of these hold (`preflightProblems`):
 *   - the pinned APK is newer than v1.10.2, the last build this notice exists to move people off;
 *   - `appConfig/android` names this same version and download url (proves steps 1 and 4);
 *   - the live https://philview.org/ homepage links to this same url (proves step 2).
 * The dry run runs the same checks and prints what is not ready. There is deliberately no flag to
 * skip them.
 *
 * ## Who receives it
 *
 * Every `users/{uid}` with `role == "client"`, NOT archived (an archived account is signed out
 * and blocked from login, so a notice has no reader), that has at least one token under
 * `users/{uid}/fcmTokens/` -- i.e. a customer who has signed in on the app. Staff have no app.
 *
 * **Deliberately NOT routed through `/api/notify-role`:** that route has no staff-to-every-
 * customer broadcast, and widening it would reopen the forgery surface B40 closed. This is a
 * one-off Admin script run by a person, which bypasses rules the way the route's own Admin SDK
 * does.
 *
 * ## How it sends -- the same three rules as `src/lib/serverPush.ts` (`pushToUids`)
 *
 * That module is TypeScript and cannot be required from a plain Node script, so its logic is
 * PORTED here, minimally, keeping what matters:
 *   1. The notification documents are committed FIRST and the push follows: the document is the
 *      record, the push is only the interruption. A failed push never undoes a written notice.
 *   2. DATA-ONLY payload (`title`, `body`, `type`, `relatedId`, all strings), no `notification`
 *      block, `android.priority: "high"` -- identical delivery foreground or background.
 *   3. Dead tokens are pruned: `messaging/registration-token-not-registered` and
 *      `messaging/invalid-registration-token` delete that token doc; every other failure is left
 *      alone because the token may still be good.
 * If `pushToUids` changes those rules, change them here too.
 *
 * ## Re-running is safe, and it is how a failed push is retried
 *
 * Each notice carries `relatedId: "app-update-v<version>"`, the version taken from the download
 * URL in `src/lib/appDownload.ts`. The notice and the push are tracked SEPARATELY, because the
 * push is the only thing that interrupts a customer on an old APK:
 *   - a customer with no notice for this campaign gets the notice and the push;
 *   - a customer whose notice exists but carries no `pushedAt` gets the push again and NO second
 *     notice -- that is a run whose push phase failed (network drop, FCM error, a killed process,
 *     or a later batch failing after earlier ones committed);
 *   - a customer whose notice carries `pushedAt` is skipped.
 * `pushedAt` is set once FCM accepted the push for at least one of the customer's devices, or
 * every failure was a dead token (nothing left to retry). So running `--apply` twice notifies
 * nobody twice. (A customer who DELETED the notice would get it again; the app lets them delete
 * their own.) Publishing the next APK changes the URL and therefore the id, so the next release
 * notifies everyone afresh.
 *
 * ## Usage
 *
 *   node scripts/notify-app-update.js            # dry run: preflight + counts who would be notified
 *   node scripts/notify-app-update.js --apply    # writes the notices and sends the pushes
 *
 * **Dry run is the DEFAULT and `--apply` is REQUIRED.** Both modes READ LIVE DATA (the audience,
 * the gate document, the live homepage), so both need GOOGLE_APPLICATION_CREDENTIALS and a
 * network connection. The dry run prints counts only, no names or emails.
 */

'use strict';

const fs = require('node:fs');
const path = require('node:path');
const {
  COLLECTION: APP_CONFIG_COLLECTION,
  DOC_ID: APP_CONFIG_DOC_ID,
  LAST_UNGATED_VERSION_NAME,
  readDownloadUrl,
  versionNameFromUrl,
  compareVersionNames,
} = require('./seed-app-config');

const ROOT = path.join(__dirname, '..');
const DOWNLOAD_SOURCE = path.join(ROOT, 'src', 'lib', 'appDownload.ts');

/** The page the notice sends customers to. Its server HTML carries the download link. */
const SITE_URL = 'https://philview.org/';

const UPDATE_TITLE = 'Philview update available';
/** Bench's wording (QA #20). The gate's block screen has its own, harder sentence on Android. */
const UPDATE_MESSAGE = 'A new version of Philview is available. Please download it at philview.org.';
/** Web routes "system" nowhere for a client and Android draws it as plain text: no deep link. */
const UPDATE_TYPE = 'system';

/** The two codes FCM documents as permanently unusable -- the list `pushToUids` prunes on. */
const STALE_TOKEN_CODES = new Set([
  'messaging/registration-token-not-registered',
  'messaging/invalid-registration-token',
]);

/** Firestore batches cap at 500 writes; stay under it. */
const BATCH_LIMIT = 400;

function parseArgs(argv) {
  for (const arg of argv) {
    if (arg !== '--apply') throw new Error(`Unknown argument ${arg} (the only flag is --apply)`);
  }
  return { apply: argv.includes('--apply') };
}

/** `app-update-v1.10.3`, from the pinned download URL. */
function campaignIdFor(downloadUrl) {
  const version = versionNameFromUrl(downloadUrl);
  if (!version) {
    throw new Error(`Could not read a version from "${downloadUrl}" (expected .../philview-vX.Y.Z.apk).`);
  }
  return `app-update-v${version}`;
}

/**
 * Why this campaign must not be sent yet; empty when it may be. Pure, so the suite pins it.
 *
 * - `downloadUrl`  the pinned `ANDROID_APP_DOWNLOAD_URL`
 * - `appConfig`    the data of `appConfig/android`, or null when the document does not exist
 * - `site`         `{ html }` of the live homepage, or `{ error }` when it could not be fetched
 */
function preflightProblems({ downloadUrl, appConfig, site }) {
  const version = versionNameFromUrl(downloadUrl);
  if (!version) return [`Could not read a version from "${downloadUrl}" (expected .../philview-vX.Y.Z.apk).`];
  const problems = [];

  if (compareVersionNames(version, LAST_UNGATED_VERSION_NAME) <= 0) {
    problems.push(
      `The pinned APK is v${version}. v${LAST_UNGATED_VERSION_NAME} and older are the builds this notice ` +
        'exists to move customers off, so there is nothing newer to download. Publish the new APK first ' +
        '(publish-apk.js --apply).'
    );
  }

  if (!appConfig) {
    problems.push(
      `${APP_CONFIG_COLLECTION}/${APP_CONFIG_DOC_ID} does not exist. Run seed-app-config.js --apply ` +
        'first (after deploying firestore:rules).'
    );
  } else if (appConfig.latestVersionName !== version || appConfig.downloadUrl !== downloadUrl) {
    problems.push(
      `${APP_CONFIG_COLLECTION}/${APP_CONFIG_DOC_ID} is seeded for v${appConfig.latestVersionName} ` +
        `(${appConfig.downloadUrl}), not for the pinned v${version}. Run seed-app-config.js --apply first.`
    );
  }

  if (!site || typeof site.html !== 'string') {
    problems.push(
      `Could not read ${SITE_URL} (${(site && site.error) || 'no response'}), so there is no proof ` +
        'the live site serves the new download link.'
    );
  } else if (!site.html.includes(downloadUrl)) {
    const served = site.html.match(/philview-v(\d+\.\d+\.\d+)\.apk/);
    problems.push(
      `${SITE_URL} does not link to the pinned APK yet (it serves ${served ? `v${served[1]}` : 'no APK link'}). ` +
        'Commit the publish and deploy the web app first: the notice sends customers to that page.'
    );
  }
  return problems;
}

/** The notification document, minus `uid` and `createdAt` -- the `/api/notify-role` shape. */
function buildNotification(relatedId) {
  return { type: UPDATE_TYPE, title: UPDATE_TITLE, message: UPDATE_MESSAGE, relatedId };
}

/** The FCM data payload. Every value must be a string, or FCM rejects the whole message. */
function buildPushData(notification) {
  return {
    title: String(notification.title),
    body: String(notification.message),
    type: String(notification.type),
    relatedId: String(notification.relatedId ?? ''),
  };
}

/**
 * Who gets what. `users` is `{ uid, role, archived, tokenCount }[]`; `alreadyNotified` is the set
 * of uids whose notice for this campaign was also pushed; `pushPending` is the set whose notice
 * exists but whose push was never recorded. Returns the uids to notify (notice + push), the uids
 * to re-push (push only), and the reason every other customer was skipped, so the dry run can say
 * why the numbers are what they are.
 */
function selectAudience(users, alreadyNotified = new Set(), pushPending = new Set()) {
  const result = { notify: [], repush: [], archived: 0, noDevice: 0, alreadyNotified: 0, notClient: 0 };
  for (const user of users) {
    if (user.role !== 'client') {
      result.notClient += 1;
    } else if (user.archived === true) {
      result.archived += 1;
    } else if (!(user.tokenCount > 0)) {
      result.noDevice += 1;
    } else if (alreadyNotified.has(user.uid)) {
      result.alreadyNotified += 1;
    } else if (pushPending.has(user.uid)) {
      result.repush.push(user.uid);
    } else {
      result.notify.push(user.uid);
    }
  }
  return result;
}

/** Tokens FCM said are dead, by position in the multicast response. */
function staleTokensFrom(responses, tokens) {
  const stale = [];
  responses.forEach((result, index) => {
    if (result.success) return;
    const code = result.error && result.error.code;
    if (STALE_TOKEN_CODES.has(code) && tokens[index]) stale.push(tokens[index]);
  });
  return stale;
}

/**
 * Whether a customer's push needs no retry: FCM accepted it for at least one device, or every
 * failure was a dead token. A multicast where every device failed for a reason that may pass
 * (FCM down, quota) is NOT settled, so the next run pushes again.
 */
function pushIsSettled(response, staleCount) {
  return response.successCount > 0 || response.failureCount === staleCount;
}

async function fetchSite() {
  try {
    const res = await fetch(SITE_URL, { redirect: 'follow' });
    if (!res.ok) return { error: `HTTP ${res.status}` };
    return { html: await res.text() };
  } catch (err) {
    return { error: err instanceof Error ? err.message : String(err) };
  }
}

async function main() {
  const { apply } = parseArgs(process.argv.slice(2));
  const downloadUrl = readDownloadUrl(fs.readFileSync(DOWNLOAD_SOURCE, 'utf8'));
  const relatedId = campaignIdFor(downloadUrl);
  const notification = buildNotification(relatedId);

  if (!process.env.GOOGLE_APPLICATION_CREDENTIALS) {
    console.error('GOOGLE_APPLICATION_CREDENTIALS is not set (both modes read live data).');
    process.exit(1);
  }
  const { initializeApp, applicationDefault, getApps } = require('firebase-admin/app');
  const { getFirestore, FieldValue } = require('firebase-admin/firestore');
  const { getMessaging } = require('firebase-admin/messaging');
  const app = getApps().length ? getApps()[0] : initializeApp({ credential: applicationDefault() });
  const db = getFirestore(app);

  console.log(`Announcing Philview v${versionNameFromUrl(downloadUrl)}  (campaign ${relatedId})`);
  console.log(`  download  ${downloadUrl}`);
  console.log(`  text      "${notification.title}" / "${notification.message}"`);

  // The earlier steps, checked before anything is read about the audience or written.
  const gate = await db.collection(APP_CONFIG_COLLECTION).doc(APP_CONFIG_DOC_ID).get();
  const problems = preflightProblems({
    downloadUrl,
    appConfig: gate.exists ? gate.data() : null,
    site: await fetchSite(),
  });
  if (problems.length > 0) {
    console.error('\nNOT READY TO SEND:');
    problems.forEach((problem) => console.error(`  - ${problem}`));
    if (apply) {
      console.error('\nNothing was written or sent.');
      process.exit(1);
    }
  } else {
    console.log('\nPreflight passed: a newer APK is published, the gate is seeded for it, and the live site links to it.');
  }

  // The audience: every client, with the tokens each has registered.
  const clients = await db.collection('users').where('role', '==', 'client').get();
  const tokensByUid = new Map();
  const users = [];
  for (const doc of clients.docs) {
    const data = doc.data() || {};
    const tokens = new Map(); // token -> token doc id, so a dead one can be deleted
    if (data.archived !== true) {
      const snap = await doc.ref.collection('fcmTokens').get();
      snap.docs.forEach((tokenDoc) => {
        const token = tokenDoc.data() && tokenDoc.data().token;
        if (typeof token === 'string' && token) tokens.set(token, tokenDoc.id);
      });
    }
    tokensByUid.set(doc.id, tokens);
    users.push({ uid: doc.id, role: data.role, archived: data.archived, tokenCount: tokens.size });
  }

  // What an earlier run already did for this campaign: the notice, and separately the push.
  const sent = await db.collection('notifications').where('relatedId', '==', relatedId).get();
  const alreadyNotified = new Set();
  const noticeRefByUid = new Map();
  for (const doc of sent.docs) {
    const data = doc.data() || {};
    if (!data.uid) continue;
    if (data.pushedAt) alreadyNotified.add(data.uid);
    else if (!noticeRefByUid.has(data.uid)) noticeRefByUid.set(data.uid, doc.ref);
  }
  const pushPending = new Set([...noticeRefByUid.keys()].filter((uid) => !alreadyNotified.has(uid)));
  const audience = selectAudience(users, alreadyNotified, pushPending);
  const recipients = [...audience.notify, ...audience.repush];
  const devices = recipients.reduce((n, uid) => n + tokensByUid.get(uid).size, 0);

  console.log(`\n${clients.size} client account(s): ${audience.notify.length} to notify and ` +
    `${audience.repush.length} to re-push (notice already written, push not recorded), on ${devices} device(s); ` +
    `skipped ${audience.archived} archived, ${audience.noDevice} with no registered device, ` +
    `${audience.alreadyNotified} already notified.`);

  if (!apply) {
    console.log('\nDRY RUN: nothing was written or sent.' +
      (problems.length > 0 ? ' --apply would REFUSE until the items above are fixed.' : ' Re-run with --apply to send.'));
    return;
  }
  if (recipients.length === 0) {
    console.log('\nNothing to send.');
    return;
  }

  // 1. The record first. Each ref is kept so the push can be recorded on the same document.
  for (let i = 0; i < audience.notify.length; i += BATCH_LIMIT) {
    const batch = db.batch();
    for (const uid of audience.notify.slice(i, i + BATCH_LIMIT)) {
      const ref = db.collection('notifications').doc();
      noticeRefByUid.set(uid, ref);
      batch.set(ref, {
        ...notification,
        uid,
        read: false,
        createdAt: FieldValue.serverTimestamp(),
      });
    }
    await batch.commit();
  }
  console.log(`\nWrote ${audience.notify.length} notification(s).`);

  // 2. Then the interruption, per user so one unreachable customer cannot stop the rest.
  const data = buildPushData(notification);
  let delivered = 0;
  let failed = 0;
  let pruned = 0;
  let unsettled = 0;
  for (const uid of recipients) {
    const tokenDocs = tokensByUid.get(uid);
    const tokens = [...tokenDocs.keys()];
    try {
      const response = await getMessaging(app).sendEachForMulticast({
        tokens,
        data,
        android: { priority: 'high' },
      });
      delivered += response.successCount;
      failed += response.failureCount;
      const stale = staleTokensFrom(response.responses, tokens);
      // 3. Prune what FCM says is dead.
      await Promise.all(
        stale.map((token) =>
          db.collection('users').doc(uid).collection('fcmTokens').doc(tokenDocs.get(token)).delete()
        )
      );
      pruned += stale.length;
      // 4. Record the push on the notice, so a re-run retries only the customers it missed.
      if (pushIsSettled(response, stale.length)) {
        await noticeRefByUid.get(uid).update({ pushedAt: FieldValue.serverTimestamp() });
      } else {
        unsettled += 1;
      }
    } catch (err) {
      failed += tokens.length;
      unsettled += 1;
      console.error(`push failed for ${uid}:`, err instanceof Error ? err.message : err);
    }
  }
  console.log(`Pushed to ${delivered} device(s); ${failed} failed; pruned ${pruned} dead token(s).`);
  if (unsettled > 0) {
    console.log(`${unsettled} customer(s) have the notice but no recorded push. ` +
      'Re-run with --apply to push to them again; no second notice is written.');
  }
}

module.exports = {
  SITE_URL,
  UPDATE_TITLE,
  UPDATE_MESSAGE,
  UPDATE_TYPE,
  STALE_TOKEN_CODES,
  parseArgs,
  campaignIdFor,
  preflightProblems,
  buildNotification,
  buildPushData,
  selectAudience,
  staleTokensFrom,
  pushIsSettled,
};

if (require.main === module) {
  main().catch((err) => {
    console.error(err instanceof Error ? err.message : err);
    process.exit(1);
  });
}
