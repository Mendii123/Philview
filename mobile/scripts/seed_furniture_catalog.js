/* eslint-disable no-console */
/**
 * Seed the Firestore `furnitures` catalog from a folder of prepared GLB models.
 *
 * Context (Gap Register D2b): the live catalog held exactly ONE document, and that document
 * had no `name` field at all -- the label "Desk" shown in the Unity editor was its *category*
 * standing in, which is also where the old "Desk dZJ0" doc-id leak came from. A furniture
 * customization feature whose entire catalog is one desk is the most demo-visible gap in the
 * project, so this script exists to fill it repeatably rather than by hand.
 *
 * The GLBs are expected to be ALREADY NORMALISED to real-world metres before they get here
 * (see scripts/furniture-catalog/ for the preparation step). That matters: nothing in the app
 * normalises furniture scale. `UnityFurnitureEditorController.Scene.cs` loads each model at its
 * native size and only nudges it vertically so the bottom rests on the floor, then takes the
 * collider from the rendered bounds. An unprepared asset-pack model therefore renders at
 * whatever scale it shipped with -- one office chair in the source drop measured 45m tall.
 *
 * Idempotent: document ids are derived from the source filename, so re-running updates the
 * same rows instead of creating duplicates. Safe to re-run after adding models.
 *
 * Usage:
 *   node scripts/seed_furniture_catalog.js --manifest <path> --models <dir> [--dry-run] [--limit N]
 *
 * Credentials: GOOGLE_APPLICATION_CREDENTIALS, or a firebase-adminsdk*.json beside this script.
 */
const admin = require("firebase-admin");
const fs = require("fs");
const path = require("path");

function arg(name, fallback = null) {
  const i = process.argv.indexOf(`--${name}`);
  return i !== -1 && process.argv[i + 1] ? process.argv[i + 1] : fallback;
}
const DRY_RUN = process.argv.includes("--dry-run");
const LIMIT = parseInt(arg("limit", "0"), 10) || 0;
const MANIFEST = arg("manifest");
const MODELS_DIR = arg("models");

if (!MANIFEST || !MODELS_DIR) {
  console.error("Usage: --manifest <manifest.json> --models <dir> [--dry-run] [--limit N]");
  process.exit(1);
}

let serviceAccountPath = process.env.GOOGLE_APPLICATION_CREDENTIALS || "";
if (!serviceAccountPath || !fs.existsSync(serviceAccountPath)) {
  const local = fs
    .readdirSync(__dirname)
    .find((n) => n.includes("firebase-adminsdk") && n.endsWith(".json"));
  if (local) serviceAccountPath = path.join(__dirname, local);
}
if (!serviceAccountPath || !fs.existsSync(serviceAccountPath)) {
  console.error("Missing service account. Set GOOGLE_APPLICATION_CREDENTIALS.");
  process.exit(1);
}

const serviceAccount = JSON.parse(fs.readFileSync(serviceAccountPath, "utf8"));
const projectId = process.env.FIREBASE_PROJECT_ID || serviceAccount.project_id;
const storageBucket =
  process.env.FIREBASE_STORAGE_BUCKET || `${projectId}.firebasestorage.app`;

// Log the identity, never the key material.
console.log(`project=${projectId} bucket=${storageBucket}`);
console.log(`credentials=${path.basename(serviceAccountPath)}`);
console.log(DRY_RUN ? "MODE: dry-run (no writes)\n" : "MODE: LIVE WRITE\n");

admin.initializeApp({
  credential: admin.credential.cert(serviceAccount),
  storageBucket,
});
const db = admin.firestore();
const bucket = admin.storage().bucket();

const FAR_FUTURE = "03-01-2500"; // matches seed_property_models.js

const roundToTwo = (n) => Math.round(n * 100) / 100;
const clampNum = (v, min, max) => Math.min(Math.max(v, min), max);

/** Mirrors web `src/lib/arModelSizing.ts` buildScaleProfile / getFurnitureScaleProfile exactly. */
function buildScaleProfile(targetMeters, minFactor = 0.6, maxFactor = 1.55) {
  const safeTarget = roundToTwo(targetMeters);
  return {
    targetMeters: safeTarget,
    minMeters: roundToTwo(clampNum(safeTarget * minFactor, 0.5, safeTarget)),
    maxMeters: roundToTwo(Math.max(safeTarget * maxFactor, safeTarget + 0.5)),
  };
}

function furnitureScaleProfile(category) {
  const n = String(category || "").trim().toLowerCase();
  if (/(bed|dining table|conference table)/i.test(n)) return buildScaleProfile(2.4, 0.7, 1.45);
  if (/(sofa|couch|sectional|loveseat)/i.test(n)) return buildScaleProfile(2.2, 0.7, 1.45);
  if (/(wardrobe|cabinet|bookshelf|closet|refrigerator|fridge)/i.test(n)) return buildScaleProfile(2.0, 0.65, 1.45);
  if (/(desk|table|island|counter)/i.test(n)) return buildScaleProfile(1.8, 0.65, 1.45);
  if (/(chair|stool|bench|toilet)/i.test(n)) return buildScaleProfile(1.1, 0.65, 1.5);
  if (/(lamp|plant|decor|decoration|nightstand|side table|shelf|art)/i.test(n)) return buildScaleProfile(0.75, 0.65, 1.6);
  if (/(appliance|tv|television|washer|dryer|oven|microwave)/i.test(n)) return buildScaleProfile(1.4, 0.65, 1.5);
  return buildScaleProfile(1.5, 0.65, 1.5);
}

async function urlFor(file) {
  try {
    const [signed] = await file.getSignedUrl({ action: "read", expires: FAR_FUTURE });
    return signed;
  } catch (err) {
    // v4 signing caps expiry at 7 days. Fall back to a stable public URL rather than
    // minting a link that would silently rot a week after the catalog was seeded.
    await file.makePublic();
    return `https://storage.googleapis.com/${bucket.name}/${encodeURI(file.name)}`;
  }
}

async function main() {
  let items = JSON.parse(fs.readFileSync(MANIFEST, "utf8"));
  if (LIMIT) items = items.slice(0, LIMIT);
  console.log(`manifest: ${items.length} item(s)\n`);

  const results = { uploaded: 0, written: 0, skipped: 0, failed: [] };
  let batch = db.batch();
  let pending = 0;

  for (const [i, item] of items.entries()) {
    const local = path.join(MODELS_DIR, item.localFile);
    if (!fs.existsSync(local)) {
      results.failed.push([item.docId, "local file missing"]);
      continue;
    }
    try {
      let url = "(dry-run)";
      if (!DRY_RUN) {
        await bucket.upload(local, {
          destination: item.storagePath,
          metadata: { contentType: "model/gltf-binary", cacheControl: "public, max-age=31536000" },
        });
        results.uploaded += 1;
        url = await urlFor(bucket.file(item.storagePath));
      }

      const nowIso = new Date().toISOString();
      const doc = {
        name: item.name,
        category: item.category,
        price: item.price,
        status: "Available",
        modelUrl: url,
        glbUrl: url,
        imageUrl: "",
        // Mirrors web's `getFurnitureScaleProfile(category)`. Written for schema parity only --
        // nothing on either platform currently reads furniture scaleProfile
        // (`resolveFurnitureScaleProfile` in ArSizing.kt has no call sites). That matters: the
        // catalog GLBs already carry real-world scale, so a *consumed* profile would fight it.
        scaleProfile: furnitureScaleProfile(item.category),
        storagePath: item.storagePath,
        // Informational: the app derives collision from the loaded mesh bounds, but recording
        // the real dimensions makes a bad model obvious without opening it in a viewer.
        widthMeters: item.widthMeters,
        heightMeters: item.heightMeters,
        depthMeters: item.depthMeters,
        sourceFile: item.sourceFile,
        scaleFactor: item.scaleFactor,
        // ISO STRING, not serverTimestamp(). Web writes `new Date().toISOString()` and its reader
        // is explicit -- `typeof data.updatedAt === 'string' ? ... : undefined` -- so a Firestore
        // Timestamp here reads as undefined on web and its sort key collapses to Date.parse('')
        // -> NaN. Android accepts either (stringifyDateLike/parseTimestamp), so this divergence is
        // invisible from the mobile side, which is exactly why it shipped once already.
        updatedAt: nowIso,
      };

      if (!DRY_RUN) {
        const ref = db.collection("furnitures").doc(item.docId);
        const snap = await ref.get();
        if (!snap.exists) doc.createdAt = nowIso;
        batch.set(ref, doc, { merge: true });
        pending += 1;
        results.written += 1;
        if (pending >= 400) {
          await batch.commit();
          batch = db.batch();
          pending = 0;
        }
      } else {
        results.skipped += 1;
      }

      if ((i + 1) % 25 === 0 || i === items.length - 1) {
        console.log(`  ${i + 1}/${items.length}  ${item.name}`);
      }
    } catch (err) {
      results.failed.push([item.docId, err.message]);
    }
  }

  if (!DRY_RUN && pending > 0) await batch.commit();

  console.log(
    `\nuploaded=${results.uploaded} written=${results.written} ` +
      `dryRunSkipped=${results.skipped} failed=${results.failed.length}`
  );
  results.failed.slice(0, 15).forEach(([id, e]) => console.log(`  FAIL ${id}: ${e}`));
  if (results.failed.length) process.exitCode = 1;
}

main().catch((err) => {
  console.error("fatal:", err.message);
  process.exit(1);
});
