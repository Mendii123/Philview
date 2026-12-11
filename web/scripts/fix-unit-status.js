#!/usr/bin/env node
/**
 * One-time fix for the unit-status rule of team QA 2026-10-26 (Bench: "fix them now").
 *
 * The rule `/api/approve-pending` applies from now on: a payment schedule makes a house SOLD, a
 * reservation fee makes it RESERVED. Houses recorded before that read Reserved whatever they had.
 * This brings each existing house in line with its records:
 *   - any payment schedule on it            -> Sold
 *   - else a reservation or payment holding it -> Reserved (completed, not released by an unlink)
 *   - else                                  -> Available
 * The house's parcel (`lots/{lotId}`) follows, lower-case. A lot with no house is left alone.
 *
 * DRY RUN by default. `--apply` writes. Credentials: GOOGLE_APPLICATION_CREDENTIALS from the shell,
 * else from .env.local (same lookup as apply-illustrative-data.js).
 *
 *   node scripts/fix-unit-status.js            # shows every change
 *   node scripts/fix-unit-status.js --apply    # writes them
 */
'use strict';

const fs = require('node:fs');
const path = require('node:path');

const PROJECT_ID = 'philview-f38b8';

function resolveServiceAccountPath() {
  if (process.env.GOOGLE_APPLICATION_CREDENTIALS) return process.env.GOOGLE_APPLICATION_CREDENTIALS;
  const envFile = path.join(__dirname, '..', '.env.local');
  if (!fs.existsSync(envFile)) return '';
  const text = fs.readFileSync(envFile, 'utf8').replace(/^﻿/, '');
  for (const line of text.split(/\r?\n/)) {
    const m = line.match(/^\s*GOOGLE_APPLICATION_CREDENTIALS\s*=\s*(.*)$/);
    if (m && m[1].trim()) return m[1].trim().replace(/^["']|["']$/g, '');
  }
  return '';
}

/** The status the records say a house should have. Exported for the unit test. */
function statusFromRecords(propertyId, schedules, transactions) {
  if (schedules.some((s) => s.propertyId === propertyId)) return 'Sold';
  const reserved = transactions.some(
    (t) => t.propertyId === propertyId && (t.type === 'reservation' || t.type === 'payment') && (t.status ?? 'completed') === 'completed' && !t.releasedAt,
  );
  return reserved ? 'Reserved' : 'Available';
}

async function main() {
  const apply = process.argv.includes('--apply');
  console.log(apply ? '*** APPLY: this WILL write to production ***' : 'DRY RUN -- pass --apply to write');
  const credPath = resolveServiceAccountPath();
  if (!credPath) throw new Error('GOOGLE_APPLICATION_CREDENTIALS is not set (shell or .env.local).');

  const { initializeApp, cert, getApps } = require('firebase-admin/app');
  const { getFirestore, FieldValue } = require('firebase-admin/firestore');
  if (!getApps().length) initializeApp({ credential: cert(credPath), projectId: PROJECT_ID });
  const db = getFirestore();

  const [props, scheds, txs] = await Promise.all([
    db.collection('properties').get(),
    db.collection('paymentSchedules').get(),
    db.collection('transactions').where('type', 'in', ['reservation', 'payment']).get(),
  ]);
  const schedules = scheds.docs.map((d) => d.data());
  const transactions = txs.docs.map((d) => d.data());

  let changes = 0;
  for (const doc of props.docs) {
    const p = doc.data();
    const want = statusFromRecords(doc.id, schedules, transactions);
    const lotRef = typeof p.lotId === 'string' && p.lotId ? db.doc(`lots/${p.lotId}`) : null;
    const lot = lotRef ? (await lotRef.get()).data() : undefined;
    const lotWant = want.toLowerCase();
    const houseMoves = p.status !== want;
    const lotMoves = !!lot && lot.status !== lotWant;
    console.log(`${houseMoves || lotMoves ? '*' : ' '} ${String(p.name ?? doc.id).padEnd(26)} ${String(p.status).padEnd(10)} -> ${want.padEnd(10)}` +
      (lot ? ` | lot ${p.lotId}: ${lot.status} -> ${lotWant}` : ' | no lot'));
    if (!houseMoves && !lotMoves) continue;
    changes += 1;
    if (!apply) continue;
    if (houseMoves) await doc.ref.update({ status: want, updatedAt: FieldValue.serverTimestamp() });
    if (lotMoves) await lotRef.update({ status: lotWant, updatedAt: FieldValue.serverTimestamp() });
  }
  console.log(`\n${changes} house(s) ${apply ? 'updated' : 'would change'}.`);
}

module.exports = { statusFromRecords };

if (require.main === module) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
