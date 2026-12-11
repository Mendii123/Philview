import { describe, it, expect } from 'vitest';
import { AMENITIES, AMENITY_CATEGORY_STYLE } from '@/lib/amenities';
import {
  AMENITY_CATEGORY_ICON,
  AMENITY_FALLBACK_ICON,
  amenityIcon,
  amenityIconSvg,
} from '@/lib/amenityIcons';

/**
 * The map markers draw a pictogram per amenity category instead of a `MALL`/`HOSP` text tag.
 *
 * **The risk this guards is silent, not loud.** A category with no icon still renders -- it falls
 * back to a generic map pin -- so adding an amenity in a new category would quietly put an
 * anonymous pin on the map next to twelve meaningful ones, and nothing would fail. That is the
 * same shape as the `filter <-> data` gap in `propertyTypes`: the picker was reconciled and the
 * data was not.
 */
describe('amenity icons', () => {
  const categories = [...new Set(AMENITIES.map((a) => a.category))];

  it('covers every category that real amenity data actually uses', () => {
    const missing = categories.filter((c) => !(c in AMENITY_CATEGORY_ICON));
    expect(missing, `categories with no icon: ${missing.join(', ')}`).toEqual([]);
  });

  it('stays in step with the category style map, which drives the marker colour', () => {
    // Both maps are keyed by category. If one grows and the other does not, a marker gets a colour
    // with a generic pin, or an icon with the fallback slate colour -- both look like a bug.
    expect(Object.keys(AMENITY_CATEGORY_ICON).sort()).toEqual(
      Object.keys(AMENITY_CATEGORY_STYLE).sort()
    );
  });

  it('falls back to a map pin rather than rendering nothing', () => {
    expect(amenityIcon('Something PMDI Added Later')).toBe(AMENITY_FALLBACK_ICON);
    expect(amenityIcon('Hospital')).not.toBe(AMENITY_FALLBACK_ICON);
  });

  it('emits drawable SVG, not an empty shell', () => {
    for (const category of categories) {
      const svg = amenityIconSvg(category);
      expect(svg.startsWith('<svg'), category).toBe(true);
      expect(svg.endsWith('</svg>'), category).toBe(true);
      expect(svg, category).toContain('viewBox="0 0 24 24"');
      // Something must actually be drawn: every icon is paths and/or circles.
      expect(/<(path|circle)\b/.test(svg), category).toBe(true);
    }
  });

  it('is stroked, not filled, so one colour parameter controls the whole mark', () => {
    const svg = amenityIconSvg('Airport', 13, '#ffffff');
    expect(svg).toContain('fill="none"');
    expect(svg).toContain('stroke="#ffffff"');
    expect(svg).toContain('width="13"');
  });

  /**
   * `amenities.ts` is emphatic that a marker must never carry an emoji, because emoji render at
   * wildly different sizes across platforms and make PMDI's curated list look like Google's own POI
   * pins. SVG paths are not emoji -- but a future edit could paste one in, and it would look fine
   * on the machine it was written on.
   */
  it('contains no emoji or other non-ASCII glyphs', () => {
    for (const [category, markup] of Object.entries(AMENITY_CATEGORY_ICON)) {
      // eslint-disable-next-line no-control-regex
      expect(/[^\x00-\x7F]/.test(markup), `${category} contains a non-ASCII character`).toBe(false);
    }
  });

  it('CONTROL: the emoji check can actually fail', () => {
    // eslint-disable-next-line no-control-regex
    expect(/[^\x00-\x7F]/.test('<path d="M0 0"/>🏥')).toBe(true);
  });
});
