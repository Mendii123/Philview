#!/usr/bin/env node
/**
 * Publish a newly cut Android APK: upload to R2, repoint the site, regenerate the QR.
 *
 * **This exists because "cut a new APK" is a four-step chain and three of the steps are silent when
 * skipped.** Before this script the sequence was: build the APK in the mobile repo, upload it,
 * hand-edit `ANDROID_APP_DOWNLOAD_URL`, then remember to re-run `build-apk-qr.js`. Forgetting the
 * last one leaves a **printed QR pointing at the previous version**, which is worse than a broken
 * link because it silently installs a stale build.
 *
 * Usage, from the WEB repo:
 *
 *   node scripts/publish-apk.js --version 1.9.3 --file "<path to app-release.apk>"
 *   node scripts/publish-apk.js --version 1.9.3 --file "<path>" --apply
 *
 * **The APK's `versionCode` is read out of the file itself** (`scripts/lib/apk-version.js`) and
 * written to `ANDROID_APP_VERSION_CODE` in the same edit as the url. That number becomes the
 * Android version gate's `latestVersionCode`, the one value that can lock customers out if it
 * overstates the build, so it is never typed. `--version-code N` is only a cross-check (refused if
 * it differs from the file) and the fallback if a future APK's manifest cannot be read. A code
 * LOWER than the one already pinned is refused, and so is the same code under a different version
 * name: Android compares the code, and it must rise with every release.
 *
 * **Dry run is the DEFAULT and `--apply` is REQUIRED**, matching `fix-property-types.js` and
 * `build-model-previews.js` rather than `seed:*` — this publishes a public artefact and rewrites a
 * customer-facing link.
 *
 * ## The two traps this bakes in, both already paid for
 *
 * 1. **`wrangler r2 object put` writes to a LOCAL SIMULATOR unless you pass `--remote`.** It prints
 *    `Resource location: local` and then `Upload complete.` — a success message for an upload that
 *    went nowhere. Hit on 2026-09-21 during the first real upload. `--remote` is not optional here.
 * 2. **`--content-type application/vnd.android.package-archive` is load-bearing.** Served as
 *    `application/octet-stream`, some Android browsers will not hand the file to the package
 *    installer, so the download appears to work and the install silently does not.
 *
 * ## What it deliberately does NOT do
 *
 * It does not build the APK — that is Gradle in the mobile repo — and it does not commit or deploy.
 * The web app keeps serving the old link until someone deploys, because **a merge is not a deploy**
 * on this project.
 *
 * It does not move the Android version gate either (QA #20), and **it is only the first of five
 * steps.** The two scripts that follow read the constants this one rewrites, but the customers
 * they reach are sent to philview.org, which serves the DEPLOYED link, not the file on disk:
 *
 *   1. this script with `--apply`
 *   2. commit, then deploy the web app, so philview.org serves the new link
 *   3. deploy `firestore:rules` (the `appConfig` block must be live before an APK reads the gate)
 *   4. `node scripts/seed-app-config.js --min <versionCode> --apply` (writes `appConfig/android`)
 *   5. `node scripts/notify-app-update.js --apply` (tells customers on APKs too old to read the gate)
 *
 * Steps 4 and 5 are dry-run by default. Step 5 notifies each customer once per version and checks
 * steps 1, 2 and 4 before it sends, because a notice sent early cannot be sent again.
 */

'use strict';

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { execFileSync } = require('node:child_process');
const { readApkVersionCode } = require('./lib/apk-version');

const ROOT = path.join(__dirname, '..');
const DOWNLOAD_SOURCE = path.join(ROOT, 'src', 'lib', 'appDownload.ts');
const BUCKET = 'philview-downloads';

const args = process.argv.slice(2);
const flag = (name) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : null;
};
const APPLY = args.includes('--apply');
const VERSION = flag('version');
const FILE = flag('file');
const VERSION_CODE_FLAG = flag('version-code');

function fail(msg) {
  console.error(`\n${msg}`);
  process.exit(1);
}

/**
 * The bucket's public hostname, parsed out of the CURRENT url rather than hardcoded.
 *
 * One source of truth: if the bucket is later moved behind a custom domain, editing
 * `ANDROID_APP_DOWNLOAD_URL` once is enough and this script follows it. A second copy here would be
 * exactly the drift the repo's other parse-don't-restate scripts exist to avoid.
 */
function readPublicOrigin(src) {
  const m = src.match(/ANDROID_APP_DOWNLOAD_URL\s*=\s*\n?\s*['"](https:\/\/[^/'"]+)\//);
  if (!m) fail(`Could not parse the current download origin from ${DOWNLOAD_SOURCE}`);
  return m[1];
}

/** `.../philview-v1.10.2.apk` in the current constant -> `1.10.2`; null if it names no version. */
function readPinnedVersionName(src) {
  const m = src.match(/ANDROID_APP_DOWNLOAD_URL\s*=\s*\n?\s*['"][^'"]*philview-v(\d+\.\d+\.\d+)\.apk['"]/);
  return m ? m[1] : null;
}

/** The `ANDROID_APP_VERSION_CODE` currently pinned; null if the constant is missing. */
function readPinnedVersionCode(src) {
  const m = src.match(/ANDROID_APP_VERSION_CODE\s*=\s*(\d+)\s*;/);
  return m ? Number(m[1]) : null;
}

/**
 * The versionCode this publish will pin: the APK's own, cross-checked against `--version-code`.
 *
 * `fromApk` is `{ code }` or `{ error }`. Throws when the two disagree, when neither is usable,
 * when the code would go DOWN, or when a different version name reuses the pinned code.
 */
function resolveVersionCode({ fromApk, flagValue, version, pinnedName, pinnedCode }) {
  let flagCode = null;
  if (flagValue !== null && flagValue !== undefined) {
    if (!/^\d+$/.test(String(flagValue)) || Number(flagValue) < 1) {
      throw new Error(`--version-code must be a whole number of 1 or more, got "${flagValue}"`);
    }
    flagCode = Number(flagValue);
  }
  let code;
  if (typeof fromApk.code === 'number') {
    if (flagCode !== null && flagCode !== fromApk.code) {
      throw new Error(
        `--version-code ${flagCode} does not match the APK, whose manifest says versionCode ${fromApk.code}.`
      );
    }
    code = fromApk.code;
  } else if (flagCode !== null) {
    code = flagCode;
  } else {
    throw new Error(
      `Could not read versionCode from the APK (${fromApk.error}). ` +
        'Check the file, or pass --version-code N from app/build.gradle.kts.'
    );
  }
  if (pinnedCode !== null && code < pinnedCode) {
    throw new Error(
      `This APK is versionCode ${code}, below the ${pinnedCode} already published. ` +
        'Android refuses to install a lower code over a higher one. Wrong file?'
    );
  }
  if (pinnedCode !== null && code === pinnedCode && pinnedName !== null && pinnedName !== version) {
    throw new Error(
      `This APK is versionCode ${code}, the same as the published v${pinnedName}, but --version says ` +
        `${version}. Bump versionCode in app/build.gradle.kts and rebuild: the version gate tells ` +
        'builds apart by code, not by name.'
    );
  }
  return code;
}

/**
 * `appDownload.ts` with BOTH constants rewritten. They are replaced together or not at all, so the
 * url can never be left serving one build while the code names another.
 */
function repointDownloadSource(src, publicUrl, versionCode) {
  const urlPattern = /(ANDROID_APP_DOWNLOAD_URL\s*=\s*\n?\s*)['"]https:\/\/[^'"]+['"]/;
  const codePattern = /(ANDROID_APP_VERSION_CODE\s*=\s*)\d+(\s*;)/;
  if (!urlPattern.test(src)) throw new Error('Could not rewrite ANDROID_APP_DOWNLOAD_URL -- pattern did not match.');
  if (!codePattern.test(src)) throw new Error('Could not rewrite ANDROID_APP_VERSION_CODE -- pattern did not match.');
  return src.replace(urlPattern, `$1'${publicUrl}'`).replace(codePattern, `$1${versionCode}$2`);
}

const sha256 = (buf) => crypto.createHash('sha256').update(buf).digest('hex');
const mb = (n) => `${(n / 1024 / 1024).toFixed(1)} MB`;

async function main() {
  if (!VERSION) fail('Missing --version (e.g. --version 1.9.3)');
  if (!FILE) fail('Missing --file (path to the built .apk)');
  if (!/^\d+\.\d+\.\d+$/.test(VERSION)) fail(`--version must look like 1.9.3, got "${VERSION}"`);
  if (!fs.existsSync(FILE)) fail(`No such file: ${FILE}`);

  const src = fs.readFileSync(DOWNLOAD_SOURCE, 'utf8');
  const origin = readPublicOrigin(src);
  const objectName = `philview-v${VERSION}.apk`;
  const publicUrl = `${origin}/${objectName}`;

  const local = fs.readFileSync(FILE);
  const localHash = sha256(local);

  let fromApk;
  try {
    fromApk = { code: readApkVersionCode(local) };
  } catch (err) {
    fromApk = { error: err instanceof Error ? err.message : String(err) };
  }
  let versionCode;
  try {
    versionCode = resolveVersionCode({
      fromApk,
      flagValue: VERSION_CODE_FLAG,
      version: VERSION,
      pinnedName: readPinnedVersionName(src),
      pinnedCode: readPinnedVersionCode(src),
    });
    // Fail before the upload, not after it, if the constants cannot be rewritten.
    repointDownloadSource(src, publicUrl, versionCode);
  } catch (err) {
    fail(err instanceof Error ? err.message : String(err));
  }

  console.log(APPLY ? '*** APPLY: this WILL publish ***' : 'DRY RUN -- pass --apply to publish');
  console.log(`  file    ${FILE}`);
  console.log(`  size    ${mb(local.length)} (${local.length} bytes)`);
  console.log(`  sha256  ${localHash}`);
  console.log(
    `  code    versionCode ${versionCode}` +
      (typeof fromApk.code === 'number' ? ' (read from the APK)' : ' (from --version-code; the APK could not be read)')
  );
  console.log(`  object  ${BUCKET}/${objectName}`);
  console.log(`  url     ${publicUrl}\n`);

  if (!APPLY) {
    console.log('Would: upload --remote, verify the public url, rewrite the url and versionCode, rebuild the QR.');
    return;
  }

  // 1. Upload. `--remote` is mandatory -- see the header.
  //
  // **`shell: true` on Windows is not optional and not cosmetic.** `npx` there is `npx.cmd`,
  // a batch file, and Node refuses to spawn one without a shell since the hardening that
  // followed CVE-2024-27980 -- it fails with `EINVAL ... spawnSync npx.cmd`, which names the
  // syscall and not the cause and reads like a corrupt install. Found 2026-09-21 the first
  // time this path actually ran: the script was written in session 6 AFTER that session had
  // already uploaded by hand, so its own upload had never been executed.
  //
  // With `shell: true` the arguments go through a command line, so the two that can contain
  // spaces are quoted explicitly -- `FILE` is a user-supplied path and on this machine it
  // routinely contains `Philview-Mobile(scaffold)`, parentheses and all.
  console.log('Uploading to R2...');
  const onWindows = process.platform === 'win32';
  execFileSync(
    'npx',
    [
      'wrangler', 'r2', 'object', 'put', `${BUCKET}/${objectName}`,
      '--file', onWindows ? `"${FILE}"` : FILE,
      '--content-type', 'application/vnd.android.package-archive',
      '--remote',
    ],
    { stdio: 'inherit', cwd: ROOT, shell: onWindows }
  );

  // 2. Verify by fetching the PUBLIC url with no credentials, and compare the hash. Trusting the
  // CLI's "Upload complete." is how the local-simulator trap goes unnoticed.
  console.log('\nVerifying the public url...');
  const res = await fetch(publicUrl);
  if (!res.ok) fail(`Public url returned ${res.status}. Is the bucket's public access enabled?`);
  const served = Buffer.from(await res.arrayBuffer());
  const servedHash = sha256(served);
  console.log(`  http          ${res.status}`);
  console.log(`  content-type  ${res.headers.get('content-type')}`);
  console.log(`  bytes         ${served.length}`);
  console.log(`  sha256        ${servedHash}`);
  if (servedHash !== localHash) {
    fail('MISMATCH: what the public url serves is not the file that was uploaded.');
  }
  console.log('  -> byte-identical to the local file');

  // 3. Repoint the constants. Read/write with an explicit encoding and no newline translation:
  // this repo's working tree is CRLF and the file contains em-dashes, so a naive rewrite mangles it.
  const current = fs.readFileSync(DOWNLOAD_SOURCE, 'utf8');
  fs.writeFileSync(DOWNLOAD_SOURCE, repointDownloadSource(current, publicUrl, versionCode));
  console.log(`\nRepointed ANDROID_APP_DOWNLOAD_URL -> ${publicUrl}`);
  console.log(`Repointed ANDROID_APP_VERSION_CODE -> ${versionCode}`);

  // 4. Regenerate the QR, which parses the constant back out of that same file.
  execFileSync(process.execPath, [path.join(__dirname, 'build-apk-qr.js')], {
    stdio: 'inherit',
    cwd: ROOT,
  });

  console.log('\nDone. Still to do, in this order, and none of it is automatic:');
  console.log('  1. commit the changed appDownload.ts + public/apk-qr.svg');
  console.log('  2. DEPLOY the web app -- a merge is not a deploy, and philview.org keeps the old link and QR until you do');
  console.log('  3. deploy firestore:rules, if the appConfig block is not live yet');
  console.log(`  4. node scripts/seed-app-config.js --min <versionCode, at most ${versionCode}> --apply`);
  console.log('  5. node scripts/notify-app-update.js --apply   (only after 2 and 4: it notifies each customer once)');
}

module.exports = { readPinnedVersionName, readPinnedVersionCode, resolveVersionCode, repointDownloadSource };

if (require.main === module) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
