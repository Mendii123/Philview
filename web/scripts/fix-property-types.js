/**
 * One-off data fix for **B86**: relabels legacy `properties/{id}.type` values to the vocabulary the
 * app actually offers, so the public Properties type filter stops returning nothing.
 *
 * ## The bug this fixes
 *
 * `PropertiesPage.tsx` filters with exact string equality (`property.type === filterType`) and
 * populates its dropdown from `PROPERTY_TYPES` (`src/lib/propertyTypes.ts`). Production holds the
 * OLD vocabulary — measured 2026-09-14: `House` x5, `Residential` x1, `Condominium` x1 — so three of
 * the four options matched nothing and 6 of the 7 live properties were unreachable by any type
 * filter. `propertyTypes.ts` reconciled the *form* and the *filter* and removed `House` from both;
 * nobody reconciled the *data*. The unit test pins form <-> filter and cannot see this, because the
 * data is not in the repo.
 *
 * ## Deviations from the other scripts in here, both deliberate
 *
 * 1. **Dry-run is the DEFAULT and `--apply` is required.** `seed:*` scripts write unless you pass
 *    `--dry-run`; this one touches live customer-facing records rather than seeding a collection
 *    from a file in the repo, so the safe direction is reversed.
 * 2. **`PROPERTY_TYPES` is PARSED out of `src/lib/propertyTypes.ts`, never copied here.** A second
 *    hand-kept copy of that list is the exact class of bug being fixed. If the parse fails the
 *    script refuses to run rather than falling back to a guess.
 *
 * ## What it writes
 *
 * The `type` field and nothing else. Deliberately NOT `updatedAt`: the owner/director "Recent
 * Activity" feed (`src/lib/recentActivity.ts`) sorts on document timestamps, so stamping six
 * properties would shove them to the top of both dashboards for a relabel nobody performed by hand.
 *
 * Idempotent — a document already carrying a valid type is skipped, so a second run writes nothing.
 * A type that is neither valid nor in the mapping below is REPORTED AND SKIPPED, never guessed.
 *
 * ## Cross-platform: this is only half the fix
 *
 * Android's `PropertiesScreen.kt` has the identical exact-equality filter, and its option list
 * (`PROPERTY_TYPE_FILTER_OPTIONS`, ~line 543) is a hardcoded `["all", "Condominium", "Townhouse",
 * "House"]` — the OLD vocabulary. Today mobile's `House` option works and matches 5 properties.
 * **Running this script BREAKS that filter until the Kotlin list is updated to match
 * `PROPERTY_TYPES`.** Land the two together, data first.
 *
 * Usage:
 *   node scripts/fix-property-types.js              # dry run, writes nothing, needs no credentials
 *   node scripts/fix-property-types.js --apply      # needs GOOGLE_APPLICATION_CREDENTIALS
 */

const fs = require("fs");
const path = require("path");

const COLLECTION = "properties";
const TYPES_SRC = path.join(__dirname, "..", "src", "lib", "propertyTypes.ts");

/**
 * Legacy value -> current value. Keyed on what production actually holds, not on what might exist.
 * Both map to `House and Lot` because Malolos Heights Estate is a house-and-lot subdivision and
 * that is `DEFAULT_PROPERTY_TYPE`; `Residential` was never a sellable type, it was a category.
 */
const MAPPING = {
  House: "House and Lot",
  Residential: "House and Lot",
};

/**
 * Resolve the service-account path from the shell env, falling back to `.env.local`.
 *
 * `seed:lots` deliberately reads the SHELL env only, and DEVELOPER_GUIDE.md flags that as a gotcha people
 * trip over. There is no safety reason for it, so this script accepts either — the value is used
 * and never printed.
 *
 * **The BOM strip is not defensive padding.** A UTF-8 BOM (`ef bb bf`) at the very start of
 * `.env.local` has bitten this project before (2026-07-24, `HUGGINGFACE_API_KEY` read as empty for a
 * whole session): it makes a naive `^KEY=` match fail on line 1 while the line looks perfectly
 * normal in an editor.
 */
function resolveServiceAccountPath() {
  if (process.env.GOOGLE_APPLICATION_CREDENTIALS) {
    return { path: process.env.GOOGLE_APPLICATION_CREDENTIALS, source: "shell env" };
  }
  const envFile = path.join(__dirname, "..", ".env.local");
  if (!fs.existsSync(envFile)) return { path: "", source: "none" };
  const text = fs.readFileSync(envFile, "utf8").replace(/^﻿/, "");
  for (const line of text.split(/\r?\n/)) {
    const m = line.match(/^\s*GOOGLE_APPLICATION_CREDENTIALS\s*=\s*(.*)$/);
    if (!m) continue;
    const value = m[1].trim().replace(/^["']|["']$/g, "");
    if (value) return { path: value, source: ".env.local" };
  }
  return { path: "", source: "none" };
}

/** Parse PROPERTY_TYPES out of the TypeScript source so this file cannot hold a stale copy. */
function readPropertyTypes() {
  const src = fs.readFileSync(TYPES_SRC, "utf8");
  const block = src.match(/export const PROPERTY_TYPES = \[([\s\S]*?)\] as const;/);
  if (!block) {
    console.error(
      `Could not parse PROPERTY_TYPES out of ${path.relative(process.cwd(), TYPES_SRC)}. ` +
        `Refusing to run rather than assume a vocabulary.`
    );
    process.exit(1);
  }
  const types = [...block[1].matchAll(/'([^']+)'/g)].map((m) => m[1]);
  if (!types.length) {
    console.error("PROPERTY_TYPES parsed as empty. Refusing to run.");
    process.exit(1);
  }
  return types;
}

async function main() {
  const apply = process.argv.includes("--apply");
  const valid = readPropertyTypes();

  console.log(`Valid types (from propertyTypes.ts): ${valid.join(" | ")}`);
  for (const [from, to] of Object.entries(MAPPING)) {
    if (!valid.includes(to)) {
      console.error(`Mapping target "${to}" is not in PROPERTY_TYPES. Refusing to run.`);
      process.exit(1);
    }
    console.log(`  mapping: "${from}" -> "${to}"`);
  }

  const creds = resolveServiceAccountPath();
  if (!apply) {
    console.log("\n[dry-run] --apply not passed. Reading is skipped; nothing was written.");
    console.log(`[dry-run] Credentials would come from: ${creds.source}`);
    return;
  }
  if (!creds.path || !fs.existsSync(creds.path)) {
    console.error(
      "\nNo usable service-account JSON. Set GOOGLE_APPLICATION_CREDENTIALS in the shell env, or " +
        "add it to .env.local (this script accepts either).\n" +
        `  resolved from: ${creds.source}\n` +
        `  file exists:   ${creds.path ? fs.existsSync(creds.path) : false}`
    );
    process.exit(1);
  }
  const serviceAccountPath = creds.path;

  // Confirm the key targets THIS project before writing. A service-account JSON for a different
  // Firebase project authenticates fine and writes to the wrong database -- there is one for
  // `nextjsapp1-codelab` sitting on this machine, so that is a live hazard, not a hypothetical.
  const projectId = JSON.parse(fs.readFileSync(serviceAccountPath, "utf8")).project_id;
  if (projectId !== "philview-f38b8") {
    console.error(
      `\nThat key is for project "${projectId}", not philview-f38b8. Refusing to write.`
    );
    process.exit(1);
  }
  console.log(`\nCredentials from ${creds.source}; project ${projectId}.`);

  const { initializeApp, cert, getApps } = require("firebase-admin/app");
  const { getFirestore } = require("firebase-admin/firestore");
  if (!getApps().length) {
    initializeApp({ credential: cert(JSON.parse(fs.readFileSync(serviceAccountPath, "utf8"))) });
  }
  const db = getFirestore();

  const snap = await db.collection(COLLECTION).get();
  console.log(`\nRead ${snap.size} ${COLLECTION} documents.\n`);

  const writes = [];
  const skipped = [];
  const unknown = [];

  snap.forEach((doc) => {
    const data = doc.data();
    const current = typeof data.type === "string" ? data.type : "";
    const label = data.name || data.title || doc.id;
    if (valid.includes(current)) {
      skipped.push(`${label}: "${current}" already valid`);
      return;
    }
    const target = MAPPING[current];
    if (!target) {
      unknown.push(`${label}: "${current}" is neither valid nor mapped -- SKIPPED, not guessed`);
      return;
    }
    writes.push({ ref: doc.ref, label, from: current, to: target });
  });

  for (const s of skipped) console.log(`  skip   ${s}`);
  for (const u of unknown) console.log(`  UNKNOWN ${u}`);
  for (const w of writes) console.log(`  WRITE  ${w.label}: "${w.from}" -> "${w.to}"`);

  if (!writes.length) {
    console.log("\nNothing to change. (Idempotent: a second run lands here.)");
    return;
  }

  const batch = db.batch();
  for (const w of writes) batch.update(w.ref, { type: w.to });
  await batch.commit();
  console.log(`\nCommitted ${writes.length} update(s) to \`type\` only.`);

  // Read back rather than trusting the commit -- the project's own rule.
  const after = await db.collection(COLLECTION).get();
  const counts = {};
  after.forEach((d) => {
    const t = d.data().type || "";
    counts[t] = (counts[t] || 0) + 1;
  });
  console.log("\nVerified from a fresh read:");
  for (const [t, n] of Object.entries(counts).sort()) {
    console.log(`  ${valid.includes(t) ? "OK     " : "INVALID"} ${t || "(empty)"}: ${n}`);
  }
  const bad = Object.keys(counts).filter((t) => !valid.includes(t));
  if (bad.length) {
    console.error(`\nStill invalid: ${bad.join(", ")}`);
    process.exit(1);
  }
  console.log("\nEvery property now carries a type the filter offers.");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
