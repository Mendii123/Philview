/**
 * B87, the last door: remove the download tokens from the full-fidelity property models.
 *
 * `storage.rules` already refuses `properties/{id}/ar/**` to anyone not signed in. What still
 * leaked the models is the Firebase **download token**: a `?token=` URL bypasses Storage rules
 * entirely, and every property's model URLs -- with their tokens -- sat in the publicly readable
 * `properties/{id}` document. Anyone could read the doc and download the real models.
 *
 * This script does two things, in this order:
 *
 * 1. **Rewrites the model URLs in `properties/{id}`** (`modelUrl`, `glbUrl`, `arModelUrl`,
 *    `arModels.<key>.url`) to the same URL WITHOUT `token=`, for objects under
 *    `properties/{id}/ar/` only. Previews (`preview/`), images and gallery are untouched -- they are
 *    public by design. The tokenless URL still names the object, which is all both platforms use:
 *    web resolves it to `/api/glb-proxy?path=` with the viewer's ID token (`modelPreview.ts`,
 *    `buildInteriorLayoutPreviewGlb.ts`); Android v1.9.6+ resolves it to the Storage SDK
 *    (`ModelSource.storageObjectPath`) and revalidates by object metadata, not by the token URL.
 * 2. **Deletes the `firebaseStorageDownloadTokens` metadata** on every `properties/{id}/ar/**`
 *    object, so every token URL ever published -- in old docs, caches, logs, anyone's clipboard --
 *    stops working (403).
 *
 * **Preconditions, all confirmed 2026-09-29:** every phone runs >= v1.9.6 (Bench); web deployed
 * with the Director preview on `?path=` and accountant uploads writing tokenless URLs.
 *
 * Dry run is the DEFAULT; `--apply` writes. Both read live data (GOOGLE_APPLICATION_CREDENTIALS).
 * Idempotent. Deliberately no `updatedAt` stamp (Recent Activity feed, as `fix-property-types.js`).
 *
 * Verify afterwards: an old tokenized `ar/whole.glb` URL must return 403, and the property page's
 * 3D tab (signed in) and the Director's interior preview must still load.
 *
 * Usage:
 *   node scripts/remove-ar-model-tokens.js            # dry run
 *   node scripts/remove-ar-model-tokens.js --apply    # writes
 */

const admin = require("firebase-admin");

const APPLY = process.argv.includes("--apply");
const URL_FIELDS = ["modelUrl", "glbUrl", "arModelUrl"];
const PROTECTED = /^properties\/[^/]+\/ar\/[^/]+$/;

/** The object path inside a Firebase Storage download URL, or null. Mirrors modelPreview.ts. */
function objectPath(raw) {
  if (typeof raw !== "string" || !raw) return null;
  let u;
  try {
    u = new URL(raw);
  } catch {
    return null;
  }
  if (u.protocol !== "https:") return null;
  const host = u.hostname.toLowerCase();
  if (host !== "firebasestorage.googleapis.com" && host !== "storage.googleapis.com") return null;
  const at = u.pathname.indexOf("/o/");
  if (at < 0) return null;
  try {
    const p = decodeURIComponent(u.pathname.slice(at + 3));
    return p && !p.includes("..") && !p.startsWith("/") ? p : null;
  } catch {
    return null;
  }
}

function stripToken(raw) {
  const u = new URL(raw);
  u.searchParams.delete("token");
  return u.toString();
}

/** The tokenless replacement for a protected model URL that carries a token, else null. */
function fixedUrl(raw) {
  const p = objectPath(raw);
  if (!p || !PROTECTED.test(p)) return null;
  if (!new URL(raw).searchParams.has("token")) return null;
  return stripToken(raw);
}

async function main() {
  if (!process.env.GOOGLE_APPLICATION_CREDENTIALS) {
    console.error("GOOGLE_APPLICATION_CREDENTIALS is not set (both modes read live data).");
    process.exit(1);
  }
  const bucketName = process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET || "philview-f38b8.firebasestorage.app";
  admin.initializeApp({ credential: admin.credential.applicationDefault(), storageBucket: bucketName });
  const db = admin.firestore();
  const bucket = admin.storage().bucket();

  // 1. Documents
  const snap = await db.collection("properties").get();
  const docUpdates = [];
  for (const doc of snap.docs) {
    const d = doc.data();
    const patch = {};
    for (const f of URL_FIELDS) {
      const next = fixedUrl(d[f]);
      if (next) patch[f] = next;
    }
    if (d.arModels && typeof d.arModels === "object") {
      for (const [key, entry] of Object.entries(d.arModels)) {
        const next = entry && fixedUrl(entry.url);
        if (next) patch[`arModels.${key}.url`] = next;
      }
    }
    if (Object.keys(patch).length) docUpdates.push({ ref: doc.ref, name: d.name, fields: Object.keys(patch), patch });
  }

  // 2. Storage objects
  const [files] = await bucket.getFiles({ prefix: "properties/" });
  const tokened = [];
  for (const file of files) {
    if (!PROTECTED.test(file.name)) continue;
    const [meta] = await file.getMetadata();
    if (meta.metadata && meta.metadata.firebaseStorageDownloadTokens) tokened.push(file);
  }

  console.log(`Documents with tokenized model URLs: ${docUpdates.length}`);
  for (const u of docUpdates) console.log(`  ${u.name} (${u.ref.id}): ${u.fields.join(", ")}`);
  console.log(`ar/ objects carrying a download token: ${tokened.length}`);
  for (const f of tokened) console.log(`  ${f.name}`);

  if (!APPLY) {
    console.log("\nDRY RUN: nothing written. Re-run with --apply.");
    return;
  }

  // Documents first: once the tokens are gone, a doc still holding a token URL is a dead link.
  const batch = db.batch();
  for (const u of docUpdates) batch.update(u.ref, u.patch);
  if (docUpdates.length) await batch.commit();
  for (const f of tokened) await f.setMetadata({ metadata: { firebaseStorageDownloadTokens: null } });
  console.log(`\nAPPLIED: ${docUpdates.length} document(s) rewritten, ${tokened.length} token(s) removed.`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
