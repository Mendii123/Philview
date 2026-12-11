import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * Q67: `scripts/extract-lot-shapes.js` used to write on a bare run, and on 2026-09-17 an audit
 * running it to check the Commands block was accurate **stripped `number`/`block`/`areaSqm`/
 * `status`/`pricePerSqm` from all 16 parcels** -- including PMDI's block numbers, hand-confirmed
 * 2026-09-13 and absent from the source PDF, so not recoverable by re-running anything.
 *
 * The blast radius was `npm run seed:lots`, which derives a document id from the block
 * (`blk{b}-lot{n}`) and preserves status by keying on that id -- so extract-then-seed migrates
 * every parcel backwards and can return a SOLD lot to `available`.
 *
 * This parses the script rather than importing it (it pulls in Playwright's Chromium and expects
 * a PDF on disk), the same arrangement `planOverlay.test.ts` has with `build-plan-overlay.js`.
 * It pins the two guards separately, because either alone is insufficient: refusing to write makes
 * the script safe but useless the next time PMDI reissues the plan, and carrying fields over
 * without a dry run still rewrites committed artefacts on an accidental run.
 */
const SCRIPT = join(process.cwd(), 'scripts', 'extract-lot-shapes.js');
const src = readFileSync(SCRIPT, 'utf8');

const LOTS = join(process.cwd(), 'scripts', 'data', 'lots.json');
const lots = JSON.parse(readFileSync(LOTS, 'utf8')).lots as Array<Record<string, unknown>>;

describe('extract-lot-shapes.js cannot silently destroy curated lot data (Q67)', () => {
  it('control: the script and the data file both parsed', () => {
    // Without this a typo in either path makes every assertion below vacuously true.
    expect(src.length).toBeGreaterThan(2000);
    expect(lots.length).toBe(16);
  });

  it('requires --apply to write, so a bare run is a dry run', () => {
    expect(src).toContain('--apply');
    expect(src).toContain('DRY RUN');
    // The guard must sit BEFORE the writes, not merely exist somewhere in the file.
    const guard = src.indexOf('if (!apply)');
    const firstWrite = src.indexOf('fs.writeFileSync');
    expect(guard).toBeGreaterThan(-1);
    expect(firstWrite).toBeGreaterThan(-1);
    expect(guard).toBeLessThan(firstWrite);
  });

  it('carries the hand-entered fields across a re-extract', () => {
    expect(src).toContain('CURATED_FIELDS');
    for (const field of ['number', 'block', 'areaSqm', 'status', 'pricePerSqm']) {
      expect(src, `${field} must be carried over`).toContain(`"${field}"`);
    }
    expect(src).toContain('carryOverCurated');
  });

  it('warns when a previously-curated lot is not re-extracted', () => {
    // The dangerous direction: a parcel that HAD a block and no longer matches anything would
    // lose it silently, and seed:lots keys document ids on block.
    expect(src).toContain('orphaned');
    expect(src).toMatch(/WARNING/);
  });

  it('every committed lot still carries the fields the incident stripped', () => {
    // If this fails, the file has been through a destructive run and needs `git checkout`.
    for (const lot of lots) {
      expect(lot.number, 'a lot lost its number').toBeDefined();
      expect(lot.areaSqm, 'a lot lost its areaSqm').toBeDefined();
      expect(lot.status, 'a lot lost its status').toBeDefined();
    }
    // `block` is nullable by design (an invented block is worse than a missing one), but all 16
    // were confirmed against PMDI's plan on 2026-09-13 and none should be null today.
    expect(lots.filter((l) => l.block != null).length).toBe(16);
  });
});
