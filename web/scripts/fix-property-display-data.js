/**
 * One-off data fix for two display defects in `properties/`, found 2026-09-29 reading production.
 *
 * ## 1. `mapAddress` still names the pre-D5 location
 *
 * D5 (`relocate-properties-to-estate.js`, 2026-09-15) moved every property onto a real Malolos
 * Heights parcel and rewrote `location` and `coordinates` -- but not `mapAddress`, which still said
 * `Pasay City`, `Makati City`, an Intramuros high school, a Pasig street and a Pampanga subdivision
 * on five of the seven. The public detail page shows `location` first, so visitors never saw it;
 * the accountant's edit form DOES show `mapAddress`, and saving that form writes it back.
 *
 * Rule: a `mapAddress` that does not mention Malolos is replaced by the document's own `location`.
 * The two that do (reverse-geocoded from the estate coordinates) are left alone.
 *
 * ## 2. Placeholder gallery images
 *
 * Tierra Vista's `images` array holds two uploads that are **1 x 1 pixel PNGs** -- test uploads,
 * shown full-width as the gallery's 2nd and 3rd slides (a flat colour). The script fetches every
 * `images` entry and reads its PNG header; entries that are 1 x 1 are removed, anything else is
 * kept. Storage files are left in place (nothing references them afterwards; deleting is separate).
 *
 * ## Conventions, same as `fix-property-types.js`
 *
 * - **Dry run is the DEFAULT; `--apply` writes.** Both read live data, so both need
 *   GOOGLE_APPLICATION_CREDENTIALS.
 * - Writes only the fields it fixes -- deliberately NOT `updatedAt`, so seven properties are not
 *   shoved to the top of the owner/director Recent Activity feed for an edit nobody made by hand.
 * - Idempotent: a second run finds nothing to do.
 *
 * Cross-platform: Android reads neither `mapAddress` nor `images` (checked 2026-09-29), so this
 * changes what web staff and web visitors see only.
 *
 * Usage:
 *   node scripts/fix-property-display-data.js            # dry run
 *   node scripts/fix-property-display-data.js --apply    # writes
 */

const admin = require("firebase-admin");

const APPLY = process.argv.includes("--apply");

/** Width/height from a PNG's IHDR chunk, or null if the bytes are not a PNG. */
function pngSize(buf) {
  const sig = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  if (buf.length < 24 || !sig.every((b, i) => buf[i] === b)) return null;
  return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
}

async function isPlaceholderImage(url) {
  const res = await fetch(url);
  if (!res.ok) return false; // unreachable is not proof of a placeholder -- keep it
  const size = pngSize(Buffer.from(await res.arrayBuffer()));
  return size !== null && size.width === 1 && size.height === 1;
}

async function main() {
  if (!process.env.GOOGLE_APPLICATION_CREDENTIALS) {
    console.error("GOOGLE_APPLICATION_CREDENTIALS is not set (both modes read live data).");
    process.exit(1);
  }
  admin.initializeApp({ credential: admin.credential.applicationDefault() });
  const db = admin.firestore();
  const snap = await db.collection("properties").get();

  const updates = [];
  for (const doc of snap.docs) {
    const d = doc.data();
    const patch = {};
    const notes = [];

    if (typeof d.mapAddress === "string" && !/malolos/i.test(d.mapAddress) && d.location) {
      patch.mapAddress = d.location;
      notes.push(`mapAddress "${d.mapAddress}" -> "${d.location}"`);
    }

    if (Array.isArray(d.images) && d.images.length > 0) {
      const keep = [];
      for (const url of d.images) {
        if (await isPlaceholderImage(url)) notes.push(`images: drop 1x1 placeholder ${url.split("?")[0].split("%2F").pop()}`);
        else keep.push(url);
      }
      if (keep.length !== d.images.length) {
        patch.images = keep.length ? keep : admin.firestore.FieldValue.delete();
      }
    }

    if (Object.keys(patch).length) updates.push({ ref: doc.ref, name: d.name, patch, notes });
  }

  if (!updates.length) {
    console.log("Nothing to fix.");
    return;
  }
  for (const u of updates) {
    console.log(`${u.name} (${u.ref.id})`);
    for (const n of u.notes) console.log(`  - ${n}`);
  }
  if (!APPLY) {
    console.log(`\nDRY RUN: ${updates.length} document(s) would change. Re-run with --apply to write.`);
    return;
  }
  const batch = db.batch();
  for (const u of updates) batch.update(u.ref, u.patch);
  await batch.commit();
  console.log(`\nAPPLIED: ${updates.length} document(s) updated.`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
