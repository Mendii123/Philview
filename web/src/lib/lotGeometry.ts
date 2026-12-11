/**
 * Pure geometry for the Malolos Heights Estate lot map. **No Firestore, no DOM.**
 *
 * Kept separate from `lots.ts` for the reason `interiorLayoutPreview.ts` is kept separate from
 * `interiorLayoutData.ts`: geometry is the part worth testing, and anything importing the
 * Firebase client is unreachable from the unit suite, which runs `environment: 'node'` with no
 * jsdom.
 *
 * **Shapes are normalised 0..1 against the plan image, never pixels.** Load-bearing twice:
 * `scripts/extract-lot-shapes.js` renders the background at a tunable scale, so pixel
 * coordinates would break silently on a re-render; and Android must consume the same shapes
 * with no DOM, so an SVG path string would not travel.
 */

import type { LotPlanBounds } from './lotPlanGeoref';

export type LotPoint = [x: number, y: number];

export type LotShape = {
  points: LotPoint[];
};

export type LotBounds = { minX: number; minY: number; maxX: number; maxY: number };

/**
 * Project a normalised plan point onto the Earth.
 *
 * The screen-space sibling of [toPlanPixels]: that one maps 0..1 onto a rendered box, this maps
 * 0..1 onto latitude/longitude so the same stored shapes can be drawn as polygons on Google Maps.
 * Storing shapes normalised rather than as pixels or an SVG path is exactly what makes this
 * possible — it was chosen for that reason before the georeferenced view existed.
 *
 * **y grows DOWNWARD in image space while latitude grows NORTHWARD**, hence the subtraction. That
 * sign is the single easiest thing to get wrong here and it fails by mirroring the estate about its
 * own centre, which at a glance looks like a plausible plan rather than an obvious bug.
 *
 * **Deliberately linear, not Mercator.** Over the ~600 m this plan covers, at 14.8°N, the Mercator
 * correction is well under a metre — far below the accuracy of an eye-aligned overlay — and a
 * linear map keeps the function trivially testable and byte-identical to Android's. Do not "fix"
 * this into a real projection: it would change every number for no gain in a system whose overlay
 * is hand-aligned in the first place.
 *
 * Mirrored in Android's `util/LotGeometry.kt`; the tests on each side are the link.
 */
export function toLatLng(point: LotPoint, bounds: LotPlanBounds): { lat: number; lng: number } {
  return {
    lat: bounds.north - point[1] * (bounds.north - bounds.south),
    lng: bounds.west + point[0] * (bounds.east - bounds.west),
  };
}

/** Every vertex of a shape as map coordinates, ready for a `Polygon` path. */
export function shapeToLatLngPath(
  shape: LotShape,
  bounds: LotPlanBounds
): Array<{ lat: number; lng: number }> {
  return (shape.points ?? []).map((p) => toLatLng(p, bounds));
}

/** Convert a normalised point to pixels for a given rendered plan size. */
export function toPlanPixels(point: LotPoint, width: number, height: number): LotPoint {
  return [point[0] * width, point[1] * height];
}

/**
 * Ray-casting point-in-polygon.
 *
 * A bounding-box test would be wrong here and not by a little: many parcels are trapezoids
 * along the estate's curved road lots, so their boxes overlap their neighbours' and a click
 * near a corner would select the wrong lot.
 */
export function isPointInPolygon(point: LotPoint, shape: LotShape): boolean {
  const pts = shape.points;
  if (!pts || pts.length < 3) return false;

  const [x, y] = point;
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [xi, yi] = pts[i];
    const [xj, yj] = pts[j];
    const intersects = yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi;
    if (intersects) inside = !inside;
  }
  return inside;
}

/** Axis-aligned bounds. Returns a zero box for a degenerate shape — never Infinity, which
 * would propagate into a style attribute and blank the overlay. */
export function boundingBox(shape: LotShape): LotBounds {
  const pts = shape.points;
  if (!pts || pts.length === 0) return { minX: 0, minY: 0, maxX: 0, maxY: 0 };

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const [x, y] of pts) {
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  }
  return { minX, minY, maxX, maxY };
}

/** Arithmetic mean of the vertices — the label anchor. Returns the origin rather than NaN for
 * a degenerate shape, because NaN in a text x/y silently drops the label, which is the exact
 * failure the label exists to prevent. */
export function centroid(shape: LotShape): LotPoint {
  const pts = shape.points;
  if (!pts || pts.length === 0) return [0, 0];
  let sx = 0;
  let sy = 0;
  for (const [x, y] of pts) {
    sx += x;
    sy += y;
  }
  return [sx / pts.length, sy / pts.length];
}

/**
 * `points` attribute for an SVG `<polygon>` in a `0 0 100 100` viewBox with
 * `preserveAspectRatio="none"`, so the overlay stretches with the background image at any
 * container width.
 *
 * Percentage space rather than the plan's own aspect ratio is deliberate: mapping y against a
 * viewBox height of `height/width*100` while normalising y by height stretches every y by the
 * aspect ratio. That mistake put polygons over the compass rose the first time this was drawn.
 */
export function pointsToSvg(shape: LotShape): string {
  const pts = shape.points;
  if (!pts || pts.length === 0) return '';
  return pts.map(([x, y]) => `${+(x * 100).toFixed(3)},${+(y * 100).toFixed(3)}`).join(' ');
}

/**
 * Human label for a lot.
 *
 * **All 16 seeded lots now have a confirmed block** (PMDI supplied the remaining 11 on
 * 2026-09-13: blocks 14, 15, 16 and 19). The null branch stays anyway, and is not dead code — it
 * is the contract for any lot added later whose block is not yet known, and it is what made
 * shipping the map before those numbers arrived possible in the first place. "Block null" is
 * broken and an invented block is worse, so the lot alone remains the correct fallback.
 */
export function lotLabel(lot: { block: number | null; number: string }): string {
  return lot.block == null ? `Lot ${lot.number}` : `Block ${lot.block}, Lot ${lot.number}`;
}

/**
 * Area for display. A missing or zero area reads as unknown, not as a real zero.
 *
 * The unit is "sqm" on every surface (Q87 L3): lots said "m²" while listings, the FAQ, Philip and the
 * staff forms said "sqm". Mirrored in Android's `LotGeometry.kt`; change both in one pass.
 */
export function formatLotArea(areaSqm: number | null | undefined): string {
  if (!areaSqm) return '—';
  return `${areaSqm} sqm`;
}
