import { describe, it, expect } from 'vitest';
import {
  toArSpaceTransform,
  yRotationQuaternion,
  selectPreviewFloor,
  defaultPreviewFloorId,
  floorLabel,
  type Transform3D,
  type PropertyLayoutDocument,
} from '@/lib/interiorLayoutPreview';

const identity: Transform3D = {
  position: { x: 0, y: 0, z: 0 },
  rotationEulerDeg: { x: 0, y: 0, z: 0 },
  scale: { x: 1, y: 1, z: 1 },
};

describe('toArSpaceTransform (mirrors mobile ArReplay.kt resolveArPlacementTransform)', () => {
  it('negates X on position, leaves Y and Z unchanged', () => {
    const t = toArSpaceTransform({ ...identity, position: { x: 2, y: 0.5, z: -3 } });
    expect(t.position).toEqual([-2, 0.5, -3]);
  });

  it('negates Y rotation', () => {
    const t = toArSpaceTransform({ ...identity, rotationEulerDeg: { x: 0, y: 90, z: 0 } });
    expect(t.rotationYDeg).toBe(-90);
  });

  it('reads only the X component of scale as the uniform factor', () => {
    const t = toArSpaceTransform({ ...identity, scale: { x: 2.5, y: 2.5, z: 2.5 } });
    expect(t.scale).toBe(2.5);
  });

  // The exact safety net mobile's version carries: a corrupt or zero scale must not
  // collapse the model to nothing, or negatively invert it.
  it('falls back to 1 for a non-finite or non-positive scale', () => {
    expect(toArSpaceTransform({ ...identity, scale: { x: 0, y: 0, z: 0 } }).scale).toBe(1);
    expect(toArSpaceTransform({ ...identity, scale: { x: -1, y: -1, z: -1 } }).scale).toBe(1);
    expect(toArSpaceTransform({ ...identity, scale: { x: NaN, y: NaN, z: NaN } }).scale).toBe(1);
  });

  it('an identity transform maps to an identity AR transform', () => {
    const t = toArSpaceTransform(identity);
    expect(t).toEqual({ position: [0, 0, 0], rotationYDeg: 0, scale: 1 });
  });

  /**
   * B82: the saved y is the SURFACE the item stands on (Unity seats the model's base there), not
   * where its pivot goes. A model whose pivot is mid-body -- the production cabin chair's lowest
   * point is 0.5157 below its origin -- rendered sunk into the deck by exactly that much.
   */
  it('seats the furniture on its base: a pivot above the base is lifted by -minY', () => {
    const t = toArSpaceTransform(
      { ...identity, position: { x: 7.75, y: 7.081001, z: 4.25 } },
      { furnitureMinY: -0.5157 }
    );
    expect(t.position[1]).toBeCloseTo(7.081001 + 0.5157, 9);
    // X is still mirrored and Z untouched: seating moves Y only.
    expect(t.position[0]).toBe(-7.75);
    expect(t.position[2]).toBe(4.25);
  });

  it('scales the seating offset with the placement scale, because the base scales too', () => {
    const t = toArSpaceTransform(
      { ...identity, position: { x: 0, y: 1, z: 0 }, scale: { x: 2, y: 2, z: 2 } },
      { furnitureMinY: -0.5 }
    );
    expect(t.position[1]).toBeCloseTo(2, 9);
  });

  it('lowers a model whose base sits above its pivot (the desk: minY +0.0003)', () => {
    const t = toArSpaceTransform({ ...identity, position: { x: 0, y: 7.081001, z: 0 } }, { furnitureMinY: 0.0003 });
    expect(t.position[1]).toBeCloseTo(7.081001 - 0.0003, 9);
  });

  it('adds no floor-elevation term: the floor file already carries storey height', () => {
    // A floor_3 placement at the deck (7.081 in the floor file) stays at 7.081 -- never 6.4 + 7.081.
    const t = toArSpaceTransform({ ...identity, position: { x: 0, y: 7.081, z: 0 } }, { furnitureMinY: 0 });
    expect(t.position[1]).toBe(7.081);
  });

  it('ignores a non-finite furnitureMinY (an empty model has no bounds) rather than emitting NaN', () => {
    const t = toArSpaceTransform(
      { ...identity, position: { x: 0, y: 3, z: 0 } },
      { furnitureMinY: Number.POSITIVE_INFINITY }
    );
    expect(t.position[1]).toBe(3);
  });
});

describe('yRotationQuaternion', () => {
  it('0 degrees is the identity quaternion', () => {
    const [x, y, z, w] = yRotationQuaternion(0);
    expect([x, y, z, w]).toEqual([0, 0, 0, 1]);
  });

  it('180 degrees has w = 0 and unit y', () => {
    const [x, y, z, w] = yRotationQuaternion(180);
    expect(x).toBeCloseTo(0);
    expect(y).toBeCloseTo(1);
    expect(z).toBeCloseTo(0);
    expect(w).toBeCloseTo(0);
  });

  it('360 degrees represents the identity rotation (quaternion double-cover: w = -1 is correct, not a bug)', () => {
    // A half-angle of 180 degrees genuinely gives cos(180) = -1. [0,0,0,-1] and
    // [0,0,0,1] represent the SAME rotation -- quaternions double-cover SO(3) -- so
    // this asserts rotation-equivalence (|w| = 1, x = y = z = 0) rather than a
    // specific sign, which would be asserting an arbitrary implementation detail.
    const [x, y, z, w] = yRotationQuaternion(360);
    expect(x).toBeCloseTo(0);
    expect(y).toBeCloseTo(0);
    expect(z).toBeCloseTo(0);
    expect(Math.abs(w)).toBeCloseTo(1);
  });

  it('90 and -90 degrees produce opposite-signed y components (opposite spin direction)', () => {
    const positive = yRotationQuaternion(90);
    const negative = yRotationQuaternion(-90);
    expect(positive[1]).toBeCloseTo(-negative[1]);
    expect(positive[1]).not.toBe(0);
  });
});

describe('selectPreviewFloor', () => {
  const doc: PropertyLayoutDocument = {
    layoutId: 'l1',
    propertyId: 'p1',
    lastActiveFloorId: 'floor_2',
    floors: [
      { floorId: 'floor_1', placements: [] },
      { floorId: 'floor_2', placements: [] },
    ],
  };

  it('picks the named floor when given one', () => {
    expect(selectPreviewFloor(doc, 'floor_1')?.floorId).toBe('floor_1');
  });

  it('falls back to lastActiveFloorId when no floor is named', () => {
    expect(selectPreviewFloor(doc)?.floorId).toBe('floor_2');
  });

  it('falls back to the first floor when lastActiveFloorId matches nothing', () => {
    const stale: PropertyLayoutDocument = { ...doc, lastActiveFloorId: 'floor_9' };
    expect(selectPreviewFloor(stale)?.floorId).toBe('floor_1');
  });

  it('returns undefined rather than throwing on an empty floors array', () => {
    expect(selectPreviewFloor({ ...doc, floors: [] })).toBeUndefined();
  });
});


describe('defaultPreviewFloorId', () => {
  const doc = (lastActiveFloorId: string, counts: Record<string, number>): PropertyLayoutDocument => ({
    layoutId: 'l',
    propertyId: 'p',
    lastActiveFloorId,
    floors: Object.entries(counts).map(([floorId, n]) => ({
      floorId,
      placements: Array.from({ length: n }, (_, i) => ({
        placementId: `${floorId}-${i}`,
        furnitureId: 'f',
        floorId,
        localTransform: {
          position: { x: 0, y: 0, z: 0 },
          rotationEulerDeg: { x: 0, y: 0, z: 0 },
          scale: { x: 1, y: 1, z: 1 },
        },
      })),
    })),
  });

  it('uses the customer last-active floor when it actually has furniture', () => {
    expect(defaultPreviewFloorId(doc('floor_3', { floor_1: 2, floor_3: 5 }))).toBe('floor_3');
  });

  /**
   * **The defect this whole helper exists for.** `lastActiveFloorId` records where the CUSTOMER
   * last had the editor open, which is often a floor they were only passing through. Landing the
   * Director there shows an empty room, and approving or rejecting on that is reviewing nothing.
   * The one real production layout on 2026-09-16 had exactly this shape: three floors, furniture
   * on floor_3 only.
   */
  it('skips an empty last-active floor and lands on the first furnished one', () => {
    expect(defaultPreviewFloorId(doc('floor_2', { floor_1: 0, floor_2: 0, floor_3: 3 }))).toBe(
      'floor_3'
    );
  });

  it('falls back to the last-active floor when nothing is furnished at all', () => {
    // An entirely empty layout should still render the building rather than nothing.
    expect(defaultPreviewFloorId(doc('floor_2', { floor_1: 0, floor_2: 0 }))).toBe('floor_2');
  });

  it('survives a last-active id that matches no floor', () => {
    expect(defaultPreviewFloorId(doc('floor_9', { floor_1: 0, floor_2: 4 }))).toBe('floor_2');
  });

  it('selectPreviewFloor honours an explicit floor, overriding the default', () => {
    const d = doc('floor_3', { floor_1: 0, floor_3: 2 });
    expect(selectPreviewFloor(d)?.floorId).toBe('floor_3');
    expect(selectPreviewFloor(d, 'floor_1')?.floorId).toBe('floor_1');
  });
});

describe('floorLabel', () => {
  it('renders an id a Director can read', () => {
    expect(floorLabel('floor_3')).toBe('Floor 3');
    expect(floorLabel('floor-2')).toBe('Floor 2');
    expect(floorLabel('floor1')).toBe('Floor 1');
  });

  it('passes an unrecognised id through rather than inventing a number', () => {
    expect(floorLabel('basement')).toBe('basement');
    expect(floorLabel('whole')).toBe('whole');
  });
});
