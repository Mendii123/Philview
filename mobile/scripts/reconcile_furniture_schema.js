/* eslint-disable no-console */
/**
 * Align seeded `furnitures` documents with the shape the WEB app writes and reads.
 *
 * Why this exists: `seed_furniture_catalog.js` was written against the Kotlin model and the one
 * pre-existing document, without first reading web's writer. Two divergences came out of that,
 * and one of them is real:
 *
 *   1. TIMESTAMPS (real). Web writes `createdAt`/`updatedAt` as ISO **strings**
 *      (`new Date().toISOString()`), and its reader is explicit about it:
 *        createdAt: typeof data.createdAt === 'string' ? data.createdAt : undefined
 *      The seed wrote Firestore `serverTimestamp()` values, so web reads them as `undefined` and
 *      its sort key becomes `Date.parse('')` -> NaN -> 0. Android is unaffected (its
 *      `stringifyDateLike`/`parseTimestamp` accept Timestamp, Date, Long and String), so this is
 *      a web-only display/order defect -- but it is a genuine cross-platform divergence.
 *
 *   2. scaleProfile (cosmetic). Web writes `scaleProfile: getFurnitureScaleProfile(category)` on
 *      every create and edit. Nothing on EITHER platform currently reads furniture scaleProfile --
 *      `resolveFurnitureScaleProfile` in ArSizing.kt has zero call sites -- so this is schema
 *      consistency, not behaviour. It is safe precisely because it is unread: the catalog models
 *      already have real-world scale baked into the GLB, and a consumed scale profile would fight
 *      that. If anything ever starts reading this field, re-check that interaction first.
 *
 * Deliberately NOT changed: the Storage prefix. Seeded models live under `furniture-models/`,
 * web uploads to `furnitures/{docId}/model.glb`. Different prefixes cannot collide, and keeping
 * the bulk-seeded assets separate from web-uploaded ones is useful rather than harmful. A web
 * edit that replaces a model writes its own path and updates `modelUrl`, which is correct.
 *
 * Usage: node scripts/reconcile_furniture_schema.js [--dry-run]
 */
const admin = require("firebase-admin");
const fs = require("fs");
const path = require("path");

const DRY_RUN = process.argv.includes("--dry-run");

let cred = process.env.GOOGLE_APPLICATION_CREDENTIALS || "";
if (!cred || !fs.existsSync(cred)) {
  const local = fs
    .readdirSync(__dirname)
    .find((n) => n.includes("firebase-adminsdk") && n.endsWith(".json"));
  if (local) cred = path.join(__dirname, local);
}
if (!cred || !fs.existsSync(cred)) {
  console.error("Missing service account. Set GOOGLE_APPLICATION_CREDENTIALS.");
  process.exit(1);
}
const sa = JSON.parse(fs.readFileSync(cred, "utf8"));
admin.initializeApp({ credential: admin.credential.cert(sa) });
const db = admin.firestore();

const roundToTwo = (n) => Math.round(n * 100) / 100;
const clamp = (v, min, max) => Math.min(Math.max(v, min), max);

/** Mirrors web `src/lib/arModelSizing.ts` buildScaleProfile exactly. */
function buildScaleProfile(targetMeters, minFactor = 0.6, maxFactor = 1.55) {
  const safeTarget = roundToTwo(targetMeters);
  return {
    targetMeters: safeTarget,
    minMeters: roundToTwo(clamp(safeTarget * minFactor, 0.5, safeTarget)),
    maxMeters: roundToTwo(Math.max(safeTarget * maxFactor, safeTarget + 0.5)),
  };
}

/** Mirrors web `getFurnitureScaleProfile` -- same order, same regexes, same numbers. */
function getFurnitureScaleProfile(category) {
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

function toIso(value) {
  if (!value) return null;
  if (typeof value === "string") return value;                 // already web-shaped
  if (typeof value.toDate === "function") return value.toDate().toISOString(); // Timestamp
  if (value instanceof Date) return value.toISOString();
  return null;
}

(async () => {
  const snap = await db.collection("furnitures").get();
  console.log(`${snap.size} document(s) in furnitures`);
  console.log(DRY_RUN ? "MODE: dry-run\n" : "MODE: LIVE WRITE\n");

  let fixedTimestamps = 0, addedProfile = 0, untouched = 0;
  let batch = db.batch();
  let pending = 0;

  for (const doc of snap.docs) {
    const d = doc.data();
    const patch = {};

    for (const field of ["createdAt", "updatedAt"]) {
      if (d[field] !== undefined && typeof d[field] !== "string") {
        const iso = toIso(d[field]);
        if (iso) patch[field] = iso;
      }
    }
    if (Object.keys(patch).length) fixedTimestamps += 1;

    if (d.scaleProfile === undefined) {
      patch.scaleProfile = getFurnitureScaleProfile(d.category);
      addedProfile += 1;
    }

    if (!Object.keys(patch).length) {
      untouched += 1;
      continue;
    }
    if (!DRY_RUN) {
      // update(), not set() -- never clobber fields another platform owns.
      batch.update(doc.ref, patch);
      if (++pending >= 400) {
        await batch.commit();
        batch = db.batch();
        pending = 0;
      }
    }
  }
  if (!DRY_RUN && pending > 0) await batch.commit();

  console.log(`timestamps converted to ISO strings: ${fixedTimestamps}`);
  console.log(`scaleProfile added:                  ${addedProfile}`);
  console.log(`already correct:                     ${untouched}`);
  process.exit(0);
})().catch((e) => {
  console.error("fatal:", e.message);
  process.exit(1);
});
