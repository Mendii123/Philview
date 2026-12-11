#!/usr/bin/env node
/**
 * Writes `appConfig/android` -- the Android app's version gate (QA #20, web half).
 *
 * ## Why it exists
 *
 * Every APK up to v1.10.2 (versionCode 20) calls a web hostname that has answered 404 since about
 * 2026-09-14, so Philip, quotation responses and staff notifications fail on those phones -- and
 * there was no way to tell a customer to update. From the build that adds the gate, the app reads
 * this document at startup, BEFORE sign-in.
 *
 * ## What each field means ON ANDROID (`util/AppVersionGate.kt` in the mobile repo)
 *
 * The gate is a HARD block and nothing else (Bench, 2026-10-01). There is no dismissable "a new
 * version is available" note: a build is either let in or stopped at a "Please update" screen.
 *
 *   minSupportedVersionCode  an installed build BELOW it is blocked until the customer updates
 *   latestVersionCode        the published APK's real versionCode. A build AT OR ABOVE it is never
 *                            blocked, whatever the minimum says. It is NOT a reminder threshold: a
 *                            build between the minimum and the latest is shown nothing at all
 *   latestVersionName        shown on the block screen ("1.10.3"); never compared
 *   downloadUrl              where the block screen's Download button goes (the pinned APK url)
 *   message                  the sentence on the block screen. OMITTED unless `--message` is given,
 *                            so the app shows its own "This version of Philview is no longer
 *                            supported..." text. The softer push text belongs to
 *                            `notify-app-update.js` and is deliberately not reused here
 *   updatedAt                server timestamp of this write
 *
 * It lives in Firestore rather than on the web host on purpose: the gate has to survive the exact
 * failure that prompted it, a wrong or dead web hostname baked into an installed APK. The rules
 * block (`match /appConfig/{docId}`) is public read and `allow write: if false`, so ONLY this
 * Admin SDK script writes it. **Deploy `firestore:rules` before any APK reads it**, and an APK that
 * cannot read the document must let the customer in -- offline must never mean locked out.
 *
 * **APKs v1.10.2 and older have no gate and never read this document.** The only things that reach
 * them are a data-only push and an in-app notification: `scripts/notify-app-update.js`.
 *
 * ## Where the values come from -- nothing that can lock a customer out is typed here
 *
 * - `downloadUrl` is parsed out of `src/lib/appDownload.ts` (`ANDROID_APP_DOWNLOAD_URL`), the same
 *   way `build-apk-qr.js` and `publish-apk.js` read it, so the gate, the site link and the printed
 *   QR cannot point at different builds.
 * - `latestVersionName` is the version IN that url (`philview-v1.10.3.apk` -> `1.10.3`).
 * - `latestVersionCode` is `ANDROID_APP_VERSION_CODE` from the same file, which `publish-apk.js`
 *   reads out of the APK's own manifest and writes beside the url. It is not an argument, because
 *   it is the lock-out input: an overstated latest plus a minimum to match blocks every gated
 *   install, and the Download button then serves the same blocked build. `--latest` is still
 *   accepted, but only as a cross-check -- a value that differs from the pinned code is refused.
 * - `--min` is the only number typed. It is refused above the published build's code (it would
 *   demand a build that does not exist).
 * - A pinned APK that is v1.10.2 or older is refused outright: no build that reads this document
 *   could be below it, so the write would only prove the APK was not published first.
 *
 * So **publish the APK first** (`publish-apk.js --apply` rewrites the url and the code together),
 * deploy the web app and the rules, then run this. The full order is in `src/lib/appDownload.ts`.
 *
 * ## Usage
 *
 *   node scripts/seed-app-config.js --min 21                    # dry run: prints the doc
 *   node scripts/seed-app-config.js --min 21 --apply            # writes it
 *   node scripts/seed-app-config.js --min 21 --message "..."    # custom block-screen text
 *
 * **Dry run is the DEFAULT and `--apply` is REQUIRED** (the `fix-property-types.js` convention, not
 * the `seed:*` one): this changes what every installed app does at startup. The dry run reads no
 * live data and needs no credentials; `--apply` needs GOOGLE_APPLICATION_CREDENTIALS. Idempotent:
 * re-running overwrites the one document with the same values (and a new `updatedAt`).
 *
 * `--apply` reads the document already there first and refuses, unless `--force` is added, to
 * LOWER `latestVersionCode` (a stale checkout announcing an older build) or to change the
 * `downloadUrl` while keeping the same `latestVersionCode` (two different APKs cannot share one).
 */

'use strict';

const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const DOWNLOAD_SOURCE = path.join(ROOT, 'src', 'lib', 'appDownload.ts');
const COLLECTION = 'appConfig';
const DOC_ID = 'android';

/**
 * The newest APK with NO version gate, and the dead web hostname: v1.10.2, versionCode 20. The
 * first build that can read `appConfig/android` is the one after it. `notify-app-update.js` uses
 * the same pair to refuse announcing a build that is not newer than the broken ones.
 */
const LAST_UNGATED_VERSION_NAME = '1.10.2';
const LAST_UNGATED_VERSION_CODE = 20;

/** `ANDROID_APP_DOWNLOAD_URL` out of appDownload.ts's source -- the build-apk-qr.js regex. */
function readDownloadUrl(src) {
  const match = src.match(/ANDROID_APP_DOWNLOAD_URL\s*=\s*['"]([^'"]+)['"]/);
  if (!match) throw new Error(`Could not find ANDROID_APP_DOWNLOAD_URL in ${DOWNLOAD_SOURCE}`);
  const url = match[1];
  if (!/^https:\/\//.test(url)) throw new Error(`ANDROID_APP_DOWNLOAD_URL must be https, got "${url}"`);
  return url;
}

/** `ANDROID_APP_VERSION_CODE` out of the same source: the published APK's real versionCode. */
function readVersionCode(src) {
  const match = src.match(/ANDROID_APP_VERSION_CODE\s*=\s*(\d+)\s*;/);
  if (!match) throw new Error(`Could not find ANDROID_APP_VERSION_CODE in ${DOWNLOAD_SOURCE}`);
  return parseVersionCode(match[1], 'ANDROID_APP_VERSION_CODE');
}

/** `.../philview-v1.10.3.apk` -> `1.10.3`; null when the file name carries no x.y.z version. */
function versionNameFromUrl(url) {
  const match = String(url).match(/philview-v(\d+\.\d+\.\d+)\.apk(?:[?#].*)?$/);
  return match ? match[1] : null;
}

/** Orders two `x.y.z` names numerically (`1.10.2` is above `1.9.9`): negative, zero or positive. */
function compareVersionNames(a, b) {
  const parts = (name) => {
    if (!/^\d+\.\d+\.\d+$/.test(String(name))) throw new Error(`Not an x.y.z version: "${name}"`);
    return String(name).split('.').map(Number);
  };
  const left = parts(a);
  const right = parts(b);
  for (let i = 0; i < 3; i += 1) {
    if (left[i] !== right[i]) return left[i] - right[i];
  }
  return 0;
}

/** A positive whole number, as a versionCode is. Refuses "21.5", "-1", "0", "abc" and "". */
function parseVersionCode(raw, name) {
  const label = name.startsWith('ANDROID_') ? name : `--${name}`;
  if (raw === null || raw === undefined) throw new Error(`Missing ${label} (an Android versionCode, e.g. ${label} 21)`);
  if (!/^\d+$/.test(String(raw))) throw new Error(`${label} must be a whole number, got "${raw}"`);
  const value = Number(raw);
  if (!Number.isSafeInteger(value) || value < 1) throw new Error(`${label} must be 1 or more, got "${raw}"`);
  return value;
}

const VALUE_FLAGS = new Set(['--min', '--latest', '--message']);
const SWITCH_FLAGS = new Set(['--apply', '--force']);

/**
 * `--flag value` arguments, walked strictly: every token must be a known flag or the value the
 * flag before it consumes. Anything left over is an error and nothing is written.
 *
 * It used to look flags up with `indexOf`, which ignored whatever it did not recognise as a flag.
 * `--message Please update now --apply` (unquoted) wrote `message: "Please"` to the production
 * gate, and `--min 20 --min 30` silently used 20.
 */
function parseArgs(argv) {
  const values = new Map();
  const switches = new Set();
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (SWITCH_FLAGS.has(arg)) {
      if (switches.has(arg)) throw new Error(`${arg} was given more than once`);
      switches.add(arg);
    } else if (VALUE_FLAGS.has(arg)) {
      if (values.has(arg)) throw new Error(`${arg} was given more than once`);
      const next = argv[i + 1];
      if (next === undefined || next.startsWith('--')) throw new Error(`${arg} needs a value`);
      values.set(arg, next);
      i += 1;
    } else if (arg.startsWith('--')) {
      throw new Error(`Unknown argument ${arg}`);
    } else {
      throw new Error(`Unexpected argument "${arg}" (a value with spaces must be quoted)`);
    }
  }
  return {
    apply: switches.has('--apply'),
    force: switches.has('--force'),
    min: parseVersionCode(values.get('--min'), 'min'),
    latest: values.has('--latest') ? parseVersionCode(values.get('--latest'), 'latest') : null,
    message: values.has('--message') ? values.get('--message') : null,
  };
}

/**
 * The document, minus `updatedAt` (a server timestamp, added at write time).
 *
 * `publishedVersionCode` is the pinned `ANDROID_APP_VERSION_CODE` and becomes `latestVersionCode`.
 * `latest` is the optional `--latest` cross-check and must equal it.
 */
function buildAppConfig({ min, latest, publishedVersionCode, downloadUrl, message }) {
  const latestVersionName = versionNameFromUrl(downloadUrl);
  if (!latestVersionName) {
    throw new Error(
      `Could not read a version from "${downloadUrl}" (expected .../philview-vX.Y.Z.apk). ` +
        'latestVersionName is taken from the URL so it cannot name a build the URL does not serve.'
    );
  }
  const published = parseVersionCode(publishedVersionCode, 'ANDROID_APP_VERSION_CODE');
  const nameIsGated = compareVersionNames(latestVersionName, LAST_UNGATED_VERSION_NAME) > 0;
  const codeIsGated = published > LAST_UNGATED_VERSION_CODE;
  if (nameIsGated !== codeIsGated) {
    throw new Error(
      `src/lib/appDownload.ts pins v${latestVersionName} with versionCode ${published}, which cannot both ` +
        `be right: v${LAST_UNGATED_VERSION_NAME} is versionCode ${LAST_UNGATED_VERSION_CODE}. ` +
        'Re-run publish-apk.js, which writes the two together. Refused.'
    );
  }
  if (!nameIsGated) {
    throw new Error(
      `The pinned APK is v${latestVersionName} (versionCode ${published}), a build with no version gate. ` +
        'No app that reads appConfig/android could be older than it, so this write would only announce ' +
        'the broken build. Publish the new APK first (publish-apk.js --apply). Refused.'
    );
  }
  if (latest !== null && latest !== undefined && latest !== published) {
    throw new Error(
      `--latest ${latest} is not the published APK's versionCode (${published}, from ` +
        'ANDROID_APP_VERSION_CODE). latestVersionCode must be the real build, or a customer who ' +
        'updates is blocked again. Leave --latest out, or publish that build first. Refused.'
    );
  }
  if (min > published) {
    throw new Error(
      `--min ${min} is above the published APK's versionCode (${published}): that demands a build ` +
        'that does not exist and would lock every customer out. Refused.'
    );
  }
  const doc = {
    minSupportedVersionCode: min,
    latestVersionCode: published,
    latestVersionName,
    downloadUrl,
  };
  if (message !== null && message !== undefined) {
    const text = String(message).trim();
    if (!text) throw new Error('--message must not be empty');
    doc.message = text;
  }
  return doc;
}

/**
 * Why writing `next` over the document already in Firestore looks like a mistake; empty when it
 * does not. `existing` is the stored data, or null/undefined when there is no document yet.
 *
 * A RAISED minimum is deliberately not one of them: with `latestVersionCode` tied to the published
 * APK, Android lets that build in whatever the minimum says, so raising it cannot lock out anyone
 * who can still download their way out.
 */
function reasonsToRefuseOverwrite(existing, next) {
  if (!existing) return [];
  const problems = [];
  const before = existing.latestVersionCode;
  if (typeof before === 'number' && next.latestVersionCode < before) {
    problems.push(
      `latestVersionCode would go DOWN, ${before} -> ${next.latestVersionCode}. versionCodes only ` +
        'increase, so this checkout is probably behind the published APK.'
    );
  }
  if (
    typeof before === 'number' &&
    next.latestVersionCode === before &&
    typeof existing.downloadUrl === 'string' &&
    existing.downloadUrl !== next.downloadUrl
  ) {
    problems.push(
      `downloadUrl would change (${existing.downloadUrl} -> ${next.downloadUrl}) while latestVersionCode ` +
        `stays ${before}. Two different APKs cannot share a versionCode.`
    );
  }
  return problems;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const source = fs.readFileSync(DOWNLOAD_SOURCE, 'utf8');
  const data = buildAppConfig({
    min: args.min,
    latest: args.latest,
    publishedVersionCode: readVersionCode(source),
    downloadUrl: readDownloadUrl(source),
    message: args.message,
  });

  console.log(`Published APK: v${data.latestVersionName}, versionCode ${data.latestVersionCode}`);
  console.log(`Blocks every gated build below versionCode ${data.minSupportedVersionCode}.`);
  if (!('message' in data)) console.log("No message: the app shows its own 'no longer supported' text.");
  console.log(`\n${COLLECTION}/${DOC_ID}:`);
  console.log(JSON.stringify({ ...data, updatedAt: '<server timestamp>' }, null, 2));

  if (!args.apply) {
    console.log('\nDRY RUN: nothing was written. Re-run with --apply to write it.');
    return;
  }

  if (!process.env.GOOGLE_APPLICATION_CREDENTIALS) {
    console.error('GOOGLE_APPLICATION_CREDENTIALS is not set (--apply writes production Firestore).');
    process.exit(1);
  }
  const { initializeApp, applicationDefault, getApps } = require('firebase-admin/app');
  const { getFirestore, FieldValue } = require('firebase-admin/firestore');
  if (!getApps().length) initializeApp({ credential: applicationDefault() });
  const ref = getFirestore().collection(COLLECTION).doc(DOC_ID);

  const existing = await ref.get();
  const problems = reasonsToRefuseOverwrite(existing.exists ? existing.data() : null, data);
  if (problems.length > 0) {
    console.error(`\nThe ${COLLECTION}/${DOC_ID} already in Firestore disagrees with this write:`);
    problems.forEach((problem) => console.error(`  - ${problem}`));
    if (!args.force) {
      console.error('Nothing was written. Fix the cause, or add --force if this is intended.');
      process.exit(1);
    }
    console.error('--force given: writing anyway.');
  }

  // set() without merge, so a `message` left out of this run does not survive from an earlier one.
  await ref.set({ ...data, updatedAt: FieldValue.serverTimestamp() });
  console.log(`\nWrote ${COLLECTION}/${DOC_ID}.`);
}

module.exports = {
  COLLECTION,
  DOC_ID,
  LAST_UNGATED_VERSION_NAME,
  LAST_UNGATED_VERSION_CODE,
  readDownloadUrl,
  readVersionCode,
  versionNameFromUrl,
  compareVersionNames,
  parseVersionCode,
  parseArgs,
  buildAppConfig,
  reasonsToRefuseOverwrite,
};

if (require.main === module) {
  main().catch((err) => {
    console.error(err instanceof Error ? err.message : err);
    process.exit(1);
  });
}
