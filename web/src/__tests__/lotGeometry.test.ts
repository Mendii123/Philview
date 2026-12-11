import { describe, it, expect } from 'vitest';
import {
  boundingBox,
  centroid,
  isPointInPolygon,
  lotLabel,
  pointsToSvg,
  toPlanPixels,
  formatLotArea,
} from '@/lib/lotGeometry';
import type { LotShape } from '@/lib/lotGeometry';

/**
 * Pure geometry for the estate lot map. Firestore-free on purpose — the whole reason this is
 * a separate module from `lots.ts` is that geometry is the part worth testing, and importing
 * anything that pulls in the Firebase client makes it unreachable from the unit suite
 * (`vitest.config.ts` is `environment: 'node'`, no jsdom). Same split as
 * `interiorLayoutPreview.ts` vs `interiorLayoutData.ts`.
 *
 * Shapes are stored **normalised 0..1** against the plan image rather than in pixels. That is
 * load-bearing twice over: the background is re-rendered at a tunable scale, so pixel
 * coordinates would silently break on a re-render; and Android has to consume the same shapes
 * with no DOM, so an SVG path string would not travel.
 */

const square: LotShape = {
  points: [
    [0.2, 0.2],
    [0.4, 0.2],
    [0.4, 0.4],
    [0.2, 0.4],
  ],
};

// A real parcel from the plan: trapezoidal, because lots along the estate's curved road lots
// are not rectangles. A bounding-box hit test would claim clicks that belong to a neighbour.
const trapezoid: LotShape = {
  points: [
    [0.10, 0.10],
    [0.30, 0.12],
    [0.28, 0.30],
    [0.12, 0.26],
  ],
};

describe('toPlanPixels', () => {
  it('scales normalised points to a given render size', () => {
    expect(toPlanPixels([0.5, 0.25], 1000, 800)).toEqual([500, 200]);
  });

  it('round-trips at any scale, which is the point of normalising', () => {
    const [x, y] = toPlanPixels([0.12345, 0.6789], 3573, 2526);
    expect(x / 3573).toBeCloseTo(0.12345, 5);
    expect(y / 2526).toBeCloseTo(0.6789, 5);
  });
});

describe('isPointInPolygon', () => {
  it('accepts a point well inside', () => {
    expect(isPointInPolygon([0.3, 0.3], square)).toBe(true);
  });

  it('rejects a point outside', () => {
    expect(isPointInPolygon([0.5, 0.5], square)).toBe(false);
  });

  it('rejects a point inside the bounding box but outside the parcel', () => {
    // The whole reason polygons are stored rather than boxes. This point sits in the
    // trapezoid's bbox corner but belongs to the neighbouring parcel.
    expect(isPointInPolygon([0.105, 0.295], trapezoid)).toBe(false);
    expect(isPointInPolygon([0.20, 0.20], trapezoid)).toBe(true);
  });

  it('is stable on a vertex and does not throw', () => {
    expect(() => isPointInPolygon([0.2, 0.2], square)).not.toThrow();
    expect(typeof isPointInPolygon([0.2, 0.2], square)).toBe('boolean');
  });

  it('returns false for a degenerate shape instead of throwing', () => {
    expect(isPointInPolygon([0.5, 0.5], { points: [] })).toBe(false);
    expect(isPointInPolygon([0.5, 0.5], { points: [[0.1, 0.1], [0.2, 0.2]] })).toBe(false);
  });
});

describe('boundingBox', () => {
  it('spans the polygon', () => {
    expect(boundingBox(trapezoid)).toEqual({ minX: 0.10, minY: 0.10, maxX: 0.30, maxY: 0.30 });
  });

  it('returns a zero box for an empty shape rather than Infinity', () => {
    // Infinity would propagate into a style attribute and blank the whole overlay.
    expect(boundingBox({ points: [] })).toEqual({ minX: 0, minY: 0, maxX: 0, maxY: 0 });
  });
});

describe('centroid', () => {
  it('finds the middle of a square', () => {
    const [cx, cy] = centroid(square);
    expect(cx).toBeCloseTo(0.3, 6);
    expect(cy).toBeCloseTo(0.3, 6);
  });

  it('returns the origin for an empty shape rather than NaN', () => {
    // NaN in a text x/y silently drops the label, which is exactly the failure the label
    // exists to prevent.
    expect(centroid({ points: [] })).toEqual([0, 0]);
  });
});

describe('pointsToSvg', () => {
  it('emits a percentage-space points attribute', () => {
    expect(pointsToSvg(square)).toBe('20,20 40,20 40,40 20,40');
  });

  it('emits an empty string for a degenerate shape, so the polygon renders nothing', () => {
    expect(pointsToSvg({ points: [] })).toBe('');
  });
});

describe('lotLabel', () => {
  it('names block and lot when the block is known', () => {
    expect(lotLabel({ block: 8, number: '9' })).toBe('Block 8, Lot 9');
  });

  it('falls back to the lot alone when the block is not yet confirmed', () => {
    // Held for every lot until PMDI supplied blocks 14/15/16/19 on 2026-09-13, and still the
    // contract for any lot added later without one. Showing
    // "Block null" or inventing one is worse than showing just the lot.
    expect(lotLabel({ block: null, number: '13' })).toBe('Lot 13');
  });

  it('keeps a suffixed lot number intact', () => {
    // The plan really does have 12-A .. 12-K, which is why `number` is a string.
    expect(lotLabel({ block: 9, number: '12-A' })).toBe('Block 9, Lot 12-A');
  });
});

describe('formatLotArea', () => {
  it('renders square metres', () => {
    expect(formatLotArea(216)).toBe('216 sqm');
  });

  it('renders an unknown area as a dash rather than "0 sqm"', () => {
    expect(formatLotArea(null)).toBe('—');
    expect(formatLotArea(0)).toBe('—');
  });
});
