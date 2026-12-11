/**
 * B82 -- which coordinate frame a saved furniture placement is in, and how to bring an older
 * layout into the one frame every reader now assumes.
 *
 * **The contract.** A saved placement's `localTransform.position` is in the FLOOR FILE's own glTF
 * frame (the GLB the editor loaded for that floor), with X mirrored the way GLTFast mirrors it on
 * Unity import: `x_U = -x_F`, `y_U = y_F`, `z_U = z_F`. A layout written under this contract says
 * so: `placementFrame: "floor-file"` and `schemaVersion: 2` inside `layoutJson` (Android also
 * writes `placementFrame` as a top-level Firestore field beside it). **A missing marker means
 * LEGACY** -- old builds decode with `ignoreUnknownKeys` / `JsonUtility` and drop the field, so its
 * absence always means "last written by a build that predates the contract".
 *
 * **Why legacy needs converting at all.** B75 (a301f40) lifted a floor model whose lowest point
 * sat more than 0.75 below its origin by shifting the model inside the floor root, so every
 * placement the Unity editor created from then on was saved that much higher than the surface it
 * sat on. In production that fired on exactly one property's floor files -- Le Top House, by
 * 1.200333 -- and the fix moves the shift out of the saved frame. Placements created before B75
 * shipped were already in the floor-file frame, and dragging never changes a placement's frame,
 * so a placement's CREATION time decides which frame it is in.
 *
 * **The shift is FROZEN here, never re-derived from the live GLB.** A re-upload can move an
 * asset's lowest point (B68 re-uploaded all 22 property models once already), and a shift read
 * from the current file would then silently re-float or sink the stool and desk with nothing
 * recording why. The table below was measured from the floor files uploaded 2026-09-01Z, which
 * predate every saved placement; a full production survey found B75 fired on no other floor.
 *
 * **Mirrored on Android** in `util/LayoutFrame.kt`, and copied into
 * `scripts/fix-b82-layout-frame.js` (the one-off production rewrite). No build-time link on
 * either side: both test suites pin the same literal production fixtures, and
 * `fixB82LayoutFrameScript.test.ts` pins the script against this file. Change one, change all
 * three in the same pass.
 *
 * Pure and Firestore-free so it runs under the unit suite's `node` environment.
 */

/** The marker value a layout written under the floor-file contract carries. */
export const FLOOR_FILE_FRAME = 'floor-file';

/** The `schemaVersion` stamped alongside the marker. */
export const FLOOR_FILE_SCHEMA_VERSION = 2;

/** a301f40's commit time, 2026-09-09T15:12:10Z: the first build whose saves carry B75's shift. */
export const LEGACY_B75_CUTOVER_EPOCH_MS = 1788966730000;

/**
 * `propertyId -> floorId -> shift` for every floor B75 ever fired on in production. A pair that
 * is not listed has shift 0, i.e. its legacy placements were already in the floor-file frame.
 */
export const LEGACY_B75_SHIFT_BY_FLOOR: Readonly<Record<string, Readonly<Record<string, number>>>> =
  Object.freeze({
    // Le Top House. floor_1..3.glb all share one frame whose lowest point (the pool bottom) is at
    // y = -1.200333, so B75 lifted all three by the same amount.
    nxgNe4jtnKj8TmQA9r1o: Object.freeze({ floor_1: 1.200333, floor_2: 1.200333, floor_3: 1.200333 }),
  });

/**
 * The frozen legacy B75 shift for one floor: the table's value, 0 for any pair the table does not
 * name, and `null` -- "cannot tell" -- only for a floorless placement on a property whose floors
 * were shifted, since which floor it was on is the whole question. Kotlin's `legacyB75ShiftFor`.
 */
export function legacyB75Shift(propertyId: string, floorId: string): number | null {
  // hasOwnProperty, not `in` / plain indexing: a floor id like "toString" must not read an
  // inherited Object.prototype member as a table entry.
  if (!Object.prototype.hasOwnProperty.call(LEGACY_B75_SHIFT_BY_FLOOR, propertyId)) return 0;
  if (floorId.trim() === '') return null;
  const byFloor = LEGACY_B75_SHIFT_BY_FLOOR[propertyId];
  if (!Object.prototype.hasOwnProperty.call(byFloor, floorId)) return 0;
  return byFloor[floorId];
}

/** The fields of a placement normalization reads. Everything else passes through untouched. */
export type FramePlacement = {
  placementId: string;
  floorId?: string;
  createdAtEpochMs?: number;
  localTransform: { position: { y: number } };
};

/** The fields of a layout document normalization reads. Everything else passes through untouched. */
export type NormalizableLayout = {
  schemaVersion?: number;
  placementFrame?: string;
  floors: Array<{ floorId: string; placements: FramePlacement[] }>;
  orphanedPlacements?: Array<{ originalFloorId: string; placement: FramePlacement }>;
};

/** A placement whose conversion could not be decided. Carried beside the document, never inside it. */
export type UnresolvedFramePlacement<P extends FramePlacement = FramePlacement> = {
  floorId: string;
  placement: P;
  isOrphan: boolean;
};

export type LayoutFrameNormalization<T extends NormalizableLayout> = {
  /** Every placement in it is in the floor-file frame, and (when legacy) it is stamped to say so. */
  document: T & { schemaVersion?: number; placementFrame?: string };
  /** Placements moved from the B75 frame into the floor-file frame. */
  convertedCount: number;
  /**
   * Placements that may be in B75's frame but whose shift cannot be decided, held OUT of
   * [document], unconverted, so the stamp on it is never a lie -- Kotlin's shape. Two causes: a
   * floorless placement on a shifted property (Kotlin has it too), and one with no usable
   * `createdAtEpochMs` (Kotlin cannot decode that at all -- the field is a required `Long` there --
   * but web reads untyped JSON). A caller counts them (the preview) or refuses to persist the
   * document (the one-off script), since persisting it would drop them.
   */
  unresolved: UnresolvedFramePlacement<T['floors'][number]['placements'][number]>[];
  /** The floors those placements are on (orphans report the floor they were resolved against). */
  unresolvedFloorIds: string[];
};

/**
 * `y - shift` computed the way Kotlin's `Float` arithmetic computes it, then written back in the
 * shortest decimal that round-trips to that same Float32. Both editors store Float32, so this makes
 * the web result bit-identical to Android's (8.281332 - 1.200333 -> 7.080999, not 7.08099889...)
 * and keeps a rewritten `layoutJson` reading like one Android wrote.
 */
function subtractAsFloat32(y: number, shift: number): number {
  const exact = Math.fround(Math.fround(y) - Math.fround(shift));
  for (let digits = 1; digits <= 9; digits++) {
    const candidate = Number(exact.toPrecision(digits));
    if (Math.fround(candidate) === exact) return candidate;
  }
  return exact;
}

/**
 * Brings a layout into the floor-file frame. A doc already marked `floor-file` is returned as-is.
 * For a legacy doc, a placement created at or after [LEGACY_B75_CUTOVER_EPOCH_MS], whose `y != 0`,
 * on a `(propertyId, floorId)` in [LEGACY_B75_SHIFT_BY_FLOOR] gets `y -= shift`. Orphaned
 * placements use their `originalFloorId`, falling back to the placement's own `floorId` when that
 * is blank. A placement whose shift cannot be decided is held out -- see
 * [LayoutFrameNormalization.unresolved].
 *
 * `y == 0` is exempt whatever the date: it is the editor's floor-root plane, not a mesh hit, so
 * B75 never shifted it.
 *
 * Idempotent because the result is always stamped: a second call sees `floor-file` and does
 * nothing. Never mutates its input.
 *
 * `propertyId` is the `propertyLayouts/{propertyId}` document id, passed explicitly rather than read
 * from the JSON so a doc whose inner `propertyId` is missing still classifies correctly.
 */
export function normalizeLayoutToFloorFileFrame<T extends NormalizableLayout>(
  doc: T,
  propertyId: string
): LayoutFrameNormalization<T> {
  if (doc.placementFrame === FLOOR_FILE_FRAME) {
    return { document: doc, convertedCount: 0, unresolved: [], unresolvedFloorIds: [] };
  }

  type P = T['floors'][number]['placements'][number];
  let convertedCount = 0;
  const unresolved: UnresolvedFramePlacement<P>[] = [];

  /** The placement in the floor-file frame, or null when it had to be held back as unresolved. */
  const toFloorFileFrame = (placement: P, floorId: string, isOrphan: boolean): P | null => {
    const y = placement.localTransform?.position?.y;
    if (typeof y !== 'number' || !Number.isFinite(y) || y === 0) return placement;
    const createdAt = placement.createdAtEpochMs;
    const hasCreatedAt = typeof createdAt === 'number' && Number.isFinite(createdAt);
    if (hasCreatedAt && createdAt < LEGACY_B75_CUTOVER_EPOCH_MS) return placement;

    const shift = legacyB75Shift(propertyId, floorId);
    if (shift === 0) return placement;
    // Either which floor it is on, or when it was made, is unknown -- and it matters here.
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
    const floorId = orphan.originalFloorId.trim() !== '' ? orphan.originalFloorId : orphan.placement.floorId ?? '';
    const converted = toFloorFileFrame(orphan.placement as P, floorId, true);
    return converted ? [{ ...orphan, placement: converted }] : [];
  });

  const document = {
    ...doc,
    floors,
    ...(orphanedPlacements ? { orphanedPlacements } : {}),
    schemaVersion: FLOOR_FILE_SCHEMA_VERSION,
    placementFrame: FLOOR_FILE_FRAME,
  } as LayoutFrameNormalization<T>['document'];

  const unresolvedFloorIds = [...new Set(unresolved.map((u) => u.floorId))];
  return { document, convertedCount, unresolved, unresolvedFloorIds };
}
