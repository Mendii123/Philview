/* eslint-disable no-console */
/**
 * Seeds `lots/` — the Malolos Heights Estate parcels behind the Site Plan view — from
 * `scripts/data/lots.json`, which `scripts/extract-lot-shapes.js` generates from PMDI's
 * subdivision plan.
 *
 * Idempotent: the document id is derived from block + lot number, so re-running updates in place
 * rather than duplicating — the same doc-id-is-the-identity shape as `wishlist.ts` and
 * `propertyNotes.ts`.
 *
 * **Confirming a block RENAMES the document, and that is handled here rather than left as a trap.**
 * The id is derived from the block, so a lot seeded while its block was unknown lives at
 * `lot-{number}-{area}` and moves to `blk{block}-lot{number}` the moment PMDI confirms it. A naive
 * re-run would create the new document and leave the old one behind — 11 duplicate parcels drawn on
 * the map, each pair disagreeing about its own block, and the status-preservation below silently
 * defeated because it keys on the id. So before creating, this looks for the legacy id, carries its
 * `status` across, and deletes it. Found the hard way on 2026-09-13 when the first 11 blocks
 * arrived; every one of them was still `available`, so nothing would have been visibly lost that
 * day — which is exactly why it would have shipped.
 *
 * **`status` is written once, on create, and never overwritten on re-run.** The JSON says every
 * extracted parcel is `available` because that is what the *drawing* showed on the day it was
 * issued. Once staff start flipping status in the app, the JSON is stale — so a re-run after a
 * plan reissue must refresh geometry without silently un-selling a sold lot. Geometry, area and
 * block are refreshed; status is not. **Nor is `propertyId`** (B95): the lot's link to its listing
 * is written elsewhere and the JSON does not carry it, so a re-run leaves it alone.
 *
 * Usage:
 *   npm run seed:lots -- --dry-run    prints the payload, writes nothing
 *   npm run seed:lots                 needs GOOGLE_APPLICATION_CREDENTIALS
 */

const fs = require("fs");
const path = require("path");

const COLLECTION = "lots";
const DATA = path.join(__dirname, "data", "lots.json");

function docIdFor(lot) {
  // A lot whose block is not yet confirmed still needs a stable id, so
  // unconfirmed lots are keyed by lot number plus area — unique across this data set, and
  // checked below rather than assumed.
  return lot.block == null
    ? legacyDocIdFor(lot)
    : `blk${lot.block}-lot${lot.number}`;
}

/**
 * Where a lot lived while its block was still unconfirmed. Unique across this data set (lot number
 * alone is not — there are three Lot 4s, two Lot 5s and two Lot 19s), which is why area is in it.
 */
function legacyDocIdFor(lot) {
  return `lot-${lot.number}-${lot.areaSqm}`;
}

async function main() {
  const dryRun = process.argv.includes("--dry-run");
  const payload = JSON.parse(fs.readFileSync(DATA, "utf8"));
  const lots = payload.lots || [];

  if (!lots.length) {
    console.error(`No lots in ${path.relative(process.cwd(), DATA)}. Run extract-lot-shapes first.`);
    process.exit(1);
  }

  const ids = lots.map(docIdFor);
  const dupes = ids.filter((id, i) => ids.indexOf(id) !== i);
  if (dupes.length) {
    console.error("Duplicate document ids, refusing to seed: " + [...new Set(dupes)].join(", "));
    process.exit(1);
  }

  const docs = lots.map((lot) => ({
    id: docIdFor(lot),
    legacyId: legacyDocIdFor(lot),
    data: {
      block: lot.block ?? null,
      number: String(lot.number),
      areaSqm: lot.areaSqm ?? null,
      pricePerSqm: lot.pricePerSqm ?? null,
      // B95: only when the JSON names one. The update branch merges this whole payload, and the
      // extractor never writes a `propertyId`, so a `?? null` here blanked every lot's link to its
      // listing on a re-run (the link is written by relocate-properties-to-estate.js).
      ...(lot.propertyId !== undefined ? { propertyId: lot.propertyId } : {}),
      // FLAT [x1,y1,x2,y2,...], not [[x,y],...]. **Firestore arrays cannot contain arrays**
      // ("Property shape contains an invalid nested entity"), so the pair-of-pairs form the
      // extractor emits cannot be stored as-is. Flat beats an array of {x,y} maps here: half
      // the document size, and no field names to keep in step with the Android decoder.
      shape: { points: lot.points.flat() },
      source: payload.source,
    },
    status: lot.status || "available",
  }));

  if (dryRun) {
    for (const d of docs) {
      console.log(
        `[dry-run] ${COLLECTION}/${d.id}: block=${d.data.block ?? "?"} lot=${d.data.number} ` +
          `${d.data.areaSqm}m2 ${d.status} ${d.data.shape.points.length / 2}pts`
      );
    }
    const sqm = lots.reduce((sum, l) => sum + (l.areaSqm || 0), 0);
    console.log(
      `[dry-run] ${docs.length} documents would be written (${sqm} m2 total). Nothing was written.`
    );
    console.log(
      `[dry-run] blocks confirmed: ${lots.filter((l) => l.block != null).length}/${lots.length}`
    );
    const renames = docs.filter((d) => d.legacyId !== d.id);
    if (renames.length) {
      console.log(
        `[dry-run] ${renames.length} lot(s) have a block, so their id is block-derived. This ` +
          `dry-run cannot read Firestore, so it cannot tell which of these still exist under the ` +
          `pre-block id -- each is checked at seed time, and only the ones that DO exist are ` +
          `migrated (status preserved) and deleted:`
      );
      renames.forEach((d) => console.log(`[dry-run]   ${d.legacyId} -> ${d.id}`));
    }
    return;
  }

  const serviceAccountPath = process.env.GOOGLE_APPLICATION_CREDENTIALS;
  if (!serviceAccountPath) {
    console.error("Set GOOGLE_APPLICATION_CREDENTIALS to your Firebase service account JSON path.");
    process.exit(1);
  }

  const { initializeApp, cert, getApps } = require("firebase-admin/app");
  const { getFirestore, FieldValue } = require("firebase-admin/firestore");
  if (!getApps().length) {
    initializeApp({ credential: cert(JSON.parse(fs.readFileSync(serviceAccountPath, "utf8"))) });
  }
  const db = getFirestore();

  let created = 0;
  let updated = 0;
  let migrated = 0;
  for (const d of docs) {
    const ref = db.collection(COLLECTION).doc(d.id);
    const snap = await ref.get();
    const base = { ...d.data, updatedAt: FieldValue.serverTimestamp(), updatedBy: "seed" };
    if (snap.exists) {
      // Geometry refreshes; status does not. See the header.
      await ref.set(base, { merge: true });
      updated++;
      continue;
    }

    // Not there under its block-derived id -- it may be the same parcel under the id it used
    // while its block was unknown. Carry the live status across and remove the old document, or
    // the map draws this parcel twice and the older copy keeps claiming `block: null`.
    let status = d.status;
    if (d.legacyId && d.legacyId !== d.id) {
      const legacyRef = db.collection(COLLECTION).doc(d.legacyId);
      const legacySnap = await legacyRef.get();
      if (legacySnap.exists) {
        // The live status wins over the JSON's, for the same reason the update branch above
        // refuses to overwrite it: the drawing is stale the moment staff touch a lot.
        status = legacySnap.data().status || d.status;
        await ref.set({ ...base, status });
        await legacyRef.delete();
        migrated++;
        console.log(`  migrated ${d.legacyId} -> ${d.id} (status "${status}" preserved)`);
        continue;
      }
    }

    await ref.set({ ...base, status });
    created++;
  }

  console.log(
    `Seeded ${COLLECTION}: ${created} created, ${updated} updated, ${migrated} migrated ` +
      `(status preserved).`
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
