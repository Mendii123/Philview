import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { sanitizePropertyFeaturesAndTags } from '@/lib/propertyDetails';

/**
 * B71: `features` and `tags` are free-text CSV inputs on the accountant's property form, entered
 * with no link to the structured spec fields beside them, so a stored entry can restate -- or
 * outright disagree with -- the number the specs row already shows. The structured field is always
 * the source of truth, so a spec-shaped entry is dropped regardless of whether it currently agrees.
 *
 * Mirrored VERBATIM in Android's `util/PropertyDetails.kt` (`sanitizePropertyFeatures`) with no
 * build-time link between the platforms -- these assertions are that link.
 */
describe('sanitizePropertyFeaturesAndTags', () => {
  it('drops a bedroom count that agrees with the structured field', () => {
    const result = sanitizePropertyFeaturesAndTags({ features: ['3 Bedrooms', 'Balcony'], tags: [] });
    expect(result.features).toEqual(['Balcony']);
  });

  it('drops a bedroom count that DISAGREES with the structured field -- this is the reported bug', () => {
    // The specs bar reads bedrooms=3 elsewhere on the page; this stale "2 Bedrooms" feature string
    // is exactly what showed two different numbers on the same screen.
    const result = sanitizePropertyFeaturesAndTags({ features: ['2 Bedrooms', 'Balcony'], tags: [] });
    expect(result.features).toEqual(['Balcony']);
  });

  it('drops a bathroom count regardless of separator or casing', () => {
    const result = sanitizePropertyFeaturesAndTags({
      features: ['2.5 T&B', '2 BATHROOMS', 'Garden'],
      tags: [],
    });
    expect(result.features).toEqual(['Garden']);
  });

  it('drops a parking or carport count', () => {
    const result = sanitizePropertyFeaturesAndTags({
      features: ['2 Car Garage', '1 Carport', 'Pool'],
      tags: [],
    });
    expect(result.features).toEqual(['Pool']);
  });

  it('drops a floor or lot area restated in sqm', () => {
    const result = sanitizePropertyFeaturesAndTags({
      features: ['120 sqm', '150 sq. m. lot', 'CCTV'],
      tags: [],
    });
    expect(result.features).toEqual(['CCTV']);
  });

  it('leaves genuine amenities untouched', () => {
    const features = ['Swimming Pool', 'Clubhouse', '24/7 Security', 'Pet-friendly'];
    const result = sanitizePropertyFeaturesAndTags({ features, tags: [] });
    expect(result.features).toEqual(features);
  });

  it('a number that is not spec-shaped is not stripped', () => {
    const result = sanitizePropertyFeaturesAndTags({
      features: ['2-storey', '24/7 Security'],
      tags: [],
    });
    expect(result.features).toEqual(['2-storey', '24/7 Security']);
  });

  it('drops a tag that restates a spec, same as a feature', () => {
    const result = sanitizePropertyFeaturesAndTags({ features: [], tags: ['3 Bedrooms', 'Corner Lot'] });
    expect(result.tags).toEqual(['Corner Lot']);
  });

  it('drops a tag that duplicates a feature already kept, case-insensitively', () => {
    const result = sanitizePropertyFeaturesAndTags({
      features: ['Swimming Pool'],
      tags: ['swimming pool', 'Corner Lot'],
    });
    expect(result.tags).toEqual(['Corner Lot']);
  });

  it('dedupes within a single list', () => {
    const result = sanitizePropertyFeaturesAndTags({
      features: ['Clubhouse', 'clubhouse', 'Clubhouse'],
      tags: [],
    });
    expect(result.features).toEqual(['Clubhouse']);
  });

  it('handles a missing tags array', () => {
    const result = sanitizePropertyFeaturesAndTags({ features: ['Balcony'] } as {
      features: string[];
      tags?: string[];
    });
    expect(result).toEqual({ features: ['Balcony'], tags: [] });
  });

  it('empty inputs stay empty', () => {
    expect(sanitizePropertyFeaturesAndTags({ features: [], tags: [] })).toEqual({
      features: [],
      tags: [],
    });
  });
});

/**
 * The 2026-09-26 UI audit found Tierra Vista's CARD showing a "2 Bedrooms" tag while its detail
 * page said 3: the sanitiser ran only in `PropertyDetailPage`. Every surface that prints free-text
 * features/tags must go through it, or the card and the detail page disagree about one house.
 */
describe('every surface that prints features goes through the sanitiser', () => {
  const read = (f: string) => readFileSync(join(process.cwd(), 'src/components', f), 'utf8');
  const DIRECT = /property\.(features|tags)\s*(\?\.|\.)\s*(map|slice|filter|join)\(|selectedProperty\.(features|tags)\s*(\?\.|\.)\s*(map|slice|filter|join)\(/;

  it('the pattern catches a direct render (control)', () => {
    expect(DIRECT.test('{property.features.slice(0, 3).map((f) => f)}')).toBe(true);
  });

  for (const f of ['PropertyCard.tsx', 'PropertyMapView.tsx', 'PropertyDetailPage.tsx']) {
    it(`${f} renders sanitised features only`, () => {
      const s = read(f);
      expect(s).toMatch(/sanitizePropertyFeaturesAndTags\(/);
      expect(DIRECT.test(s)).toBe(false);
    });
  }
});
