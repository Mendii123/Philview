import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  LOT_PLAN_ANCHOR,
  LOT_PLAN_ANCHOR_POINT,
  LOT_PLAN_BOUNDS,
  LOT_PLAN_ESTATE_BOUNDS,
  LOT_PLAN_ESTATE_CROP,
  LOT_PLAN_SCALE_PX_PER_M,
  LOT_PLAN_SIZE_PX,
  LOT_PLAN_ALIGNMENT_OFFSET_M,
  METRES_PER_DEGREE_LAT,
  cropBounds,
  metresPerDegreeLng,
} from '@/lib/lotPlanGeoref';
import { toLatLng, shapeToLatLngPath } from '@/lib/lotGeometry';
import planData from '../../scripts/data/lots.json';

/**
 * These tests **re-derive** the georeference rather than restating it.
 *
 * A test that asserts `LOT_PLAN_BOUNDS.north === 14.8385405` proves only that someone typed the
 * same number twice. The point of this file is that the four bounds are a *consequence* of the
 * anchor, the scale and the sheet size — so a typo in any one of them fails here, and a deliberate
 * re-alignment (which Bench explicitly reserved the right to do) forces the inputs to move
 * together rather than letting the outputs drift away from their own stated derivation.
 */

const distanceMetres = (
  a: { lat: number; lng: number },
  b: { lat: number; lng: number }
): number => {
  const dLat = (a.lat - b.lat) * METRES_PER_DEGREE_LAT;
  const dLng = (a.lng - b.lng) * metresPerDegreeLng((a.lat + b.lat) / 2);
  return Math.hypot(dLat, dLng);
};

describe('lot plan georeference', () => {
  it('keeps the rendered sheet size in step with the extractor output', () => {
    // If the extractor is re-run at a different renderScale, this fails rather than silently
    // scaling the estate to the wrong size on the map.
    expect(LOT_PLAN_SIZE_PX.width).toBe(planData.planWidth);
    expect(LOT_PLAN_SIZE_PX.height).toBe(planData.planHeight);
  });

  it('takes its scale from ground control, keeping pxPerSqm only as a sanity bound', () => {
    const values = planData.lots
      .map((lot) => lot.pxPerSqm)
      .filter((v): v is number => typeof v === 'number')
      .sort((a, b) => a - b);
    const median = values[Math.floor(values.length / 2)];
    // Linear scale is the square root of an areal one.
    const labelScale = Math.sqrt(median);

    // This assertion CHANGED on 2026-09-13 and the change is the finding, not a loosened test.
    // The scale used to BE `labelScale` — the median of 16 hand-read area labels. Fitting the plan
    // to OSM's mapped street centrelines showed that proxy runs 4.8% small in linear terms (~10%
    // in area), which on a ~360 m estate is ~17 m of stretch. So the labels are demoted to a
    // bound: they are still the only per-lot control there is, and if the two ever drift more than
    // 10% apart one of them is badly wrong and the overlay will be the wrong SIZE — a subtler
    // failure than being in the wrong PLACE.
    expect(Math.abs(LOT_PLAN_SCALE_PX_PER_M - labelScale) / labelScale).toBeLessThan(0.1);
    expect(LOT_PLAN_SCALE_PX_PER_M).toBeGreaterThan(labelScale);
  });

  it('anchors on the same coordinate as MALOLOS_HEIGHTS_CENTER', () => {
    // Read as source TEXT, not imported: `googleMapsLoader.ts` pulls in @react-google-maps/api at
    // module scope, and this module is deliberately dependency-free so it stays unit-testable.
    // Same reasoning as the rules suites parsing `firestore.rules`.
    //
    // Why pin them at all: two constants in this repo both claim to be "the estate centre". When
    // they quietly disagreed, the site plan rendered 187 m away on the neighbouring subdivision
    // and two rounds of offset-nudging could not fix it, because the offset was never the problem.
    const src = readFileSync(join(process.cwd(), 'src/lib/googleMapsLoader.ts'), 'utf8');
    const match = src.match(/MALOLOS_HEIGHTS_CENTER = \{\s*lat:\s*([\d.]+),\s*lng:\s*([\d.]+)\s*\}/);
    expect(match).not.toBeNull();
    expect(LOT_PLAN_ANCHOR.lat).toBeCloseTo(Number(match![1]), 7);
    expect(LOT_PLAN_ANCHOR.lng).toBeCloseTo(Number(match![2]), 7);
  });

  it('places the anchor point at the estate centre PLUS the measured residual offset', () => {
    const projected = toLatLng(
      [LOT_PLAN_ANCHOR_POINT.x, LOT_PLAN_ANCHOR_POINT.y],
      LOT_PLAN_BOUNDS
    );
    const expected = {
      lat: LOT_PLAN_ANCHOR.lat + LOT_PLAN_ALIGNMENT_OFFSET_M.north / METRES_PER_DEGREE_LAT,
      lng:
        LOT_PLAN_ANCHOR.lng +
        LOT_PLAN_ALIGNMENT_OFFSET_M.east / metresPerDegreeLng(LOT_PLAN_ANCHOR.lat),
    };
    // THE assertion that ties the bounds to their stated origin.
    expect(distanceMetres(projected, expected)).toBeLessThan(1);
    // The offset is now a RESIDUAL of a few metres, and this bound is the guard that keeps it one.
    // It used to assert the opposite (`> 50`), because the anchor was ~187 m off and the offset was
    // being grown to chase it. If this ever fails upward again, fix the anchor, not the offset.
    expect(distanceMetres(projected, LOT_PLAN_ANCHOR)).toBeLessThan(25);
  });

  it('keeps the anchor point at the centre of the estate crop', () => {
    const { x0, y0, x1, y1 } = LOT_PLAN_ESTATE_CROP;
    expect(LOT_PLAN_ANCHOR_POINT.x).toBeCloseTo((x0 + x1) / 2, 4);
    expect(LOT_PLAN_ANCHOR_POINT.y).toBeCloseTo((y0 + y1) / 2, 4);
  });

  it('spans the ground distance the scale implies', () => {
    const widthM = LOT_PLAN_SIZE_PX.width / LOT_PLAN_SCALE_PX_PER_M;
    const heightM = LOT_PLAN_SIZE_PX.height / LOT_PLAN_SCALE_PX_PER_M;
    const midLat = (LOT_PLAN_BOUNDS.north + LOT_PLAN_BOUNDS.south) / 2;

    const actualWidth =
      (LOT_PLAN_BOUNDS.east - LOT_PLAN_BOUNDS.west) * metresPerDegreeLng(midLat);
    const actualHeight = (LOT_PLAN_BOUNDS.north - LOT_PLAN_BOUNDS.south) * METRES_PER_DEGREE_LAT;

    expect(actualWidth).toBeCloseTo(widthM, 0);
    expect(actualHeight).toBeCloseTo(heightM, 0);
  });

  it('agrees with Nominatim on the ESTATE size, which is the independent corroboration', () => {
    // MapDefaults.kt / Nominatim: 14.8340328..14.8372549, 120.8573907..120.8607485 -> ~359 x 361 m.
    // Derived independently here from the extractor's pixel scale. Two unrelated sources; if this
    // ever drifts far apart, the scale is wrong and the overlay will be the wrong SIZE, which is a
    // different and harder-to-spot failure than being in the wrong PLACE.
    const midLat = (LOT_PLAN_ESTATE_BOUNDS.north + LOT_PLAN_ESTATE_BOUNDS.south) / 2;
    const estateWidth =
      (LOT_PLAN_ESTATE_BOUNDS.east - LOT_PLAN_ESTATE_BOUNDS.west) * metresPerDegreeLng(midLat);
    const estateHeight =
      (LOT_PLAN_ESTATE_BOUNDS.north - LOT_PLAN_ESTATE_BOUNDS.south) * METRES_PER_DEGREE_LAT;

    const nominatimWidth = (120.8607485 - 120.8573907) * metresPerDegreeLng(14.8356);
    const nominatimHeight = (14.8372549 - 14.8340328) * METRES_PER_DEGREE_LAT;

    // Within 15% on each axis. Not tighter: one is a geocoder's box for a place name.
    expect(Math.abs(estateWidth - nominatimWidth) / nominatimWidth).toBeLessThan(0.15);
    expect(Math.abs(estateHeight - nominatimHeight) / nominatimHeight).toBeLessThan(0.15);
  });
});

describe('cropBounds', () => {
  it('maps y0 to the NORTH edge, because image y grows downward', () => {
    // The sign error this guards against mirrors the estate about its own centre, which looks
    // like a plausible subdivision rather than an obvious bug.
    const cropped = cropBounds(LOT_PLAN_BOUNDS, { x0: 0, y0: 0, x1: 1, y1: 0.5 });
    expect(cropped.north).toBeCloseTo(LOT_PLAN_BOUNDS.north, 9);
    expect(cropped.south).toBeCloseTo(
      (LOT_PLAN_BOUNDS.north + LOT_PLAN_BOUNDS.south) / 2,
      9
    );
  });

  it('is the identity for the full rectangle', () => {
    expect(cropBounds(LOT_PLAN_BOUNDS, { x0: 0, y0: 0, x1: 1, y1: 1 })).toEqual(LOT_PLAN_BOUNDS);
  });

  it('puts the estate crop strictly inside the sheet', () => {
    expect(LOT_PLAN_ESTATE_BOUNDS.north).toBeLessThan(LOT_PLAN_BOUNDS.north);
    expect(LOT_PLAN_ESTATE_BOUNDS.south).toBeGreaterThan(LOT_PLAN_BOUNDS.south);
    expect(LOT_PLAN_ESTATE_BOUNDS.west).toBeGreaterThan(LOT_PLAN_BOUNDS.west);
    expect(LOT_PLAN_ESTATE_BOUNDS.east).toBeLessThan(LOT_PLAN_BOUNDS.east);
  });
});

describe('toLatLng', () => {
  it('maps the image corners to the bounds corners', () => {
    expect(toLatLng([0, 0], LOT_PLAN_BOUNDS)).toEqual({
      lat: LOT_PLAN_BOUNDS.north,
      lng: LOT_PLAN_BOUNDS.west,
    });
    const bottomRight = toLatLng([1, 1], LOT_PLAN_BOUNDS);
    expect(bottomRight.lat).toBeCloseTo(LOT_PLAN_BOUNDS.south, 9);
    expect(bottomRight.lng).toBeCloseTo(LOT_PLAN_BOUNDS.east, 9);
  });

  it('moving DOWN the image moves SOUTH', () => {
    const top = toLatLng([0.5, 0.1], LOT_PLAN_BOUNDS);
    const bottom = toLatLng([0.5, 0.9], LOT_PLAN_BOUNDS);
    expect(bottom.lat).toBeLessThan(top.lat);
  });

  it('moving RIGHT across the image moves EAST', () => {
    const left = toLatLng([0.1, 0.5], LOT_PLAN_BOUNDS);
    const right = toLatLng([0.9, 0.5], LOT_PLAN_BOUNDS);
    expect(right.lng).toBeGreaterThan(left.lng);
  });

  it('projects every seeded lot inside the estate crop, not merely inside the sheet', () => {
    // A lot landing outside the estate crop would mean either the crop is wrong or the shapes are,
    // and it would show up on the map as a parcel floating in a neighbouring barangay.
    // NOTE: lots.json stores points NESTED as [[x, y], ...]. Firestore cannot hold a nested array,
    // so `seed-lots.js` flattens with `.flat()` at write time -- the two shapes are deliberate and
    // the conversion lives in exactly one place. Read the JSON in its own shape here.
    const { x0, y0, x1, y1 } = LOT_PLAN_ESTATE_CROP;
    for (const lot of planData.lots) {
      for (const [x, y] of lot.points as Array<[number, number]>) {
        expect(x).toBeGreaterThanOrEqual(x0 - 0.02);
        expect(x).toBeLessThanOrEqual(x1 + 0.02);
        expect(y).toBeGreaterThanOrEqual(y0 - 0.02);
        expect(y).toBeLessThanOrEqual(y1 + 0.02);
      }
    }
  });

  it('gives a real seeded lot a plausible ground size', () => {
    // Block 8 Lot 11 is 216 m2 per the plan. The polygon's own bounding box on the ground must be
    // in the same ballpark -- this is an end-to-end check that scale, bounds and shapes agree.
    const lot = planData.lots.find(
      (l) => l.block === 8 && String(l.number) === '11'
    );
    expect(lot).toBeDefined();
    const path = shapeToLatLngPath(
      { points: lot!.points as Array<[number, number]> },
      LOT_PLAN_BOUNDS
    );
    const lats = path.map((p) => p.lat);
    const lngs = path.map((p) => p.lng);
    const midLat = (Math.max(...lats) + Math.min(...lats)) / 2;
    const heightM = (Math.max(...lats) - Math.min(...lats)) * METRES_PER_DEGREE_LAT;
    const widthM = (Math.max(...lngs) - Math.min(...lngs)) * metresPerDegreeLng(midLat);
    const boxArea = widthM * heightM;

    // A 216 m2 parcel's bounding box is at least its area and, for these near-rectangular lots,
    // not more than about double it.
    expect(boxArea).toBeGreaterThan(200);
    expect(boxArea).toBeLessThan(450);
  });
});

// B95: the update branch merges the whole payload, so a defaulted `propertyId` blanked every lot's
// link to its listing on a re-run. The seed may only write the field when the JSON carries one.
describe('seed-lots.js and the lot-to-listing link', () => {
  it('never defaults propertyId to null', () => {
    const source = readFileSync('scripts/seed-lots.js', 'utf8');
    expect(source).not.toMatch(/propertyId:\s*lot\.propertyId\s*\?\?\s*null/);
    expect(source).toMatch(/lot\.propertyId !== undefined \? \{ propertyId: lot\.propertyId \} : \{\}/);
  });
});
