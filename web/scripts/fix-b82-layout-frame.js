/**
 * One-off data fix for **B82**: rewrites every saved furniture layout
 * (`users/{uid}/propertyLayouts/{propertyId}`) into the floor-file frame and marks it as such.
 *
 * ## The bug this fixes
 *
 * B75 (a301f40, 2026-09-09T15:12:10Z) lifted a floor model whose lowest point sat more than 0.75
 * below its origin by shifting the model INSIDE the floor root, and the Unity editor saves
 * root-local coordinates -- so every placement created from then on was saved that much higher
 * than the surface it stood on. In production that fired on exactly one property, Le Top House,
 * by 1.200333 on all three floors; its floor_3 holds a stool and a desk saved after B75 shipped,
 * which float 1.2 m above the deck in AR and in the Director's preview. Placements created before
 * B75 shipped were already in the floor-file frame, and dragging never changes a placement's frame.
 *
 * The code fix (web `src/lib/layoutFrame.ts`, Android `util/LayoutFrame.kt`) converts such data
 * every time it is read, and a layout written by a fixed build carries `placementFrame:
 * "floor-file"`. **This script is the belt to that brace:** it converts the stored data once, so
 * production no longer depends on the read-side conversion. It is NOT a prerequisite for the
 * `firestore.rules` gate on the top-level `placementFrame` field: that gate judges only the
 * incoming write, so an unmarked stored document never blocks a fixed build's save
 * (`src/__tests__/propertyLayoutRules.test.ts` executes exactly that case).
 *
 * ## The rule it applies -- the SAME rule as `src/lib/layoutFrame.ts`
 *
 * For a document whose `layoutJson` is not already `placementFrame: "floor-file"`: a placement on a
 * `(propertyId, floorId)` in the FROZEN table below, with `y != 0` and `createdAtEpochMs` at or
 * after the cutover, gets `y -= shift`. Orphaned placements use their `originalFloorId`. The shift
 * comes ONLY from the frozen table, never from the live GLB, which a re-upload can change. `y == 0`
 * is the editor's floor-root plane, never a mesh hit, so it is never shifted.
 *
 * **The constants and the normalizer are COPIED from `layoutFrame.ts`, not parsed out of it**: the
 * TypeScript function cannot run under plain `node`. `src/__tests__/fixB82LayoutFrameScript.test.ts`
 * parses the constants out of this file and runs both normalizers on the same production fixtures,
 * which is the link. Change one, change both.
 *
 * ## Deviations from the other scripts in here, both deliberate
 *
 * 1. **Dry-run is the DEFAULT and `--apply` is REQUIRED** -- `fix-property-types.js`'s rule: this
 *    rewrites live customer data rather than seeding a collection from a file in the repo.
 * 2. **The dry run does a REAL READ** -- `relocate-properties-to-estate.js`'s rule: the point is to
 *    show every placement's before/after y from live data before anything is written. A read needs
 *    credentials; it still writes nothing.
 *
 * ## What it writes
 *
 * Per legacy document, in ONE `set()` of the whole document inside a transaction (so a customer
 * save that lands between the scan and the write is never overwritten -- the transaction re-reads,
 * and writes only if the plan is unchanged): the corrected `layoutJson` (with `schemaVersion: 2`
 * and `placementFrame: "floor-file"` inside it) AND the top-level field `placementFrame:
 * "floor-file"`, next to it, exactly as a fixed Android build's `FirestoreLayoutStore.save` writes
 * them. Every other top-level field is preserved as read -- deliberately including
 * `updatedAtEpochMs`: nobody edited this layout, and the customer's own timestamp is theirs.
 *
 * A legacy document with nothing to convert (every placement pre-cutover or on a floor B75 never
 * fired on) is still stamped, so every document ends up marked. A document holding a placement
 * whose frame cannot be classified (no usable `createdAtEpochMs`, or no floor on a property B75
 * shifted) is REFUSED and left untouched -- the normalizer holds such a placement out of its
 * stamped result, so writing that result would delete the customer's item.
 *
 * Idempotent -- a document already marked floor-file is skipped, so a second run writes nothing.
 *
 * ## Cross-platform, and what this does NOT fix
 *
 * A device that saved a layout keeps a LOCAL copy, and `PropertyLayoutSync.load` reads it before
 * the cloud copy -- no Firestore write can reach it. That copy is converted by the fixed APK's
 * read-side normalizer, which is why the APK is required regardless of this script. And an OLD APK
 * that re-saves a layout strips the marker again (its decoder drops unknown fields); the rules gate
 * is what closes that door, and it goes out only after every device runs the fixed APK.
 *
 * ## RUN `--apply` ONLY AFTER EVERY DEVICE THAT EDITS LAYOUTS RUNS THE FIXED APK
 *
 * This is an ordering hazard, not a nicety. After `--apply` the cloud copy holds CONVERTED values
 * (the stool at 7.080999). An old APK that loads that copy (a device with no local copy of its own)
 * drops the marker on decode; if it then saves, it writes 7.080999 UNMARKED with a post-cutover
 * `createdAtEpochMs`, and the next read-side normalization subtracts 1.200333 a SECOND time --
 * sinking the stool and desk 1.2 m below the deck. Before every device is updated, the read-side
 * conversion already renders the unconverted data correctly, so there is nothing to gain by running
 * this early and a stored layout to lose. Same precondition as the rules gate -- and **deploy that
 * gate FIRST**: it refuses exactly the unmarked old-APK save described above, while this script's
 * own writes go through the Admin SDK, which bypasses rules, so the gate never blocks them.
 *
 * Usage:
 *   node scripts/fix-b82-layout-frame.js            # reads and prints the plan, writes nothing
 *   node scripts/fix-b82-layout-frame.js --apply    # writes it -- see the ordering rule above
 *
 * Both need GOOGLE_APPLICATION_CREDENTIALS (shell env or .env.local).
 */

const fs = require("fs");
const path = require("path");

const LAYOUTS = "propertyLayouts";

// ---- Copied from src/lib/layoutFrame.ts. Pinned by fixB82LayoutFrameScript.test.ts. ----
const FLOOR_FILE_FRAME = "floor-file";
const FLOOR_FILE_SCHEMA_VERSION = 2;
const LEGACY_B75_CUTOVER_EPOCH_MS = 1788966730000;
const LEGACY_B75_SHIFT_BY_FLOOR = Object.freeze({
  nxgNe4jtnKj8TmQA9r1o: Object.freeze({ floor_1: 1.200333, floor_2: 1.200333, floor_3: 1.200333 }),
});

/** The table's shift; 0 for an unlisted pair; null for a blank floor on a shifted property. */
function legacyB75Shift(propertyId, floorId) {
  if (!Object.prototype.hasOwnProperty.call(LEGACY_B75_SHIFT_BY_FLOOR, propertyId)) return 0;
  if (floorId.trim() === "") return null;
  const byFloor = LEGACY_B75_SHIFT_BY_FLOOR[propertyId];
  if (!Object.prototype.hasOwnProperty.call(byFloor, floorId)) return 0;
  return byFloor[floorId];
}

/** Float32 subtraction written back in its shortest decimal, as Kotlin's Float would store it. */
function subtractAsFloat32(y, shift) {
  const exact = Math.fround(Math.fround(y) - Math.fround(shift));
  for (let digits = 1; digits <= 9; digits++) {
    const candidate = Number(exact.toPrecision(digits));
    if (Math.fround(candidate) === exact) return candidate;
  }
  return exact;
}

/**
 * Always stamps its result; a placement whose shift cannot be decided (blank floor on a shifted
 * property, or no usable createdAtEpochMs) is held OUT of it and reported in `unresolved`.
 */
function normalizeLayoutToFloorFileFrame(doc, propertyId) {
  if (doc.placementFrame === FLOOR_FILE_FRAME) {
    return { document: doc, convertedCount: 0, unresolved: [], unresolvedFloorIds: [] };
  }

  let convertedCount = 0;
  const unresolved = [];

  const toFloorFileFrame = (placement, floorId, isOrphan) => {
    const y = placement.localTransform?.position?.y;
    if (typeof y !== "number" || !Number.isFinite(y) || y === 0) return placement;
    const createdAt = placement.createdAtEpochMs;
    const hasCreatedAt = typeof createdAt === "number" && Number.isFinite(createdAt);
    if (hasCreatedAt && createdAt < LEGACY_B75_CUTOVER_EPOCH_MS) return placement;

    const shift = legacyB75Shift(propertyId, floorId);
    if (shift === 0) return placement;
    if (shift === null || !hasCreatedAt) {
      unresolved.push({ floorId, placement, isOrphan });
      return null;
    }

    convertedCount++;
    return {
      ...placement,
      localTransform: {
        ...placement.localTransform,
        position: { ...placement.localTransform.position, y: subtractAsFloat32(y, shift) },
      },
    };
  };

  const floors = doc.floors.map((floor) => ({
    ...floor,
    placements: floor.placements.flatMap((placement) => {
      const converted = toFloorFileFrame(placement, floor.floorId, false);
      return converted ? [converted] : [];
    }),
  }));
  const orphanedPlacements = doc.orphanedPlacements?.flatMap((orphan) => {
    const floorId = orphan.originalFloorId.trim() !== "" ? orphan.originalFloorId : orphan.placement.floorId ?? "";
    const converted = toFloorFileFrame(orphan.placement, floorId, true);
    return converted ? [{ ...orphan, placement: converted }] : [];
  });

  const document = {
    ...doc,
    floors,
    ...(orphanedPlacements ? { orphanedPlacements } : {}),
    schemaVersion: FLOOR_FILE_SCHEMA_VERSION,
    placementFrame: FLOOR_FILE_FRAME,
  };

  const unresolvedFloorIds = [...new Set(unresolved.map((u) => u.floorId))];
  return { document, convertedCount, unresolved, unresolvedFloorIds };
}
// ---- End of the copy. ----

/** `users/{uid}/propertyLayouts/{propertyId}` -> its two ids; anything else -> null. */
function parseLayoutPath(refPath) {
  const m = /^users\/([^/]+)\/propertyLayouts\/([^/]+)$/.exec(refPath);
  return m ? { uid: m[1], propertyId: m[2] } : null;
}

const isObject = (value) => value !== null && typeof value === "object" && !Array.isArray(value);
const isPlacement = (p) =>
  isObject(p) && typeof p.placementId === "string" && isObject(p.localTransform) &&
  isObject(p.localTransform.position);

/**
 * True when the layout has the shape Android writes, down to every placement. The normalizer
 * assumes that shape; anything else is refused rather than half-rewritten.
 */
function isWellFormedLayout(layout) {
  if (!isObject(layout) || !Array.isArray(layout.floors)) return false;
  const floorsOk = layout.floors.every(
    (f) => isObject(f) && typeof f.floorId === "string" && Array.isArray(f.placements) &&
      f.placements.every(isPlacement)
  );
  const orphansOk =
    layout.orphanedPlacements === undefined ||
    (Array.isArray(layout.orphanedPlacements) &&
      layout.orphanedPlacements.every(
        (o) => isObject(o) && typeof o.originalFloorId === "string" && isPlacement(o.placement)
      ));
  return floorsOk && orphansOk;
}

/** Every placement with its floor, floors first then orphans -- the order the rows print in. */
function listPlacements(layout) {
  return [
    ...layout.floors.flatMap((f) => f.placements.map((p) => ({ floorId: f.floorId, p }))),
    ...(layout.orphanedPlacements || []).map((o) => ({ floorId: o.originalFloorId, p: o.placement })),
  ];
}

/**
 * Decides what to do with ONE `propertyLayouts` document. Pure, so the dry run, the transaction
 * and the unit test all run the same code. Never throws.
 *
 * - `write`: `data` is the whole document to `set()` -- every field as read, plus the converted
 *   and stamped `layoutJson` and the top-level `placementFrame`.
 * - `skip`: already floor-file; nothing to do.
 * - `refuse`: unreadable, not Android's shape, or holding a placement whose frame cannot be known.
 */
function planLayoutDoc(data, propertyId) {
  const refuse = (reason) => ({ action: "refuse", reason, convertedCount: 0, rows: [] });

  let layout;
  try {
    layout = typeof data.layoutJson === "string" ? JSON.parse(data.layoutJson) : undefined;
  } catch {
    return refuse("layoutJson is not valid JSON");
  }
  if (layout === undefined) return refuse("no layoutJson string");
  if (!isWellFormedLayout(layout)) return refuse("layoutJson is not the shape Android writes");

  if (layout.placementFrame === FLOOR_FILE_FRAME) {
    const note = data.placementFrame === FLOOR_FILE_FRAME
      ? ""
      : ` (WARNING: top-level placementFrame is ${JSON.stringify(data.placementFrame)}; left alone)`;
    return { action: "skip", reason: `already ${FLOOR_FILE_FRAME}${note}`, convertedCount: 0, rows: [] };
  }

  const result = normalizeLayoutToFloorFileFrame(layout, propertyId);
  if (result.unresolved.length > 0) {
    // The normalizer holds these OUT of its document, so writing it would delete them.
    const which = result.unresolved
      .map((u) => `${u.placement.placementId} (floor ${JSON.stringify(u.floorId)}${u.isOrphan ? ", orphan" : ""})`)
      .join(", ");
    return refuse(
      `placement(s) ${which} may be in B75's frame, but their floor or creation time is missing, ` +
        "so their frame cannot be known"
    );
  }

  const before = listPlacements(layout);
  const after = listPlacements(result.document);
  const rows = before.map(({ floorId, p }, i) => {
    const yBefore = p.localTransform.position.y;
    const yAfter = after[i].p.localTransform.position.y;
    return {
      floorId,
      placementId: p.placementId,
      furnitureId: p.furnitureId,
      createdAtEpochMs: p.createdAtEpochMs,
      yBefore,
      yAfter,
      changed: yBefore !== yAfter,
    };
  });

  return {
    action: "write",
    reason: `${result.convertedCount} of ${rows.length} placement(s) converted; stamps ` +
      `placementFrame "${FLOOR_FILE_FRAME}", schemaVersion ${FLOOR_FILE_SCHEMA_VERSION}`,
    convertedCount: result.convertedCount,
    rows,
    data: { ...data, layoutJson: JSON.stringify(result.document), placementFrame: FLOOR_FILE_FRAME },
  };
}

function printPlan(refPath, plan) {
  const label = { write: "WRITE ", skip: "skip  ", refuse: "REFUSE" }[plan.action];
  console.log(`  ${label} ${refPath}: ${plan.reason}`);
  for (const r of plan.rows) {
    const created = Number.isFinite(r.createdAtEpochMs)
      ? new Date(r.createdAtEpochMs).toISOString()
      : "(no createdAtEpochMs)";
    console.log(
      `           ${r.floorId.padEnd(8)} ${String(r.placementId).slice(0, 8).padEnd(8)} ` +
        `${String(r.furnitureId).padEnd(22)} created ${created}  ` +
        `y ${r.yBefore} -> ${r.yAfter}  ${r.changed ? "CONVERTED" : "(unchanged)"}`
    );
  }
}

/** Same resolution order and BOM strip as `fix-property-types.js`; the value is never printed. */
function resolveServiceAccountPath() {
  if (process.env.GOOGLE_APPLICATION_CREDENTIALS) {
    return { path: process.env.GOOGLE_APPLICATION_CREDENTIALS, source: "shell env" };
  }
  const envFile = path.join(__dirname, "..", ".env.local");
  if (!fs.existsSync(envFile)) return { path: "", source: "none" };
  // A UTF-8 BOM at the start of .env.local has cost this project a whole session before
  // (2026-07-24): it makes a naive `^KEY=` match fail on line 1 while the line looks normal.
  const text = fs.readFileSync(envFile, "utf8").replace(/^\uFEFF/, "");
  for (const line of text.split(/\r?\n/)) {
    const m = line.match(/^\s*GOOGLE_APPLICATION_CREDENTIALS\s*=\s*(.*)$/);
    if (!m) continue;
    const value = m[1].trim().replace(/^["']|["']$/g, "");
    if (value) return { path: value, source: ".env.local" };
  }
  return { path: "", source: "none" };
}

async function main() {
  const apply = process.argv.includes("--apply");

  console.log(`Cutover (a301f40): ${new Date(LEGACY_B75_CUTOVER_EPOCH_MS).toISOString()}`);
  for (const [propertyId, byFloor] of Object.entries(LEGACY_B75_SHIFT_BY_FLOOR)) {
    console.log(`  frozen B75 shift: ${propertyId} ${JSON.stringify(byFloor)}`);
  }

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

  // A collection-group read: the layouts live one level under every user, and there is no other
  // way to find them all. It matches ANY collection named propertyLayouts, so paths are checked.
  const snap = await db.collectionGroup(LAYOUTS).get();
  console.log(`Read ${snap.size} ${LAYOUTS} document(s).\n`);

  const toWrite = [];
  let refused = 0;
  snap.forEach((doc) => {
    const where = parseLayoutPath(doc.ref.path);
    if (!where) {
      console.log(`  skip   ${doc.ref.path}: not under users/{uid}/${LAYOUTS}`);
      return;
    }
    const plan = planLayoutDoc(doc.data(), where.propertyId);
    printPlan(doc.ref.path, plan);
    if (plan.action === "write") toWrite.push({ ref: doc.ref, where, plan });
    if (plan.action === "refuse") refused++;
  });

  if (refused > 0) {
    console.error(`\n${refused} document(s) REFUSED and left untouched -- see above.`);
    process.exitCode = 1;
  }
  if (!toWrite.length) {
    console.log("\nNothing to change. (Idempotent: a second run lands here.)");
    return;
  }
  if (!apply) {
    console.log(`\n[dry-run] --apply not passed. Nothing was written (${toWrite.length} would be).`);
    return;
  }

  let written = 0;
  for (const { ref, where, plan } of toWrite) {
    // Re-read inside a transaction and write only the plan that was printed. A customer who saved
    // since the scan changed the document; overwriting that save with stale data would lose work.
    const outcome = await db.runTransaction(async (tx) => {
      const fresh = await tx.get(ref);
      if (!fresh.exists) return "gone since the scan; not written";
      const again = planLayoutDoc(fresh.data(), where.propertyId);
      if (again.action !== "write") return `now plans as ${again.action} (${again.reason}); not written`;
      if (again.data.layoutJson !== plan.data.layoutJson) {
        return "changed since the scan; not written -- re-run to see the new plan";
      }
      tx.set(ref, again.data);
      return "written";
    });
    console.log(`  ${ref.path}: ${outcome}`);
    if (outcome === "written") written++;
    else process.exitCode = 1;
  }
  console.log(`\nCommitted ${written} of ${toWrite.length} document(s).`);

  // Read back rather than trusting the commit -- the project's own rule.
  console.log("\nVerified from a fresh read:");
  for (const { ref, where } of toWrite) {
    const after = await ref.get();
    const data = after.data() || {};
    const plan = planLayoutDoc(data, where.propertyId);
    const ok = data.placementFrame === FLOOR_FILE_FRAME && plan.action === "skip";
    console.log(`  ${ok ? "OK     " : "NOT OK "} ${ref.path}`);
    if (!ok) process.exitCode = 1;
  }
}

module.exports = { normalizeLayoutToFloorFileFrame, planLayoutDoc, parseLayoutPath };

if (require.main === module) {
  main().catch((error) => {
    console.error(error);
    process.exit(1);
  });
}
