import { describe, it, expect } from 'vitest';
import {
  FLOOR_FILE_FRAME,
  FLOOR_FILE_SCHEMA_VERSION,
  LEGACY_B75_CUTOVER_EPOCH_MS,
  LEGACY_B75_SHIFT_BY_FLOOR,
  legacyB75Shift,
  normalizeLayoutToFloorFileFrame,
  type NormalizableLayout,
} from '@/lib/layoutFrame';

/**
 * B82. Pins the web half of the saved-placement frame contract. **Android's `LayoutFrame.kt` is the
 * other half and there is no build-time link between them** -- the two test suites pin the SAME
 * literal fixtures below, which is the whole link (the `passwordPolicy.ts` arrangement).
 *
 * The fixtures are production's own placements, measured 2026-09-26:
 * - Le Top House floor_3: a cabin chair saved BEFORE B75 shipped (already in the floor file's frame)
 *   and a stool + desk saved AFTER it (in B75's frame, 1.200333 higher than the deck they sit on).
 * - Villa Hasen floor_1: B75 never fired on that floor, so nothing there may move.
 */

const LE_TOP_HOUSE = 'nxgNe4jtnKj8TmQA9r1o';
const VILLA_HASEN = 'faquGAMpwTg9C8LnfQCE';

function placement(placementId: string, y: number, createdAtEpochMs: number, floorId = 'floor_3') {
  return {
    placementId,
    furnitureId: `f-${placementId}`,
    floorId,
    localTransform: {
      position: { x: -6, y, z: 3.25 },
      rotationEulerDeg: { x: 0, y: 90, z: 0 },
      scale: { x: 1, y: 1, z: 1 },
    },
    createdAtEpochMs,
    updatedAtEpochMs: createdAtEpochMs,
  };
}

/** The production Le Top House layout's shape: three floors, furniture on floor_3 only. */
function leTopHouseLegacyDoc() {
  return {
    schemaVersion: 1,
    layoutId: `XYOh::${LE_TOP_HOUSE}`,
    propertyId: LE_TOP_HOUSE,
    propertyAssetVersion: 1,
    lastActiveFloorId: 'floor_3',
    createdAtEpochMs: 1787465460000,
    updatedAtEpochMs: 1788970996248,
    floors: [
      { floorId: 'floor_1', updatedAtEpochMs: 1, placements: [] },
      { floorId: 'floor_2', updatedAtEpochMs: 1, placements: [] },
      {
        floorId: 'floor_3',
        updatedAtEpochMs: 1788970996248,
        placements: [
          // 2026-09-04T20:01:09Z -- pre-cutover cabin chair
          placement('6f76df44', 7.081001, 1788552069000),
          // 2026-09-09T16:23:04Z -- post-cutover bar stool
          placement('d7b9894e', 8.281332, 1788970984000),
          // 2026-09-09T16:23:07Z -- post-cutover adjustable desk
          placement('2eb25924', 8.281334, 1788970987000),
        ],
      },
    ],
    orphanedPlacements: [] as Array<{
      originalFloorId: string;
      placement: ReturnType<typeof placement>;
      reason: string;
    }>,
  };
}

const ys = (doc: NormalizableLayout, floorId = 'floor_3') =>
  doc.floors.find((f) => f.floorId === floorId)!.placements.map((p) => p.localTransform.position.y);

describe('layoutFrame constants (mirrored by value in Android LayoutFrame.kt)', () => {
  it('pins the marker, the schema version and the cutover by value', () => {
    expect(FLOOR_FILE_FRAME).toBe('floor-file');
    expect(FLOOR_FILE_SCHEMA_VERSION).toBe(2);
    // a301f40's commit time, 2026-09-09T15:12:10Z. Deliberately a literal, not Date.parse.
    expect(LEGACY_B75_CUTOVER_EPOCH_MS).toBe(1788966730000);
    expect(new Date(LEGACY_B75_CUTOVER_EPOCH_MS).toISOString()).toBe('2026-09-09T15:12:10.000Z');
  });

  it('freezes the legacy shift table to exactly the floors B75 fired on in production', () => {
    // Measured from the floor files uploaded 2026-09-01Z, which predate every saved placement.
    // A frozen table, never re-derived from the live GLB: a re-export can change the live asset.
    expect(LEGACY_B75_SHIFT_BY_FLOOR).toEqual({
      nxgNe4jtnKj8TmQA9r1o: { floor_1: 1.200333, floor_2: 1.200333, floor_3: 1.200333 },
    });
    expect(Object.isFrozen(LEGACY_B75_SHIFT_BY_FLOOR)).toBe(true);
    expect(Object.isFrozen(LEGACY_B75_SHIFT_BY_FLOOR[LE_TOP_HOUSE])).toBe(true);
  });

  it('gives shift 0 for any (property, floor) pair not in the table', () => {
    expect(legacyB75Shift(LE_TOP_HOUSE, 'floor_3')).toBe(1.200333);
    expect(legacyB75Shift(LE_TOP_HOUSE, 'whole')).toBe(0);
    expect(legacyB75Shift(VILLA_HASEN, 'floor_1')).toBe(0);
    // A prototype key must not read as a table entry.
    expect(legacyB75Shift('constructor', 'floor_1')).toBe(0);
    expect(legacyB75Shift(LE_TOP_HOUSE, 'toString')).toBe(0);
  });

  it('cannot tell (null) for a blank floor on a property B75 shifted, as Kotlin legacyB75ShiftFor', () => {
    // Which floor it was on is the whole question there; on any other property the answer is 0.
    expect(legacyB75Shift(LE_TOP_HOUSE, '')).toBeNull();
    expect(legacyB75Shift(LE_TOP_HOUSE, '  ')).toBeNull();
    expect(legacyB75Shift(VILLA_HASEN, '')).toBe(0);
  });
});

describe('normalizeLayoutToFloorFileFrame', () => {
  it('converts the production Le Top House trio: 7.081001 / 7.080999 / 7.081001', () => {
    const result = normalizeLayoutToFloorFileFrame(leTopHouseLegacyDoc(), LE_TOP_HOUSE);

    expect(result.convertedCount).toBe(2);
    expect(result.unresolved).toEqual([]);
    expect(result.unresolvedFloorIds).toEqual([]);
    // Exact, not close-to: the arithmetic is Float32 like Kotlin's, so both platforms agree on the
    // stored value to the bit, and the value is written back in its shortest decimal form.
    expect(ys(result.document)).toEqual([7.081001, 7.080999, 7.081001]);
  });

  it('stamps the result floor-file / schemaVersion 2 and leaves every other field alone', () => {
    const before = leTopHouseLegacyDoc();
    const { document } = normalizeLayoutToFloorFileFrame(before, LE_TOP_HOUSE);

    expect(document.placementFrame).toBe(FLOOR_FILE_FRAME);
    expect(document.schemaVersion).toBe(2);
    expect(document.layoutId).toBe(before.layoutId);
    expect(document.propertyAssetVersion).toBe(1);
    expect(document.updatedAtEpochMs).toBe(before.updatedAtEpochMs);
    const stool = document.floors[2].placements[1];
    expect(stool.localTransform.position.x).toBe(-6);
    expect(stool.localTransform.position.z).toBe(3.25);
    expect(stool.localTransform.rotationEulerDeg.y).toBe(90);
    expect(stool.createdAtEpochMs).toBe(1788970984000);
    expect(stool.furnitureId).toBe('f-d7b9894e');
  });

  it('never mutates its input', () => {
    const before = leTopHouseLegacyDoc();
    const snapshot = JSON.parse(JSON.stringify(before));
    normalizeLayoutToFloorFileFrame(before, LE_TOP_HOUSE);
    expect(before).toEqual(snapshot);
  });

  it('is idempotent: normalizing twice equals normalizing once', () => {
    const once = normalizeLayoutToFloorFileFrame(leTopHouseLegacyDoc(), LE_TOP_HOUSE).document;
    const twice = normalizeLayoutToFloorFileFrame(once, LE_TOP_HOUSE);
    expect(twice.convertedCount).toBe(0);
    expect(twice.document).toEqual(once);
  });

  it('never touches a floor-file doc, even with post-cutover placements on a table floor', () => {
    const doc = { ...leTopHouseLegacyDoc(), schemaVersion: 2, placementFrame: 'floor-file' };
    const result = normalizeLayoutToFloorFileFrame(doc, LE_TOP_HOUSE);
    expect(result.convertedCount).toBe(0);
    expect(ys(result.document)).toEqual([7.081001, 8.281332, 8.281334]);
  });

  it('treats any marker other than floor-file as legacy', () => {
    const doc = { ...leTopHouseLegacyDoc(), placementFrame: 'legacy' };
    expect(normalizeLayoutToFloorFileFrame(doc, LE_TOP_HOUSE).convertedCount).toBe(2);
  });

  it('leaves a post-cutover placement at y == 0 alone: that is the floor root, not a mesh hit', () => {
    const doc = leTopHouseLegacyDoc();
    doc.floors[2].placements = [placement('zero', 0, 1788970984000)];
    const result = normalizeLayoutToFloorFileFrame(doc, LE_TOP_HOUSE);
    expect(result.convertedCount).toBe(0);
    expect(ys(result.document)).toEqual([0]);
  });

  it('converts a post-cutover placement at exactly the cutover instant (>=, not >)', () => {
    const doc = leTopHouseLegacyDoc();
    doc.floors[2].placements = [placement('edge', 8.281332, LEGACY_B75_CUTOVER_EPOCH_MS)];
    expect(ys(normalizeLayoutToFloorFileFrame(doc, LE_TOP_HOUSE).document)).toEqual([7.080999]);
  });

  it('leaves the Villa Hasen pair untouched: 0.6500008 / 0.6411', () => {
    const doc = {
      schemaVersion: 1,
      layoutId: `vnS7::${VILLA_HASEN}`,
      propertyId: VILLA_HASEN,
      lastActiveFloorId: 'floor_1',
      floors: [
        {
          floorId: 'floor_1',
          placements: [
            // 2026-08-22T10:57Z and 2026-08-08T12:20Z
            placement('41bb8831', 0.6500008, 1787396220000, 'floor_1'),
            placement('afa89a25', 0.6411, 1786191600000, 'floor_1'),
          ],
        },
        { floorId: 'floor_2', placements: [] },
      ],
    };
    const result = normalizeLayoutToFloorFileFrame(doc, VILLA_HASEN);
    expect(result.convertedCount).toBe(0);
    expect(ys(result.document, 'floor_1')).toEqual([0.6500008, 0.6411]);
    expect(result.document.placementFrame).toBe(FLOOR_FILE_FRAME);
  });

  it('leaves a post-cutover placement on a property the table does not name untouched', () => {
    const doc = {
      floors: [{ floorId: 'floor_1', placements: [placement('p', 0.65, 1788970984000, 'floor_1')] }],
    };
    expect(ys(normalizeLayoutToFloorFileFrame(doc, VILLA_HASEN).document, 'floor_1')).toEqual([0.65]);
  });

  it('converts an orphaned placement using its originalFloorId', () => {
    const doc = leTopHouseLegacyDoc();
    doc.orphanedPlacements = [
      {
        originalFloorId: 'floor_2',
        placement: placement('orph', 4.1 + 1.200333, 1788970984000, 'floor_2'),
        reason: 'floor removed',
      },
    ];
    const result = normalizeLayoutToFloorFileFrame(doc, LE_TOP_HOUSE);
    expect(result.convertedCount).toBe(3);
    expect(result.document.orphanedPlacements![0].placement.localTransform.position.y).toBe(4.1);
    expect(result.document.orphanedPlacements![0].reason).toBe('floor removed');
  });

  it('holds a candidate with no usable createdAtEpochMs OUT of the stamped doc, reported unresolved', () => {
    // Kotlin cannot decode such a placement at all; web reads untyped JSON, so it must refuse to
    // guess the frame rather than pick one. Kotlin's shape for an unresolved placement is kept: it
    // rides BESIDE the document, unconverted, so the stamp on the document is never a lie. A caller
    // then counts it (the preview) or refuses to persist (the one-off script).
    const doc = leTopHouseLegacyDoc();
    const bad = placement('nodate', 8.281332, 0);
    delete (bad as { createdAtEpochMs?: number }).createdAtEpochMs;
    doc.floors[2].placements.push(bad);

    const result = normalizeLayoutToFloorFileFrame(doc, LE_TOP_HOUSE);
    expect(result.unresolved).toEqual([{ floorId: 'floor_3', placement: bad, isOrphan: false }]);
    expect(result.unresolvedFloorIds).toEqual(['floor_3']);
    expect(result.document.placementFrame).toBe(FLOOR_FILE_FRAME);
    expect(result.document.schemaVersion).toBe(2);
    // The classifiable ones still convert; the unclassifiable one is not in the document at all.
    expect(ys(result.document)).toEqual([7.081001, 7.080999, 7.081001]);
    expect(result.unresolved[0].placement.localTransform.position.y).toBe(8.281332);
  });

  it('holds back a post-cutover placement on a blank floor of a shifted property', () => {
    const doc = leTopHouseLegacyDoc();
    doc.floors.push({ floorId: '', updatedAtEpochMs: 1, placements: [placement('nofloor', 8.281332, 1788970984000, '')] });

    const result = normalizeLayoutToFloorFileFrame(doc, LE_TOP_HOUSE);
    expect(result.unresolved.map((u) => [u.floorId, u.placement.placementId, u.isOrphan])).toEqual([
      ['', 'nofloor', false],
    ]);
    expect(result.document.floors[3].placements).toEqual([]);
    // A PRE-cutover placement on that blank floor could never have been shifted, so it stays.
    const early = leTopHouseLegacyDoc();
    early.floors.push({ floorId: '', updatedAtEpochMs: 1, placements: [placement('old', 7.081001, 1788552069000, '')] });
    expect(normalizeLayoutToFloorFileFrame(early, LE_TOP_HOUSE).unresolved).toEqual([]);
  });

  it('resolves an orphan by originalFloorId even when its own floorId names a different floor', () => {
    // The two fields only disagree when a floor was renamed or removed, and that is the case the
    // orphan list exists for. floor_2 is in the shift table and "whole" is not, so reading the wrong
    // field leaves the stool 1.2 m high instead of converting it.
    const doc = leTopHouseLegacyDoc();
    doc.orphanedPlacements = [
      { originalFloorId: 'floor_2', placement: placement('orph', 5.300333, 1788970984000, 'whole'), reason: 'x' },
    ];
    const result = normalizeLayoutToFloorFileFrame(doc, LE_TOP_HOUSE);
    expect(result.document.orphanedPlacements![0].placement.localTransform.position.y).toBe(4.1);
  });

  it('falls back to the placement floorId for an orphan whose originalFloorId is blank', () => {
    const doc = leTopHouseLegacyDoc();
    doc.orphanedPlacements = [
      { originalFloorId: '', placement: placement('orph', 8.281332, 1788970984000, 'floor_3'), reason: 'x' },
    ];
    const result = normalizeLayoutToFloorFileFrame(doc, LE_TOP_HOUSE);
    expect(result.unresolved).toEqual([]);
    expect(result.document.orphanedPlacements![0].placement.localTransform.position.y).toBe(7.080999);
  });

  it('holds back an orphan with no floor at all on a shifted property, flagged as an orphan', () => {
    const doc = leTopHouseLegacyDoc();
    const lost = placement('lost', 8.281332, 1788970984000, '');
    doc.orphanedPlacements = [{ originalFloorId: '', placement: lost, reason: 'x' }];

    const result = normalizeLayoutToFloorFileFrame(doc, LE_TOP_HOUSE);
    expect(result.unresolved).toEqual([{ floorId: '', placement: lost, isOrphan: true }]);
    expect(result.unresolvedFloorIds).toEqual(['']);
    expect(result.document.orphanedPlacements).toEqual([]);
  });

  it('does not need a timestamp for a placement that could never be a candidate', () => {
    const doc = {
      floors: [
        {
          floorId: 'floor_1',
          placements: [{ placementId: 'a', localTransform: { position: { x: 0, y: 0.65, z: 0 } } }],
        },
      ],
    };
    const result = normalizeLayoutToFloorFileFrame(doc, VILLA_HASEN);
    expect(result.unresolved).toEqual([]);
    expect(result.document.placementFrame).toBe(FLOOR_FILE_FRAME);
  });
});
