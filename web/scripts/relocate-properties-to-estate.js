/**
 * One-off data fix for **D5 (location half)**: moves every `properties/` record that does not sit
 * in Malolos Heights Estate onto a real, available parcel of it — and writes the `lots/{id}`
 * back-link that has never been written in production.
 *
 * ## The problem this fixes
 *
 * Six of the seven live properties are nowhere near the estate the whole product is about. Measured
 * 2026-09-14: `Zulueta House` (Sta Maria), `Villa Hasen` (Pasay City), `Le Top House` (Manila),
 * `Oakwood Quartz Mansion` (Pasig), `Tierra Vista` (Makati City), `Summerfield Home` (San Fernando,
 * Pampanga). Exactly one — `Malolos Home II` — is in Bulacan at all.
 *
 * **The redesign made this impossible to miss rather than causing it.** The property schedule puts
 * every figure in an aligned column on a live public page, where a card grid hid it.
 *
 * Bench's call, 2026-09-15: *"remove them or set them to one of the lots in Malolos Heights."*
 * **This script does the second**, because deleting them leaves the public site with one listing.
 *
 * ## Deviations from the other scripts in here, all deliberate
 *
 * 1. **Dry-run is the DEFAULT and `--apply` is REQUIRED.** Copied from `fix-property-types.js` and
 *    for the same reason: this touches live customer-facing records rather than seeding a
 *    collection from a file in the repo, so the safe direction is reversed.
 * 2. **The dry run does a REAL READ.** `fix-property-types.js` skips reading without `--apply`;
 *    here the whole point is to show you the exact property → parcel pairing before it is written,
 *    so the plan is printed from live data. A read needs credentials; it still writes nothing.
 * 3. **Nothing is invented.** Parcels are taken from `lots/` where `status == "available"` and
 *    `propertyId == null`. If there are fewer such parcels than properties needing one, the script
 *    reports it and **refuses to run**, rather than doubling two houses onto one lot.
 *
 * ## What it writes
 *
 * Per property: `location`, `coordinates`, `googleMapsUrl`, `lotArea`, `lotId`. Per parcel:
 * `propertyId`. Deliberately NOT `price` — `applyLotSelection()` in the accountant form derives a
 * price from the parcel, but a price is a commercial fact and overwriting one is PMDI's call, not a
 * cleanup's. Deliberately NOT `updatedAt`, for `fix-property-types.js`'s reason: the owner and
 * director "Recent Activity" feeds sort on document timestamps, so stamping six properties would
 * shove them to the top of both dashboards for an edit nobody performed by hand.
 *
 * **`lotId` + `lots/{id}.propertyId` is the pair that has never existed in production.** Both
 * platforms have carried the fields since the lot map shipped and nothing ever wrote them: all
 * seven properties read `lotId: null`, because the only writer is `/api/approve-pending`'s
 * `property_listing` branch and nobody has driven accountant → create-from-parcel → owner-approve
 * end to end. This writes both halves together so a parcel can never point at a property that does
 * not point back.
 *
 * Idempotent — a property already carrying a `lotId` is skipped, so a second run writes nothing.
 *
 * ## What this does NOT fix, and must not be mistaken for fixing
 *
 * **The specs are still placeholder.** Every row reads `3 bed / 2 bath / 75 m²` and one price is
 * `69,696,969`. That is the rest of D5 and it needs real numbers from PMDI — a business fact
 * nobody can invent. Moving a house onto a real parcel makes the *map* honest; it does not make
 * the *listing* true.
 *
 * ## Cross-platform
 *
 * Nothing to change on Android. It reads `location`, `coordinates` and `lots/` already, and
 * `Lot.propertyId` exists in its model. It picks this up with no release.
 *
 * Usage:
 *   node scripts/relocate-properties-to-estate.js            # reads and prints the plan, writes nothing
 *   node scripts/relocate-properties-to-estate.js --apply    # writes it
 *
 * Both need GOOGLE_APPLICATION_CREDENTIALS (shell env or .env.local).
 */

const fs = require("fs");
const path = require("path");

const PROPERTIES = "properties";
const LOTS = "lots";

/**
 * The estate's own location string, and the plan georeference, both PARSED out of the TypeScript
 * rather than copied. A second hand-kept copy of a constant is the class of bug `propertyTypes.ts`
 * and `planOverlay.test.ts` both exist to prevent; this script is not going to introduce a third.
 */
const TYPES_SRC = path.join(__dirname, "..", "src", "lib", "propertyTypes.ts");
const GEOREF_SRC = path.join(__dirname, "..", "src", "lib", "lotPlanGeoref.ts");

/** Same resolution order and BOM strip as `fix-property-types.js`; the value is never printed. */
function resolveServiceAccountPath() {
  if (process.env.GOOGLE_APPLICATION_CREDENTIALS) {
    return { path: process.env.GOOGLE_APPLICATION_CREDENTIALS, source: "shell env" };
  }
  const envFile = path.join(__dirname, "..", ".env.local");
  if (!fs.existsSync(envFile)) return { path: "", source: "none" };
  // A UTF-8 BOM at the start of .env.local has cost this project a whole session before
  // (2026-07-24): it makes a naive `^KEY=` match fail on line 1 while the line looks normal.
  const text = fs.readFileSync(envFile, "utf8").replace(/^﻿/, "");
  for (const line of text.split(/\r?\n/)) {
    const m = line.match(/^\s*GOOGLE_APPLICATION_CREDENTIALS\s*=\s*(.*)$/);
    if (!m) continue;
    const value = m[1].trim().replace(/^["']|["']$/g, "");
    if (value) return { path: value, source: ".env.local" };
  }
  return { path: "", source: "none" };
}

function readOrDie(file, pattern, what) {
  const src = fs.readFileSync(file, "utf8");
  const m = src.match(pattern);
  if (!m) {
    console.error(
      `Could not parse ${what} out of ${path.relative(process.cwd(), file)}. ` +
        `Refusing to run rather than assume a value.`
    );
    process.exit(1);
  }
  return m;
}

function readEstateLocation() {
  return readOrDie(
    TYPES_SRC,
    /export const MALOLOS_HEIGHTS_LOCATION = '([^']+)'/,
    "MALOLOS_HEIGHTS_LOCATION"
  )[1];
}

/**
 * Rebuild `LOT_PLAN_BOUNDS` the way `deriveSheetBounds()` does, from the same source constants.
 *
 * The TypeScript computes the bounds rather than typing them, precisely so they cannot drift from
 * their own derivation — so this repeats the derivation instead of scraping a literal that does
 * not exist. If any constant is renamed the parse fails loudly and the script stops.
 */
function readPlanBounds() {
  const num = (name) =>
    Number(readOrDie(GEOREF_SRC, new RegExp(`${name}\\s*=\\s*(-?[0-9.]+)`), name)[1]);
  const pair = (name, a, b) => {
    const m = readOrDie(
      GEOREF_SRC,
      new RegExp(`${name}\\s*=\\s*\\{[^}]*${a}:\\s*(-?[0-9.]+)[^}]*${b}:\\s*(-?[0-9.]+)`),
      name
    );
    return [Number(m[1]), Number(m[2])];
  };

  const anchorBlock = readOrDie(
    GEOREF_SRC,
    /export const LOT_PLAN_ANCHOR = \{\s*lat:\s*(-?[0-9.]+),\s*lng:\s*(-?[0-9.]+)/,
    "LOT_PLAN_ANCHOR"
  );
  const anchor = { lat: Number(anchorBlock[1]), lng: Number(anchorBlock[2]) };
  const [ax, ay] = pair("LOT_PLAN_ANCHOR_POINT", "x", "y");
  const [east, north] = pair("LOT_PLAN_ALIGNMENT_OFFSET_M", "east", "north");
  const [width, height] = pair("LOT_PLAN_SIZE_PX", "width", "height");
  const scale = num("LOT_PLAN_SCALE_PX_PER_M");
  const mPerLat = num("METRES_PER_DEGREE_LAT");

  const mPerLng = mPerLat * Math.cos((anchor.lat * Math.PI) / 180);
  const lat = anchor.lat + north / mPerLat;
  const lng = anchor.lng + east / mPerLng;
  const widthM = width / scale;
  const heightM = height / scale;

  return {
    west: lng - ax * (widthM / mPerLng),
    east: lng + (1 - ax) * (widthM / mPerLng),
    north: lat + ay * (heightM / mPerLat),
    south: lat - (1 - ay) * (heightM / mPerLat),
  };
}

/**
 * Mirrors `toShape()` in `lots.ts`, and the wrapper is the part that is easy to get wrong.
 *
 * The coordinates are stored FLAT (`[x1,y1,x2,y2,…]`) because a Firestore array cannot contain
 * another array — but the flat array is **not the field**. It sits under `shape.points`, i.e. the
 * document holds `shape: { points: [...] }`. A first pass here read `data.shape` as the array
 * itself, so every parcel failed the shape check and the dry run reported **"0 available,
 * unclaimed parcels"** against 16 that were all available and unclaimed. **It refused to run rather
 * than pairing anything wrongly, which is the only reason that was a five-minute correction.**
 *
 * Same tolerances as the TypeScript: an odd-length array is truncated rather than throwing, and a
 * non-numeric or non-finite pair is skipped.
 */
function shapePoints(raw) {
  if (!raw || typeof raw !== "object") return [];
  const flat = raw.points;
  if (!Array.isArray(flat)) return [];
  const points = [];
  for (let i = 0; i + 1 < flat.length; i += 2) {
    const x = flat[i];
    const y = flat[i + 1];
    if (typeof x !== "number" || typeof y !== "number") continue;
    if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
    points.push([x, y]);
  }
  return points;
}

/** Mirrors `centroid()` in `lotGeometry.ts`. */
function centroidOf(points) {
  if (!points.length) return null;
  let sx = 0;
  let sy = 0;
  for (const [x, y] of points) {
    sx += x;
    sy += y;
  }
  return { x: sx / points.length, y: sy / points.length };
}

/** Mirrors `toLatLng()` in `lotGeometry.ts`: y runs top-down, latitude runs bottom-up. */
function toLatLng(point, bounds) {
  return {
    lat: bounds.north - point.y * (bounds.north - bounds.south),
    lng: bounds.west + point.x * (bounds.east - bounds.west),
  };
}

/** Mirrors `lotLabel()`: an unknown block yields the lot alone, never "Block null". */
function lotLabel(lot) {
  return lot.block == null ? `Lot ${lot.number}` : `Block ${lot.block}, Lot ${lot.number}`;
}

/**
 * Does this property already sit in the estate?
 *
 * Deliberately a STRING test on `location` and not a distance test on `coordinates`. The
 * placeholder records carry coordinates for Makati and Manila, so a radius check would agree with
 * the string anyway — but a property whose text says "Malolos Heights" and whose pin says Pasig is
 * a record somebody edited halfway, and the string is what a buyer reads. Whichever is wrong, this
 * script rewrites both.
 */
function isInEstate(location) {
  return /malolos\s+heights/i.test(String(location || ""));
}

async function main() {
  const apply = process.argv.includes("--apply");
  const estateLocation = readEstateLocation();
  const bounds = readPlanBounds();

  console.log(`Estate location string (from propertyTypes.ts): ${estateLocation}`);
  console.log(
    `Plan bounds (re-derived from lotPlanGeoref.ts): ` +
      `N ${bounds.north.toFixed(6)} S ${bounds.south.toFixed(6)} ` +
      `W ${bounds.west.toFixed(6)} E ${bounds.east.toFixed(6)}`
  );

  const creds = resolveServiceAccountPath();
  if (!creds.path || !fs.existsSync(creds.path)) {
    console.error(
      "\nNo usable service-account JSON. Set GOOGLE_APPLICATION_CREDENTIALS in the shell env, or " +
        "add it to .env.local (this script accepts either).\n" +
        "  Note: even the dry run reads live data, so credentials are needed either way.\n" +
        `  resolved from: ${creds.source}`
    );
    process.exit(1);
  }

  // A service-account JSON for a different Firebase project authenticates fine and writes to the
  // wrong database. There is one for `nextjsapp1-codelab` on this machine, so this is a live
  // hazard rather than a hypothetical.
  const projectId = JSON.parse(fs.readFileSync(creds.path, "utf8")).project_id;
  if (projectId !== "philview-f38b8") {
    console.error(`\nThat key is for project "${projectId}", not philview-f38b8. Refusing to run.`);
    process.exit(1);
  }
  console.log(`Credentials from ${creds.source}; project ${projectId}.\n`);

  const { initializeApp, cert, getApps } = require("firebase-admin/app");
  const { getFirestore } = require("firebase-admin/firestore");
  if (!getApps().length) {
    initializeApp({ credential: cert(JSON.parse(fs.readFileSync(creds.path, "utf8"))) });
  }
  const db = getFirestore();

  const [propSnap, lotSnap] = await Promise.all([
    db.collection(PROPERTIES).get(),
    db.collection(LOTS).get(),
  ]);
  console.log(`Read ${propSnap.size} properties and ${lotSnap.size} lots.\n`);

  const lots = [];
  lotSnap.forEach((d) => {
    const data = d.data();
    lots.push({
      id: d.id,
      ref: d.ref,
      block: typeof data.block === "number" ? data.block : null,
      number: String(data.number ?? ""),
      areaSqm: typeof data.areaSqm === "number" ? data.areaSqm : null,
      status: String(data.status ?? ""),
      propertyId: data.propertyId ?? null,
      points: shapePoints(data.shape),
    });
  });

  // Stable, human-meaningful order so a dry run and the real run pair the same houses with the
  // same parcels. Sorting by document id would pair by an accident of Firestore's key ordering.
  const freeLots = lots
    .filter((l) => l.status === "available" && !l.propertyId && l.points.length >= 3)
    .sort((a, b) => (a.block ?? 0) - (b.block ?? 0) || a.number.localeCompare(b.number, undefined, { numeric: true }));

  const needing = [];
  const already = [];
  propSnap.forEach((d) => {
    const data = d.data();
    const label = data.name || data.title || d.id;
    if (data.lotId) {
      already.push(`${label}: already linked to lot ${data.lotId}`);
      return;
    }
    if (isInEstate(data.location)) {
      already.push(`${label}: location already reads "${data.location}" (no lotId, left alone)`);
      return;
    }
    needing.push({ ref: d.ref, id: d.id, label, from: String(data.location || "(blank)") });
  });

  for (const a of already) console.log(`  skip   ${a}`);

  if (!needing.length) {
    console.log("\nNothing to relocate. (Idempotent: a second run lands here.)");
    return;
  }

  console.log(
    `\n${needing.length} propert${needing.length === 1 ? "y" : "ies"} to relocate; ` +
      `${freeLots.length} available, unclaimed parcel(s).\n`
  );
  if (freeLots.length < needing.length) {
    console.error(
      "Not enough free parcels. Refusing to run rather than putting two houses on one lot.\n" +
        "Free a parcel (status `available`, `propertyId` empty) or relocate fewer properties."
    );
    process.exit(1);
  }

  const plan = needing.map((p, i) => {
    const lot = freeLots[i];
    const c = centroidOf(lot.points);
    const point = toLatLng(c, bounds);
    return {
      ...p,
      lot,
      location: `${lotLabel(lot)}, ${estateLocation}`,
      coordinates: { lat: point.lat, lng: point.lng },
      googleMapsUrl: `https://www.google.com/maps?q=${point.lat},${point.lng}`,
    };
  });

  for (const p of plan) {
    console.log(`  MOVE   ${p.label}`);
    console.log(`           from: ${p.from}`);
    console.log(`           to:   ${p.location}`);
    console.log(
      `           pin:  ${p.coordinates.lat.toFixed(6)}, ${p.coordinates.lng.toFixed(6)}` +
        `   lotId: ${p.lot.id}` +
        (p.lot.areaSqm != null ? `   lotArea: ${p.lot.areaSqm} m2` : "")
    );
  }

  if (!apply) {
    console.log("\n[dry-run] --apply not passed. Nothing was written.");
    return;
  }

  // Both halves of the link in ONE batch. A parcel that points at a property which does not point
  // back is the failure this pairing exists to prevent, and two separate commits can produce it.
  const batch = db.batch();
  for (const p of plan) {
    const update = {
      location: p.location,
      coordinates: p.coordinates,
      googleMapsUrl: p.googleMapsUrl,
      lotId: p.lot.id,
    };
    if (p.lot.areaSqm != null) update.lotArea = p.lot.areaSqm;
    batch.update(p.ref, update);
    batch.update(p.lot.ref, { propertyId: p.id });
  }
  await batch.commit();
  console.log(`\nCommitted ${plan.length * 2} document update(s).`);

  // Read back rather than trusting the commit -- the project's own rule.
  const after = await db.collection(PROPERTIES).get();
  let inEstate = 0;
  let linked = 0;
  after.forEach((d) => {
    if (isInEstate(d.data().location)) inEstate++;
    if (d.data().lotId) linked++;
  });
  console.log(
    `\nRead back: ${inEstate}/${after.size} properties now read as Malolos Heights, ` +
      `${linked}/${after.size} carry a lotId.`
  );
  console.log(
    "\nSTILL OUTSTANDING, and this script did not touch it: the specs and prices are placeholder " +
      "(every row 3 bed / 2 bath / 75 m2, one price 69,696,969). That half of D5 needs PMDI."
  );
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
