#!/usr/bin/env node
/**
 * Generate the PUBLIC, reduced 3D model for every property that has a full one.
 *
 * Until 2026-09-21, `philview.org/properties/{id}` streamed the complete `ar/whole.glb` to any
 * anonymous visitor who clicked the 3D tab. This builds a decimated, texture-reduced,
 * metadata-stripped copy at `properties/{id}/preview/whole-preview.glb`, and writes its download
 * URL to `properties/{id}.previewModelUrl`, which is what the logged-out viewer then renders.
 *
 * **Read `src/lib/modelPreview.ts` before changing anything here.** It states plainly what this
 * does and does not protect against -- in particular that the full model remains fetchable by
 * direct URL until the Storage rule is restructured AND the download tokens are rotated. This
 * script is one step of three; on its own it reduces what leaks by default, and that is all.
 *
 * ## Why this is NOT an npm script
 *
 * It writes live customer-facing Firestore records and uploads to production Storage, so it follows
 * `fix-property-types.js`'s convention rather than `seed:*`'s: **dry-run is the DEFAULT and
 * `--apply` is REQUIRED**. `npm run` makes a destructive script look routine; it is the SIXTH of SEVEN such scripts
 * in this repo -- DEVELOPER_GUIDE.md said FOUR when this comment was
 * written and three were undocumented, so "fifth" was wrong on the day (audit #24).
 *
 * ## Prerequisites
 *
 *   GOOGLE_APPLICATION_CREDENTIALS=<path to a service-account json>   # SHELL env, not .env.local
 *
 * Usage:
 *   node scripts/build-model-previews.js                 # dry run: report, write nothing
 *   node scripts/build-model-previews.js --apply         # build, upload, and update Firestore
 *   node scripts/build-model-previews.js --apply --only <propertyId>
 *
 * `--only` exists because the first real run should be one property, checked in a browser, before
 * the whole catalogue is rewritten.
 */

'use strict';

const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');

const ROOT = path.join(__dirname, '..');
const CONSTANTS_SOURCE = path.join(ROOT, 'src', 'lib', 'modelPreview.ts');

/**
 * Parse the tuning constants out of the TypeScript rather than restating them.
 *
 * Plain Node cannot import the module, and a second hand-kept copy of these numbers is exactly the
 * drift `planOverlay.test.ts` and `storageRules.test.ts` exist to catch elsewhere. Missing a
 * constant is FATAL rather than defaulted -- a silent default here would produce previews at the
 * wrong fidelity and nobody would notice until a model was already public.
 */
function readConstants() {
  const src = fs.readFileSync(CONSTANTS_SOURCE, 'utf8');
  const num = (name) => {
    const m = src.match(new RegExp(`export const ${name}\\s*=\\s*([0-9.]+)`));
    if (!m) throw new Error(`Could not parse ${name} from ${CONSTANTS_SOURCE}`);
    return Number(m[1]);
  };
  const str = (name) => {
    const m = src.match(new RegExp(`export const ${name}\\s*=\\s*['"]([^'"]+)['"]`));
    if (!m) throw new Error(`Could not parse ${name} from ${CONSTANTS_SOURCE}`);
    return m[1];
  };
  return {
    PREVIEW_SIMPLIFY_RATIO: num('PREVIEW_SIMPLIFY_RATIO'),
    PREVIEW_SIMPLIFY_ERROR: num('PREVIEW_SIMPLIFY_ERROR'),
    PREVIEW_TEXTURE_MAX_PX: num('PREVIEW_TEXTURE_MAX_PX'),
    PREVIEW_STORAGE_PATH: str('PREVIEW_STORAGE_PATH'),
    PREVIEW_URL_FIELD: str('PREVIEW_URL_FIELD'),
  };
}

const args = process.argv.slice(2);
const APPLY = args.includes('--apply');
const ONLY = (() => {
  const i = args.indexOf('--only');
  return i >= 0 ? args[i + 1] : null;
})();

const fmtBytes = (n) => `${(n / 1024 / 1024).toFixed(2)} MB`;

/**
 * Which Storage bucket the previews are uploaded to.
 *
 * The shell env wins, because a deployment could legitimately point elsewhere. Otherwise derive it
 * from the service account's own `project_id`, which is the one value guaranteed to be present when
 * `GOOGLE_APPLICATION_CREDENTIALS` is set -- so the common case needs ONE export, not two.
 *
 * `.firebasestorage.app` is the current Firebase default and is what this project uses; projects
 * created before 2024 use `.appspot.com` instead. The derivation is therefore a GUESS, which is why
 * `main()` proves the bucket exists rather than trusting this.
 */
function resolveStorageBucket() {
  const explicit =
    process.env.FIREBASE_STORAGE_BUCKET || process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET;
  if (explicit && explicit.trim()) return explicit.trim();

  const credsPath = process.env.GOOGLE_APPLICATION_CREDENTIALS;
  let projectId;
  try {
    projectId = JSON.parse(fs.readFileSync(credsPath, 'utf8')).project_id;
  } catch (err) {
    console.error(`Could not read project_id from ${credsPath}: ${err.message}`);
    process.exit(1);
  }
  if (!projectId) {
    console.error(`${credsPath} has no project_id, so the bucket name cannot be derived.`);
    console.error('Set FIREBASE_STORAGE_BUCKET in the SHELL instead.');
    process.exit(1);
  }
  return `${projectId}.firebasestorage.app`;
}

async function main() {
  const C = readConstants();

  console.log(APPLY ? '*** APPLY: this WILL write production data ***' : 'DRY RUN (no writes) -- pass --apply to write');
  console.log(
    `simplify=${C.PREVIEW_SIMPLIFY_RATIO} error=${C.PREVIEW_SIMPLIFY_ERROR} ` +
      `textures<=${C.PREVIEW_TEXTURE_MAX_PX}px -> ${C.PREVIEW_STORAGE_PATH}\n`
  );

  if (!process.env.GOOGLE_APPLICATION_CREDENTIALS) {
    console.error('GOOGLE_APPLICATION_CREDENTIALS is not set in the SHELL environment.');
    console.error('This script does not read .env.local -- export it first.');
    process.exit(1);
  }

  const admin = require('firebase-admin');

  // `admin.initializeApp()` with no argument takes CREDENTIALS from ADC but never a BUCKET, so
  // `admin.storage().bucket()` throws `storage/invalid-argument` -- which reads as a credentials
  // problem and is not one. Resolve it explicitly, and PRINT what was resolved: this script uploads
  // a customer-facing file, so the operator sees the target before `--apply` writes anything.
  const storageBucket = resolveStorageBucket();
  if (!admin.apps.length) admin.initializeApp({ storageBucket });
  const db = admin.firestore();
  const bucket = admin.storage().bucket();

  // A wrong-but-plausible bucket name is the failure this guards: it would upload nothing, report
  // nothing, and leave `previewModelUrl` pointing at a 404. Prove the bucket exists before we care
  // about models. Fatal, never a default -- same convention as `readConstants()` above.
  const [bucketExists] = await bucket.exists();
  if (!bucketExists) {
    console.error(`Storage bucket ${storageBucket} does not exist or is not readable.`);
    console.error('Set FIREBASE_STORAGE_BUCKET in the SHELL to override the derived name.');
    process.exit(1);
  }
  console.log(`bucket: ${storageBucket}\n`);

  // `@gltf-transform/*` are ESM-only, so they load through a dynamic import even from CommonJS.
  // They are already dependencies -- `buildInteriorLayoutPreviewGlb.ts` uses the same pair.
  const [{ NodeIO }, functions, meshopt] = await Promise.all([
    import('@gltf-transform/core'),
    import('@gltf-transform/functions'),
    import('meshoptimizer').catch(() => null),
  ]);

  if (!meshopt) {
    console.error('`meshoptimizer` is required by simplify() and is not installed.');
    console.error('  npm install --save-dev meshoptimizer');
    process.exit(1);
  }

  const io = new NodeIO();
  const snapshot = await db.collection('properties').get();

  let considered = 0;
  let built = 0;
  const skipped = [];

  for (const doc of snapshot.docs) {
    if (ONLY && doc.id !== ONLY) continue;
    const data = doc.data();
    const fullUrl = (data.modelUrl || data.glbUrl || data.arModelUrl || '').trim();

    if (!fullUrl) {
      skipped.push(`${doc.id}: no model`);
      continue;
    }
    considered += 1;

    // Resolve the Storage object from the download URL, rather than guessing the path -- the
    // catalogue has been through one relabelling already and a guessed path would silently
    // generate a preview of the wrong house.
    const objectPath = decodeURIComponent((fullUrl.match(/\/o\/([^?]+)/) || [])[1] || '');
    if (!objectPath) {
      skipped.push(`${doc.id}: could not resolve a Storage path from its model url`);
      continue;
    }

    const [buf] = await bucket.file(objectPath).download();
    const document = await io.readBinary(new Uint8Array(buf));

    await document.transform(
      functions.dedup(),
      functions.prune(),
      // Geometry: the visible reduction.
      functions.simplify({
        simplifier: meshopt.MeshoptSimplifier,
        ratio: C.PREVIEW_SIMPLIFY_RATIO,
        error: C.PREVIEW_SIMPLIFY_ERROR,
      }),
      // Textures: the reduction that actually matters -- authored 2K maps cannot be recovered
      // from a 512px copy, where geometry can always be re-modelled.
      functions.textureCompress({
        resize: [C.PREVIEW_TEXTURE_MAX_PX, C.PREVIEW_TEXTURE_MAX_PX],
      })
    );

    // Strip authorship/tooling metadata so the public copy carries no provenance to trade on.
    document.getRoot().getAsset().generator = 'Philview preview';
    document.getRoot().getAsset().copyright = 'Philstar Marketing & Development Inc.';
    for (const extras of [document.getRoot().getExtras()]) {
      for (const key of Object.keys(extras || {})) delete extras[key];
    }

    const out = Buffer.from(await io.writeBinary(document));
    const reduction = (100 * (1 - out.length / buf.length)).toFixed(1);
    console.log(
      `${doc.id}: ${fmtBytes(buf.length)} -> ${fmtBytes(out.length)}  (-${reduction}%)  [${objectPath}]`
    );

    // Count it here, not after the upload: a preview that has been built IS a preview this
    // run would write. Incrementing only on the --apply path made every dry run report
    // "0 preview(s) planned" directly under the seven lines describing them -- the summary
    // contradicting the body, which is the half a skimming reader believes.
    built += 1;

    if (!APPLY) continue;

    const destination = `properties/${doc.id}/${C.PREVIEW_STORAGE_PATH}`;
    const token = require('node:crypto').randomUUID();
    const file = bucket.file(destination);
    await file.save(out, {
      resumable: false,
      metadata: {
        contentType: 'model/gltf-binary',
        cacheControl: 'public, max-age=3600',
        metadata: { firebaseStorageDownloadTokens: token },
      },
    });

    const previewUrl =
      `https://firebasestorage.googleapis.com/v0/b/${bucket.name}/o/` +
      `${encodeURIComponent(destination)}?alt=media&token=${token}`;

    await doc.ref.update({ [C.PREVIEW_URL_FIELD]: previewUrl });
    console.log(`   -> uploaded and linked`);
  }

  console.log(`\n${considered} with a model, ${built} preview(s) ${APPLY ? 'written' : 'planned'}.`);
  for (const line of skipped) console.log(`   skipped ${line}`);
  if (!APPLY && considered > 0) {
    console.log('\nRe-run with --apply to write. Start with --only <propertyId> and check it in a browser.');
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
