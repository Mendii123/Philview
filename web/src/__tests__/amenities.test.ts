import { describe, it, expect } from 'vitest';
import {
  AMENITIES,
  AMENITY_CATEGORY_STYLE,
  AMENITY_FALLBACK_STYLE,
  amenityCategories,
  amenityStyle,
} from '@/lib/amenities';
import { LOT_PLAN_ANCHOR, METRES_PER_DEGREE_LAT, metresPerDegreeLng } from '@/lib/lotPlanGeoref';

/**
 * These pin the DATA, not just the code, because the data is the part that was hard.
 *
 * The spreadsheet gave Category / Name / Distance and no coordinates, so every point here came from
 * a geocoder — and a geocoder handed "Jollibee" will happily return a branch in the next province.
 * The rule that caught that is the one asserted below: the stated distance is a ROAD distance, so a
 * correct point must be *no further* than stated and not *implausibly* closer.
 */

/**
 * Entries allowed under the 40% floor. Keep this tiny: every entry must be unique by name (so no
 * "different branch" is possible) and carry its measured reason.
 */
const DETOUR_EXEMPT: Record<string, string> = {
  'Guiguinto Fire Station':
    'Unique on Google Maps (category "Fire station"), 2026-09-30. 0.4 km as the crow flies, 2.8 km by road from the estate: its exit roads run the other way.',
};

const distanceKm = (lat: number, lng: number): number => {
  const dLat = (lat - LOT_PLAN_ANCHOR.lat) * METRES_PER_DEGREE_LAT;
  const dLng =
    (lng - LOT_PLAN_ANCHOR.lng) * metresPerDegreeLng((lat + LOT_PLAN_ANCHOR.lat) / 2);
  return Math.hypot(dLat, dLng) / 1000;
};

describe('amenity data', () => {
  it('has entries, each with a usable coordinate', () => {
    expect(AMENITIES.length).toBeGreaterThan(20);
    for (const a of AMENITIES) {
      expect(Number.isFinite(a.lat)).toBe(true);
      expect(Number.isFinite(a.lng)).toBe(true);
      // Luzon, loosely. Catches a swapped lat/lng, which is the classic way this data goes wrong
      // and which would otherwise put every pin in the Indian Ocean.
      expect(a.lat).toBeGreaterThan(13.5);
      expect(a.lat).toBeLessThan(16);
      expect(a.lng).toBeGreaterThan(120);
      expect(a.lng).toBeLessThan(122);
      expect(a.name.trim()).toBe(a.name);
      expect(a.distanceKm).toBeGreaterThan(0);
    }
  });

  it('places every amenity at a distance consistent with the one PMDI stated', () => {
    // THE assertion this file exists for. Straight-line distance must be between 40% and 120% of
    // the stated road distance: a road is never straighter than the crow flies (so >120% means the
    // point is simply wrong), and a detour factor worse than ~2.5x (so <40%) means a different
    // branch was matched. The first geocoding pass put Hapchan 27 km away and Shakey's 30 km away;
    // this is what refused them.
    for (const a of AMENITIES) {
      const actual = distanceKm(a.lat, a.lng);
      const ratio = actual / a.distanceKm;
      if (!(a.name in DETOUR_EXEMPT)) {
        expect(
          ratio,
          `${a.name}: geocoded ${actual.toFixed(2)} km against a stated ${a.distanceKm} km`
        ).toBeGreaterThanOrEqual(0.4);
      }
      expect(ratio, `${a.name}: geocoded further than stated`).toBeLessThanOrEqual(1.2);
    }
  });

  it('exempts from the 40% floor only real, named entries, each with its reason', () => {
    // The floor exists to catch a DIFFERENT BRANCH of a chain. An exemption must name a place
    // that is unique by name and say why its road is that much longer than the crow flies.
    for (const [name, reason] of Object.entries(DETOUR_EXEMPT)) {
      expect(AMENITIES.some((a) => a.name === name), `${name} is not in the data`).toBe(true);
      expect(reason.length).toBeGreaterThan(40);
    }
    expect(Object.keys(DETOUR_EXEMPT)).toEqual(['Guiguinto Fire Station']);
  });

  it('has no duplicate names', () => {
    const names = AMENITIES.map((a) => a.name);
    expect(new Set(names).size).toBe(names.length);
  });

  it('gives every category in the data a style', () => {
    for (const category of amenityCategories()) {
      expect(AMENITY_CATEGORY_STYLE[category], `no style for ${category}`).toBeDefined();
    }
  });

  it('falls back rather than vanishing for an unknown category', () => {
    expect(amenityStyle('Something PMDI Adds Later')).toEqual(AMENITY_FALLBACK_STYLE);
  });

  it('uses short ASCII glyphs, never emoji', () => {
    // The whole point of these markers is being visibly NOT Google's POI pins. Emoji render at
    // different sizes per platform and read as exactly the thing we are trying to look unlike.
    for (const [category, style] of Object.entries(AMENITY_CATEGORY_STYLE)) {
      expect(style.glyph.length, `${category} glyph too long`).toBeLessThanOrEqual(4);
      expect(/^[\x20-\x7E]+$/.test(style.glyph), `${category} glyph is not ASCII`).toBe(true);
      expect(style.color).toMatch(/^#[0-9A-Fa-f]{6}$/);
    }
  });
});
