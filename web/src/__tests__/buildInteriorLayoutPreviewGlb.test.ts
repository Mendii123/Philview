import { describe, it, expect } from 'vitest';
import { Document, WebIO } from '@gltf-transform/core';
import {
  buildInteriorLayoutPreviewGlb,
  type PreviewFloorInput,
} from '@/lib/buildInteriorLayoutPreviewGlb';
import type { FurniturePlacement } from '@/lib/interiorLayoutPreview';

/**
 * C32. Uses REAL `@gltf-transform` on tiny synthetic GLBs rather than mocking the
 * library -- the thing worth proving is that `mergeDocuments` + the wrapper-node
 * technique actually produces a scene with the right node count and the right
 * transform, which a mock of the library could not tell us. Same approach as
 * `normalizePropertyModel.test.ts`'s `glbWithMetallic` helper.
 */

/** One triangle whose lowest point is at `minY` (0 by default, i.e. its base is at its pivot). */
async function tinyGlb(nodeName: string, minY = 0): Promise<Uint8Array> {
  const document = new Document();
  const buffer = document.createBuffer();
  const position = document
    .createAccessor()
    .setType('VEC3')
    .setArray(new Float32Array([0, minY, 0, 1, minY, 0, 0, minY + 1, 0]))
    .setBuffer(buffer);
  const primitive = document.createPrimitive().setAttribute('POSITION', position);
  const mesh = document.createMesh(nodeName).addPrimitive(primitive);
  const node = document.createNode(nodeName).setMesh(mesh);
  document.createScene('scene').addChild(node);
  return new WebIO().writeBinary(document);
}

function placement(
  placementId: string,
  furnitureId: string,
  overrides: Partial<FurniturePlacement['localTransform']> = {}
): FurniturePlacement {
  return {
    placementId,
    furnitureId,
    floorId: 'floor_1',
    localTransform: {
      position: { x: 0, y: 0, z: 0 },
      rotationEulerDeg: { x: 0, y: 0, z: 0 },
      scale: { x: 1, y: 1, z: 1 },
      ...overrides,
    },
  };
}

/** A floor of an already-floor-file layout, unless the test says otherwise. */
function onFloor(
  placements: FurniturePlacement[],
  overrides: Partial<Omit<PreviewFloorInput, 'placements'>> = {}
): PreviewFloorInput {
  return { propertyId: 'p1', floorId: 'floor_1', placementFrame: 'floor-file', placements, ...overrides };
}

async function wrapperTranslation(glb: Uint8Array, placementId: string) {
  const merged = await new WebIO().readBinary(glb);
  const wrapper = merged
    .getRoot()
    .listScenes()[0]
    .listChildren()
    .find((n) => n.getName() === `placement-${placementId}`);
  return wrapper?.getTranslation();
}

describe('buildInteriorLayoutPreviewGlb', () => {
  it('merges a resolved placement into the base scene as one wrapper node', async () => {
    const baseGlb = await tinyGlb('floor');
    const chairGlb = await tinyGlb('chair');
    const fetchBytes = async (url: string) => (url === 'base' ? baseGlb : chairGlb);

    const result = await buildInteriorLayoutPreviewGlb(
      'base',
      onFloor([placement('p1', 'chair-1', { position: { x: 2, y: 0, z: 0 } })]),
      new Map([['chair-1', 'chair-url']]),
      fetchBytes
    );

    expect(result.resolvedCount).toBe(1);
    expect(result.unresolvedCount).toBe(0);

    const merged = await new WebIO().readBinary(result.glb);
    const scene = merged.getRoot().listScenes()[0];
    // The original floor node, plus one wrapper node carrying the chair.
    expect(scene.listChildren().map((n) => n.getName())).toEqual(['floor', 'placement-p1']);

    const wrapper = scene.listChildren().find((n) => n.getName() === 'placement-p1')!;
    // position.x = 2 in Unity space negates to -2 in AR/glTF space.
    expect(wrapper.getTranslation()).toEqual([-2, 0, 0]);
    expect(wrapper.listChildren().map((n) => n.getName())).toEqual(['chair']);
  });

  it('counts a placement whose furniture is missing from the catalog as unresolved, never throwing', async () => {
    const baseGlb = await tinyGlb('floor');
    const fetchBytes = async () => baseGlb;

    const result = await buildInteriorLayoutPreviewGlb(
      'base',
      onFloor([placement('p1', 'deleted-item')]),
      new Map(), // empty catalog map -- p1's furnitureId resolves to nothing
      fetchBytes
    );

    expect(result.resolvedCount).toBe(0);
    expect(result.unresolvedCount).toBe(1);
    const merged = await new WebIO().readBinary(result.glb);
    // Only the original floor node -- nothing was silently invented or dropped
    // without being counted (B35's shape).
    expect(merged.getRoot().listScenes()[0].listChildren()).toHaveLength(1);
  });

  it('counts a placement as unresolved when its model fails to fetch, and keeps going', async () => {
    const baseGlb = await tinyGlb('floor');
    const goodChair = await tinyGlb('chair');
    const fetchBytes = async (url: string) => {
      if (url === 'base') return baseGlb;
      if (url === 'broken-url') throw new Error('404');
      return goodChair;
    };

    const result = await buildInteriorLayoutPreviewGlb(
      'base',
      onFloor([placement('p1', 'broken-item'), placement('p2', 'good-item')]),
      new Map([
        ['broken-item', 'broken-url'],
        ['good-item', 'good-url'],
      ]),
      fetchBytes
    );

    expect(result.resolvedCount).toBe(1);
    expect(result.unresolvedCount).toBe(1);
  });

  it('never re-fetches the same furniture URL twice for duplicate placements', async () => {
    const baseGlb = await tinyGlb('floor');
    const chairGlb = await tinyGlb('chair');
    let fetchCount = 0;
    const fetchBytes = async (url: string) => {
      if (url === 'base') return baseGlb;
      fetchCount++;
      return chairGlb;
    };

    const result = await buildInteriorLayoutPreviewGlb(
      'base',
      onFloor([placement('p1', 'chair-1'), placement('p2', 'chair-1')]),
      new Map([['chair-1', 'chair-url']]),
      fetchBytes
    );

    expect(result.resolvedCount).toBe(2);
    expect(fetchCount).toBe(1);
  });

  it('throws when the base property model itself has no scene', async () => {
    const emptyDoc = new Document();
    const emptyGlb = await new WebIO().writeBinary(emptyDoc);

    await expect(
      buildInteriorLayoutPreviewGlb('base', onFloor([]), new Map(), async () => emptyGlb)
    ).rejects.toThrow(/no scene/i);
  });
});

/**
 * B82. The preview must show the layout where the customer's own editor shows it: placements in the
 * floor-file frame (legacy B75-frame ones converted on read) with each model's BASE on the saved y.
 * Production's Le Top House floor_3 is the fixture -- a stool saved after B75 shipped read 1.200333
 * above the deck, and a mid-pivot chair sank into it.
 */
describe('buildInteriorLayoutPreviewGlb -- B82 floor frame and seating', () => {
  const LE_TOP_HOUSE = 'nxgNe4jtnKj8TmQA9r1o';
  // 2026-09-09T16:23:04Z, after B75's cutover; 2026-09-04T20:01:09Z, before it.
  const POST_CUTOVER = 1788970984000;
  const PRE_CUTOVER = 1788552069000;

  const at = (placementId: string, y: number, createdAtEpochMs?: number): FurniturePlacement => ({
    ...placement(placementId, 'stool', { position: { x: -6, y, z: 3.25 } }),
    floorId: 'floor_3',
    ...(createdAtEpochMs === undefined ? {} : { createdAtEpochMs }),
  });

  async function build(floor: PreviewFloorInput, furnitureMinY = 0) {
    const baseGlb = await tinyGlb('floor');
    const stoolGlb = await tinyGlb('stool', furnitureMinY);
    return buildInteriorLayoutPreviewGlb(
      'base',
      floor,
      new Map([['stool', 'stool-url']]),
      async (url: string) => (url === 'base' ? baseGlb : stoolGlb)
    );
  }

  it('converts a legacy post-cutover placement on a B75 floor out of the B75 frame', async () => {
    const result = await build(
      onFloor([at('stool', 8.281332, POST_CUTOVER)], {
        propertyId: LE_TOP_HOUSE,
        floorId: 'floor_3',
        placementFrame: undefined,
      })
    );
    const t = await wrapperTranslation(result.glb, 'stool');
    expect(t![0]).toBe(6);
    expect(t![1]).toBeCloseTo(7.080999, 5);
    expect(t![2]).toBe(3.25);
  });

  it('leaves a floor-file layout alone, even on a B75 floor', async () => {
    const result = await build(
      onFloor([at('stool', 8.281332, POST_CUTOVER)], { propertyId: LE_TOP_HOUSE, floorId: 'floor_3' })
    );
    expect((await wrapperTranslation(result.glb, 'stool'))![1]).toBeCloseTo(8.281332, 5);
  });

  it('leaves a legacy placement saved before the cutover alone', async () => {
    const result = await build(
      onFloor([at('chair', 7.081001, PRE_CUTOVER)], {
        propertyId: LE_TOP_HOUSE,
        floorId: 'floor_3',
        placementFrame: undefined,
      })
    );
    expect((await wrapperTranslation(result.glb, 'chair'))![1]).toBeCloseTo(7.081001, 5);
  });

  it('seats a model on its base: a lowest point 0.5157 below the pivot lifts it by 0.5157', async () => {
    const result = await build(onFloor([at('chair', 7.081001, PRE_CUTOVER)]), -0.5157);
    expect((await wrapperTranslation(result.glb, 'chair'))![1]).toBeCloseTo(7.081001 + 0.5157, 5);
  });

  it('seats using the placement scale, since the base scales with the model', async () => {
    const scaled: FurniturePlacement = {
      ...at('chair', 1, PRE_CUTOVER),
      localTransform: {
        position: { x: 0, y: 1, z: 0 },
        rotationEulerDeg: { x: 0, y: 0, z: 0 },
        scale: { x: 2, y: 2, z: 2 },
      },
    };
    const result = await build(onFloor([scaled]), -0.5);
    expect((await wrapperTranslation(result.glb, 'chair'))![1]).toBeCloseTo(2, 5);
  });

  it('counts a placement whose frame cannot be classified as unresolved instead of guessing', async () => {
    // Legacy doc, B75 floor, y != 0, but no createdAtEpochMs: it is either on the deck or 1.2 above
    // it, and nothing says which. Rendering it would be a guess, so it is counted, never drawn.
    const result = await build(
      onFloor([at('undated', 8.281332), at('stool', 8.281332, POST_CUTOVER)], {
        propertyId: LE_TOP_HOUSE,
        floorId: 'floor_3',
        placementFrame: undefined,
      })
    );
    expect(result.resolvedCount).toBe(1);
    expect(result.unresolvedCount).toBe(1);
    expect(await wrapperTranslation(result.glb, 'undated')).toBeUndefined();
    expect((await wrapperTranslation(result.glb, 'stool'))![1]).toBeCloseTo(7.080999, 5);
  });
});
