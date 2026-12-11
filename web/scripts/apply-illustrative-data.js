#!/usr/bin/env node
/**
 * Write Philview's illustrative listing data to production (Bench, 2026-10-09).
 *
 * What it changes, and nothing else:
 *   - `properties/{id}` for the six listings in `scripts/lib/illustrative-data.js`:
 *     type, bedrooms, bathrooms, floorArea, price, description, features (spec-shaped entries such
 *     as "2 Bedrooms" removed), updatedAt.
 *   - `lots/blk8-lot8`: removes a `propertyId` that names a listing which no longer exists.
 *
 * Usage, from the WEB repo:
 *
 *   node scripts/apply-illustrative-data.js            # DRY RUN: reads production, prints the diff
 *   node scripts/apply-illustrative-data.js --apply    # writes it
 *
 * **Dry run is the default and `--apply` is required**, like every other production script here.
 * The dry run READS production (it needs the service-account key) so that what it prints is the
 * real before and after, not a guess.
 *
 * It refuses to write when production is not what the data set was built from: a listing id that
 * is missing, a name that differs, or a lot area that differs (the price is computed from it).
 * Running it twice is safe: a document that already matches is reported as unchanged.
 *
 * After `--apply`: nothing to deploy for the data itself (both apps read Firestore live). The
 * image search is unaffected (no image changes).
 */

'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { LISTINGS, DANGLING_LOT_LINKS, LOT_RATE, BUILDING_RATE, buildListingUpdate, lotPart, computePrice } = require('./lib/illustrative-data');

const PROJECT_ID = 'philview-f38b8';

function resolveServiceAccountPath() {
  if (process.env.GOOGLE_APPLICATION_CREDENTIALS) {
    return { path: process.env.GOOGLE_APPLICATION_CREDENTIALS, source: 'shell env' };
  }
  const envFile = path.join(__dirname, '..', '.env.local');
  if (!fs.existsSync(envFile)) return { path: '', source: 'none' };
  const text = fs.readFileSync(envFile, 'utf8').replace(/^﻿/, '');
  for (const line of text.split(/\r?\n/)) {
    const m = line.match(/^\s*GOOGLE_APPLICATION_CREDENTIALS\s*=\s*(.*)$/);
    if (!m) continue;
    const value = m[1].trim().replace(/^["']|["']$/g, '');
    if (value) return { path: value, source: '.env.local' };
  }
  return { path: '', source: 'none' };
}

const peso = (n) => `PHP ${Number(n).toLocaleString('en-PH')}`;
const show = (v) => (Array.isArray(v) ? JSON.stringify(v) : typeof v === 'string' ? JSON.stringify(v) : String(v));
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

async function main() {
  const apply = process.argv.includes('--apply');
  console.log(apply ? '*** APPLY: this WILL write to production ***' : 'DRY RUN -- pass --apply to write');
  console.log(`Rule: price = lot area x ${peso(LOT_RATE)} + floor area x ${peso(BUILDING_RATE)}, rounded to 10,000.\n`);

  const creds = resolveServiceAccountPath();
  if (!creds.path || !fs.existsSync(creds.path)) {
    console.error(
      'No usable service-account JSON. Set GOOGLE_APPLICATION_CREDENTIALS in the shell env, or add it\n' +
        `to .env.local.  resolved from: ${creds.source}`
    );
    process.exit(1);
  }
  // A key for another Firebase project authenticates fine and writes to the wrong database.
  const keyProject = JSON.parse(fs.readFileSync(creds.path, 'utf8')).project_id;
  if (keyProject !== PROJECT_ID) {
    console.error(`That key is for project "${keyProject}", not ${PROJECT_ID}. Refusing to run.`);
    process.exit(1);
  }

  const { initializeApp, cert, getApps } = require('firebase-admin/app');
  const { getFirestore, FieldValue } = require('firebase-admin/firestore');
  if (!getApps().length) initializeApp({ credential: cert(creds.path), projectId: PROJECT_ID });
  const db = getFirestore();

  const writes = [];
  const problems = [];

  for (const row of LISTINGS) {
    const ref = db.collection('properties').doc(row.id);
    const snap = await ref.get();
    if (!snap.exists) {
      problems.push(`${row.name}: properties/${row.id} does not exist.`);
      continue;
    }
    const current = snap.data();
    if (current.name !== row.name) {
      problems.push(`${row.name}: properties/${row.id} is named "${current.name}".`);
      continue;
    }
    if (Number(current.lotArea) !== row.lotAreaSqm) {
      problems.push(`${row.name}: lot area on record is ${current.lotArea} sqm, the data set expects ${row.lotAreaSqm}.`);
      continue;
    }
    const next = buildListingUpdate(row, current);
    const changed = Object.keys(next).filter((key) => !same(current[key], next[key]));
    console.log(`${row.name}  (lot ${row.lotAreaSqm} sqm = ${peso(lotPart(row))}; price ${peso(computePrice(row))})`);
    if (changed.length === 0) {
      console.log('  unchanged: already matches the data set\n');
      continue;
    }
    for (const key of changed) {
      const before = key === 'price' ? peso(current[key]) : show(current[key]);
      const after = key === 'price' ? peso(next[key]) : show(next[key]);
      console.log(`  ${key.padEnd(12)} ${before}  ->  ${after}`);
    }
    console.log('');
    writes.push({ ref, data: Object.fromEntries(changed.map((key) => [key, next[key]])) });
  }

  for (const link of DANGLING_LOT_LINKS) {
    const ref = db.collection('lots').doc(link.lotId);
    const snap = await ref.get();
    if (!snap.exists) continue;
    const current = snap.data().propertyId;
    if (current !== link.propertyId) {
      console.log(`lots/${link.lotId}: propertyId is ${show(current ?? null)}, not the dangling one. Left alone.\n`);
      continue;
    }
    const target = await db.collection('properties').doc(link.propertyId).get();
    if (target.exists) {
      console.log(`lots/${link.lotId}: properties/${link.propertyId} exists after all. Left alone.\n`);
      continue;
    }
    console.log(`lots/${link.lotId}\n  propertyId   ${show(current)}  ->  (removed: that listing does not exist)\n`);
    writes.push({ ref, data: { propertyId: FieldValue.delete() } });
  }

  if (problems.length) {
    console.error('Production is not what this data set was built from:');
    for (const problem of problems) console.error(`  - ${problem}`);
    console.error('Nothing was written.');
    process.exit(1);
  }

  if (!apply) {
    console.log(`DRY RUN: ${writes.length} document(s) would change. Nothing was written. Re-run with --apply.`);
    return;
  }
  if (writes.length === 0) {
    console.log('Nothing to write: production already matches.');
    return;
  }
  const batch = db.batch();
  for (const write of writes) batch.update(write.ref, { ...write.data, updatedAt: FieldValue.serverTimestamp() });
  await batch.commit();
  console.log(`Wrote ${writes.length} document(s).`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
