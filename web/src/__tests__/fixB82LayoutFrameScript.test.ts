import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createRequire } from 'node:module';
import {
  FLOOR_FILE_FRAME,
  FLOOR_FILE_SCHEMA_VERSION,
  LEGACY_B75_CUTOVER_EPOCH_MS,
  LEGACY_B75_SHIFT_BY_FLOOR,
  normalizeLayoutToFloorFileFrame,
} from '@/lib/layoutFrame';

/**
 * B82. `scripts/fix-b82-layout-frame.js` is the one-off rewrite of production's saved layouts into
 * the floor-file frame. It is plain CommonJS run by `node`, so it carries its OWN copy of the
 * cutover, the frozen shift table and the normalizer -- there is no build-time link to
 * `layoutFrame.ts`, and a drifted copy would write production data in a frame no reader expects.
 *
 * Two kinds of pin, because either alone is insufficient:
 * - the constants are parsed out of the script as TEXT (the `planOverlay.test.ts` arrangement), so
 *   the test reads exactly what `node` will run;
 * - the pure half is also `require`d (the `seedLegal.test.ts` arrangement -- firebase-admin loads
 *   only inside `main()`) and run on the same production fixtures as `layoutFrame.test.ts`, so the
 *   two normalizers are proven to agree on behaviour, not just on numbers.
 */

const SCRIPT = join(process.cwd(), 'scripts', 'fix-b82-layout-frame.js');
const src = readFileSync(SCRIPT, 'utf8');

type Plan = {
  action: 'write' | 'skip' | 'refuse';
  reason: string;
  convertedCount: number;
  rows: Array<{ placementId: string; yBefore: number; yAfter: number; changed: boolean }>;
  data?: Record<string, unknown>;
};

const require = createRequire(import.meta.url);
const script = require('../../scripts/fix-b82-layout-frame.js') as {
  normalizeLayoutToFloorFileFrame: typeof normalizeLayoutToFloorFileFrame;
  planLayoutDoc: (data: Record<string, unknown>, propertyId: string) => Plan;
  parseLayoutPath: (refPath: string) => { uid: string; propertyId: string } | null;
};

const LE_TOP_HOUSE = 'nxgNe4jtnKj8TmQA9r1o';
const VILLA_HASEN = 'faquGAMpwTg9C8LnfQCE';

const placement = (placementId: string, y: number, createdAtEpochMs: number, floorId = 'floor_3') => ({
  placementId,
  furnitureId: `f-${placementId}`,
  floorId,
  localTransform: {
    position: { x: -6, y, z: 3.25 },
    rotationEulerDeg: { x: 0, y: 0, z: 0 },
    scale: { x: 1, y: 1, z: 1 },
  },
  createdAtEpochMs,
  updatedAtEpochMs: createdAtEpochMs,
});

/** Production's Le Top House layout, shaped exactly like Android's `layoutJson`. */
const leTopHouseLayout = () => ({
  schemaVersion: 1,
  layoutId: `XYOh::${LE_TOP_HOUSE}`,
  propertyId: LE_TOP_HOUSE,
  propertyAssetVersion: 1,
  lastActiveFloorId: 'floor_3',
  createdAtEpochMs: 1787465460000,
  updatedAtEpochMs: 1788970996248,
  floors: [
    { floorId: 'floor_1', updatedAtEpochMs: 1, placements: [] as ReturnType<typeof placement>[] },
    {
      floorId: 'floor_3',
      updatedAtEpochMs: 1788970996248,
      placements: [
        placement('6f76df44', 7.081001, 1788552069000), // 2026-09-04T20:01:09Z
        placement('d7b9894e', 8.281332, 1788970984000), // 2026-09-09T16:23:04Z
        placement('2eb25924', 8.281334, 1788970987000), // 2026-09-09T16:23:07Z
      ],
    },
  ],
  orphanedPlacements: [] as Array<{ originalFloorId: string; placement: ReturnType<typeof placement> }>,
});

const villaHasenLayout = () => ({
  schemaVersion: 1,
  propertyId: VILLA_HASEN,
  floors: [
    {
      floorId: 'floor_1',
      placements: [
        placement('41bb8831', 0.6500008, 1787396220000, 'floor_1'),
        placement('afa89a25', 0.6411, 1786191600000, 'floor_1'),
      ],
    },
  ],
});

/** A Firestore document as Android's `FirestoreLayoutStore.save` writes it (pre-B82). */
const firestoreDoc = (layout: object) => ({
  layoutJson: JSON.stringify(layout),
  propertyId: LE_TOP_HOUSE,
  updatedAtEpochMs: 1788970996248,
});

describe('fix-b82-layout-frame.js -- constants match layoutFrame.ts (parsed as text)', () => {
  it('control: the script parsed', () => {
    // Without this a wrong path makes every text assertion below vacuously true.
    expect(src.length).toBeGreaterThan(3000);
  });

  it('has the same cutover', () => {
    const m = src.match(/const LEGACY_B75_CUTOVER_EPOCH_MS = (\d+);/);
    expect(m, 'LEGACY_B75_CUTOVER_EPOCH_MS not found').toBeTruthy();
    expect(Number(m![1])).toBe(LEGACY_B75_CUTOVER_EPOCH_MS);
  });

  it('has the same frozen shift table', () => {
    const block = src.match(/const LEGACY_B75_SHIFT_BY_FLOOR = Object\.freeze\(\{([\s\S]*?)\}\);/);
    expect(block, 'LEGACY_B75_SHIFT_BY_FLOOR not found').toBeTruthy();
    const parsed: Record<string, Record<string, number>> = {};
    for (const entry of block![1].matchAll(/(\w+): Object\.freeze\(\{([^}]*)\}\)/g)) {
      parsed[entry[1]] = Object.fromEntries(
        [...entry[2].matchAll(/(\w+): ([0-9.]+)/g)].map((m) => [m[1], Number(m[2])])
      );
    }
    expect(parsed).toEqual(LEGACY_B75_SHIFT_BY_FLOOR);
  });

  it('stamps the same marker and schema version', () => {
    expect(src).toContain(`const FLOOR_FILE_FRAME = "${FLOOR_FILE_FRAME}";`);
    expect(src).toContain(`const FLOOR_FILE_SCHEMA_VERSION = ${FLOOR_FILE_SCHEMA_VERSION};`);
  });

  it('is a DRY RUN by default: --apply is required, and the guard sits before the only write', () => {
    expect(src).toContain('process.argv.includes("--apply")');
    expect(src).toContain('[dry-run]');
    const guard = src.indexOf('if (!apply)');
    const firstWrite = src.indexOf('tx.set(');
    expect(guard).toBeGreaterThan(-1);
    expect(firstWrite).toBeGreaterThan(-1);
    expect(guard).toBeLessThan(firstWrite);
    // Exactly one write path, and never a delete or a merge-less update of some other shape.
    expect(src.match(/\.set\(/g)).toHaveLength(1);
    expect(src).not.toMatch(/\.delete\(|\.update\(|batch\(/);
  });

  it('refuses to write to any project but philview-f38b8', () => {
    expect(src).toContain('projectId !== "philview-f38b8"');
  });
});

describe('fix-b82-layout-frame.js -- behaves like layoutFrame.ts', () => {
  it('normalizes the Le Top House and Villa Hasen fixtures exactly as layoutFrame.ts does', () => {
    for (const [layout, propertyId] of [
      [leTopHouseLayout(), LE_TOP_HOUSE],
      [villaHasenLayout(), VILLA_HASEN],
      [{ ...leTopHouseLayout(), placementFrame: 'floor-file' }, LE_TOP_HOUSE],
    ] as const) {
      expect(script.normalizeLayoutToFloorFileFrame(layout, propertyId)).toEqual(
        normalizeLayoutToFloorFileFrame(layout, propertyId)
      );
    }
  });

  it('agrees on orphaned placements, a y == 0 placement and unclassifiable ones', () => {
    const layout = leTopHouseLayout();
    layout.orphanedPlacements = [
      { originalFloorId: 'floor_2', placement: placement('orph', 5.300333, 1788970984000, 'floor_2') },
      // originalFloorId must win when the two disagree ("whole" is not in the shift table).
      { originalFloorId: 'floor_2', placement: placement('renamed', 5.300333, 1788970984000, 'whole') },
      // Blank originalFloorId: resolved against the placement's own floorId.
      { originalFloorId: '', placement: placement('orph2', 8.281332, 1788970984000, 'floor_3') },
      // No floor at all on a shifted property: held back as unresolved.
      { originalFloorId: '', placement: placement('lost', 8.281332, 1788970984000, '') },
    ];
    // Post-cutover on a B75 floor, but at the floor-root plane: exempt on both sides.
    layout.floors[1].placements.push(placement('zero', 0, 1788970984000));
    const undated = placement('nodate', 8.281332, 0);
    delete (undated as { createdAtEpochMs?: number }).createdAtEpochMs;
    layout.floors[1].placements.push(undated);
    expect(script.normalizeLayoutToFloorFileFrame(layout, LE_TOP_HOUSE)).toEqual(
      normalizeLayoutToFloorFileFrame(layout, LE_TOP_HOUSE)
    );
  });
});

describe('planLayoutDoc', () => {
  it('rewrites a legacy Le Top House doc: converted layoutJson plus the top-level marker', () => {
    const plan = script.planLayoutDoc(firestoreDoc(leTopHouseLayout()), LE_TOP_HOUSE);

    expect(plan.action).toBe('write');
    expect(plan.convertedCount).toBe(2);
    expect(plan.rows.map((r) => [r.placementId, r.yBefore, r.yAfter, r.changed])).toEqual([
      ['6f76df44', 7.081001, 7.081001, false],
      ['d7b9894e', 8.281332, 7.080999, true],
      ['2eb25924', 8.281334, 7.081001, true],
    ]);

    const data = plan.data!;
    expect(data.placementFrame).toBe(FLOOR_FILE_FRAME);
    // The other top-level fields survive: this is one set() of the whole document.
    expect(data.propertyId).toBe(LE_TOP_HOUSE);
    expect(data.updatedAtEpochMs).toBe(1788970996248);
    const written = JSON.parse(data.layoutJson as string);
    expect(written.placementFrame).toBe(FLOOR_FILE_FRAME);
    expect(written.schemaVersion).toBe(FLOOR_FILE_SCHEMA_VERSION);
    expect(written.propertyAssetVersion).toBe(1);
    expect(written.floors[1].placements.map((p: { localTransform: { position: { y: number } } }) => p.localTransform.position.y)).toEqual([
      7.081001, 7.080999, 7.081001,
    ]);
  });

  it('stamps a legacy doc with nothing to convert, so every doc ends up marked', () => {
    const plan = script.planLayoutDoc(firestoreDoc(villaHasenLayout()), VILLA_HASEN);
    expect(plan.action).toBe('write');
    expect(plan.convertedCount).toBe(0);
    expect(plan.rows.every((r) => !r.changed)).toBe(true);
    expect(JSON.parse(plan.data!.layoutJson as string).placementFrame).toBe(FLOOR_FILE_FRAME);
  });

  it('is idempotent: its own output plans as a skip', () => {
    const first = script.planLayoutDoc(firestoreDoc(leTopHouseLayout()), LE_TOP_HOUSE);
    const second = script.planLayoutDoc(first.data!, LE_TOP_HOUSE);
    expect(second.action).toBe('skip');
    expect(second.data).toBeUndefined();
  });

  it('refuses rather than stamps a doc holding a placement it cannot classify', () => {
    const layout = leTopHouseLayout();
    const undated = placement('nodate', 8.281332, 0);
    delete (undated as { createdAtEpochMs?: number }).createdAtEpochMs;
    layout.floors[1].placements.push(undated);
    const plan = script.planLayoutDoc(firestoreDoc(layout), LE_TOP_HOUSE);
    expect(plan.action).toBe('refuse');
    expect(plan.reason).toContain('nodate');
    expect(plan.reason).toContain('floor_3');
    expect(plan.data).toBeUndefined();
  });

  it('refuses a doc holding a floorless orphan on a shifted property rather than dropping it', () => {
    // The normalizer holds such a placement OUT of its stamped document; writing that document
    // back would delete the customer's item from their layout.
    const layout = leTopHouseLayout();
    layout.orphanedPlacements = [
      { originalFloorId: '', placement: placement('lost', 8.281332, 1788970984000, '') },
    ];
    const plan = script.planLayoutDoc(firestoreDoc(layout), LE_TOP_HOUSE);
    expect(plan.action).toBe('refuse');
    expect(plan.reason).toContain('lost');
    expect(plan.data).toBeUndefined();
  });

  it('refuses a document whose layoutJson is missing or corrupt, and never throws', () => {
    expect(script.planLayoutDoc({ propertyId: 'p' }, 'p').action).toBe('refuse');
    expect(script.planLayoutDoc({ layoutJson: '{"floors":[' }, 'p').action).toBe('refuse');
    expect(script.planLayoutDoc({ layoutJson: '[]' }, 'p').action).toBe('refuse');
    expect(script.planLayoutDoc({ layoutJson: '{"floors":[{"floorId":"f","placements":3}]}' }, 'p').action).toBe(
      'refuse'
    );
  });
});

describe('parseLayoutPath', () => {
  it('accepts only users/{uid}/propertyLayouts/{propertyId}', () => {
    expect(script.parseLayoutPath(`users/XYOh/propertyLayouts/${LE_TOP_HOUSE}`)).toEqual({
      uid: 'XYOh',
      propertyId: LE_TOP_HOUSE,
    });
    // A collection-group query matches any collection of that name, at any depth.
    expect(script.parseLayoutPath('archive/x/propertyLayouts/p1')).toBeNull();
    expect(script.parseLayoutPath('users/u/other/o/propertyLayouts/p1')).toBeNull();
  });
});
