import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('@/lib/firebaseClient', () => ({ db: {}, auth: { currentUser: null } }));

const getDoc = vi.fn();
const getDocs = vi.fn();

vi.mock('firebase/firestore', () => ({
  doc: vi.fn(() => ({})),
  collection: vi.fn(() => ({})),
  getDoc: (...args: unknown[]) => getDoc(...args),
  getDocs: (...args: unknown[]) => getDocs(...args),
}));

import {
  fetchPropertyLayoutDocument,
  fetchPropertyFloorModelUrl,
  fetchFurnitureModelUrlMap,
} from '@/lib/interiorLayoutData';

beforeEach(() => {
  getDoc.mockReset();
  getDocs.mockReset();
});

describe('fetchPropertyLayoutDocument', () => {
  it('returns null for a customer with no saved layout, rather than throwing', async () => {
    getDoc.mockResolvedValue({ exists: () => false });

    expect(await fetchPropertyLayoutDocument('u1', 'p1')).toBeNull();
  });

  it('returns null when the stored document has no floors array (malformed, not absent)', async () => {
    getDoc.mockResolvedValue({ exists: () => true, id: 'p1', data: () => ({ layoutId: 'l1' }) });

    expect(await fetchPropertyLayoutDocument('u1', 'p1')).toBeNull();
  });

  /**
   * **This is the shape Android actually writes, and getting it wrong broke C32 in production.**
   * `FirestoreLayoutStore.kt:62` stores the whole layout as a SERIALIZED STRING under `layoutJson`;
   * the document has no `floors` field at all. Until 2026-09-16 both the reader and this test used
   * a flat shape, so the test passed against a mock of an assumption while every real customer's
   * layout read as absent. **Keep this fixture byte-shaped like the Kotlin writer.**
   */
  it('parses the real Android shape: a serialized layoutJson string', async () => {
    const layout = {
      layoutId: 'u1::p1',
      propertyId: 'p1',
      lastActiveFloorId: 'floor_3',
      floors: [
        { floorId: 'floor_1', placements: [] },
        {
          floorId: 'floor_3',
          placements: [
            {
              placementId: 'abc',
              furnitureId: 'pv-bar-stool',
              floorId: 'floor_3',
              localTransform: {
                position: { x: -6, y: 8.28, z: 3.25 },
                rotationEulerDeg: { x: 0, y: 0, z: 0 },
                scale: { x: 1, y: 1, z: 1 },
              },
            },
          ],
        },
      ],
    };
    getDoc.mockResolvedValue({
      exists: () => true,
      id: 'p1',
      data: () => ({
        layoutJson: JSON.stringify(layout),
        propertyId: 'p1',
        updatedAtEpochMs: 1788970996248,
      }),
    });

    const result = await fetchPropertyLayoutDocument('u1', 'p1');
    expect(result?.lastActiveFloorId).toBe('floor_3');
    expect(result?.floors).toHaveLength(2);
    expect(result?.floors[1].placements[0].furnitureId).toBe('pv-bar-stool');
    // A legacy (pre-B82) write carries no marker, and must not be given one by the reader.
    expect(result?.placementFrame).toBeUndefined();
  });

  /**
   * B82: the preview decides whether to convert a placement from these three fields, so the reader
   * must hand them over untouched -- dropping the marker would re-convert a floor-file layout, and
   * dropping `createdAtEpochMs` would leave a legacy one unclassifiable.
   */
  it('carries schemaVersion, placementFrame and each placement createdAtEpochMs through', async () => {
    const layout = {
      schemaVersion: 2,
      placementFrame: 'floor-file',
      layoutId: 'u1::p1',
      propertyId: 'p1',
      lastActiveFloorId: 'floor_3',
      floors: [
        {
          floorId: 'floor_3',
          placements: [
            {
              placementId: 'abc',
              furnitureId: 'pv-bar-stool',
              floorId: 'floor_3',
              localTransform: {
                position: { x: -6, y: 7.080999, z: 3.25 },
                rotationEulerDeg: { x: 0, y: 0, z: 0 },
                scale: { x: 1, y: 1, z: 1 },
              },
              createdAtEpochMs: 1788970984000,
            },
          ],
        },
      ],
    };
    getDoc.mockResolvedValue({
      exists: () => true,
      id: 'p1',
      data: () => ({ layoutJson: JSON.stringify(layout), placementFrame: 'floor-file' }),
    });

    const result = await fetchPropertyLayoutDocument('u1', 'p1');
    expect(result?.schemaVersion).toBe(2);
    expect(result?.placementFrame).toBe('floor-file');
    expect(result?.floors[0].placements[0].createdAtEpochMs).toBe(1788970984000);
  });

  it('still accepts an inline-fields document, so a non-Android writer would not read as absent', () => {
    getDoc.mockResolvedValue({
      exists: () => true,
      id: 'p1',
      data: () => ({
        layoutId: 'l1',
        propertyId: 'p1',
        lastActiveFloorId: 'floor_1',
        floors: [{ floorId: 'floor_1', placements: [] }],
      }),
    });

    return expect(fetchPropertyLayoutDocument('u1', 'p1')).resolves.toEqual({
      layoutId: 'l1',
      propertyId: 'p1',
      lastActiveFloorId: 'floor_1',
      floors: [{ floorId: 'floor_1', placements: [] }],
    });
  });

  it('returns null rather than throwing when layoutJson is corrupt', async () => {
    // A corrupt layout must read as "nothing to preview", never as a crashed Approvals page.
    getDoc.mockResolvedValue({
      exists: () => true,
      id: 'p1',
      data: () => ({ layoutJson: '{"floors":[' }),
    });

    expect(await fetchPropertyLayoutDocument('u1', 'p1')).toBeNull();
  });

  it('returns null when layoutJson parses to something that is not an object', async () => {
    getDoc.mockResolvedValue({ exists: () => true, id: 'p1', data: () => ({ layoutJson: '[]' }) });

    expect(await fetchPropertyLayoutDocument('u1', 'p1')).toBeNull();
  });
});

describe('fetchPropertyFloorModelUrl', () => {
  it('prefers the named floor over "whole"', async () => {
    getDoc.mockResolvedValue({
      exists: () => true,
      data: () => ({ arModels: { floor_1: { url: 'floor-url' }, whole: { url: 'whole-url' } } }),
    });

    expect(await fetchPropertyFloorModelUrl('p1', 'floor_1')).toBe('floor-url');
  });

  /**
   * B82: a floor_N placement is saved in floor_N.glb's own frame. whole.glb is a different file in
   * a different frame (offset by up to ~5 units on six of the seven production properties), so
   * drawing floor_N furniture on it misplaces every item. No model beats a wrong one.
   */
  it('does NOT fall back to "whole" for a floor that has no model of its own', async () => {
    getDoc.mockResolvedValue({
      exists: () => true,
      data: () => ({ arModels: { whole: { url: 'whole-url' } } }),
    });

    expect(await fetchPropertyFloorModelUrl('p1', 'floor_2')).toBeUndefined();
  });

  it('serves "whole" for a layout saved on the whole-property floor itself', async () => {
    // A property with no floor_N models edits its whole.glb under floorId "whole" (mobile's
    // toFallbackPropertyModel), so there the whole model IS the floor file.
    getDoc.mockResolvedValue({
      exists: () => true,
      data: () => ({ arModels: { floor_1: { url: 'floor-url' }, whole: { url: 'whole-url' } } }),
    });

    expect(await fetchPropertyFloorModelUrl('p1', 'whole')).toBe('whole-url');
  });

  it('returns undefined rather than throwing when the property has no arModels at all', async () => {
    getDoc.mockResolvedValue({ exists: () => true, data: () => ({}) });

    expect(await fetchPropertyFloorModelUrl('p1', 'floor_1')).toBeUndefined();
  });
});

describe('fetchFurnitureModelUrlMap', () => {
  it('maps id to modelUrl, falling back to the legacy glbUrl field', async () => {
    getDocs.mockResolvedValue({
      docs: [
        { id: 'f1', data: () => ({ modelUrl: 'a.glb' }) },
        { id: 'f2', data: () => ({ glbUrl: 'b.glb' }) },
        { id: 'f3', data: () => ({}) },
      ],
    });

    const map = await fetchFurnitureModelUrlMap();
    expect(map.get('f1')).toBe('a.glb');
    expect(map.get('f2')).toBe('b.glb');
    expect(map.has('f3')).toBe(false);
  });
});
