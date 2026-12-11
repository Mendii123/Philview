import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ESTATE_DEFAULT_PRICE_PER_SQM } from '@/lib/lotPricing';
import { PROPERTY_TYPES } from '@/lib/propertyTypes';
import { SAMPLE_DATA_NOTICE } from '@/lib/sampleDataNotice';
import {
  BUILDING_RATE,
  LISTINGS,
  LOT_RATE,
  buildListingUpdate,
  cleanFeatures,
  computePrice,
  describe as describeListing,
  lotPart,
} from '../../scripts/lib/illustrative-data';

/**
 * The illustrative listing data (Bench, 2026-10-09): PMDI could not supply real figures, so the
 * listings carry a sample set that follows one rule and is labelled on the site. This pins the
 * three things that make that honest: the rule, the label, and what the set refuses to invent.
 */
describe('illustrative listing data', () => {
  it('prices a lot at the rate the app already uses for a bare lot', () => {
    expect(LOT_RATE).toBe(ESTATE_DEFAULT_PRICE_PER_SQM);
  });

  it('follows one rule: lot area x lot rate + floor area x building rate, to the nearest 10,000', () => {
    const villa = LISTINGS.find((row) => row.name === 'Villa Hasen')!;
    expect(lotPart(villa)).toBe(216 * 34000);
    expect(computePrice(villa)).toBe(13040000);
    expect(BUILDING_RATE).toBe(38000);
    for (const row of LISTINGS) expect(computePrice(row) % 10000).toBe(0);
  });

  it('gives the six prices Bench approved', () => {
    expect(Object.fromEntries(LISTINGS.map((row) => [row.name, computePrice(row)]))).toEqual({
      'Villa Hasen': 13040000,
      'Malolos Home II': 11520000,
      'Le Top House': 12090000,
      'Oakwood Quartz Mansion': 20790000,
      'Tierra Vista': 12520000,
      'Summerfield Home': 23000000,
    });
  });

  it('never prices a house and lot below its own lot (QA N1: two listings were)', () => {
    for (const row of LISTINGS) expect(computePrice(row), row.name).toBeGreaterThan(lotPart(row));
  });

  it('keeps a confirmed price, and that price is within one step of what the rule gives', () => {
    const summerfield = LISTINGS.find((row) => row.name === 'Summerfield Home')!;
    expect(computePrice(summerfield)).toBe(23000000);
    const byRule = lotPart(summerfield) + summerfield.floorArea * BUILDING_RATE;
    expect(Math.abs(byRule - 23000000)).toBeLessThan(BUILDING_RATE * 5);
  });

  it('uses a real property type and does not repeat one placeholder spec on every listing (QA H3, D5)', () => {
    for (const row of LISTINGS) expect(PROPERTY_TYPES as readonly string[]).toContain(row.type);
    expect(LISTINGS.find((row) => row.name === 'Oakwood Quartz Mansion')!.type).toBe('House and Lot');
    const shapes = new Set(LISTINGS.map((row) => `${row.bedrooms}/${row.bathrooms}/${row.floorArea}`));
    expect(shapes.size).toBe(LISTINGS.length);
  });

  it('describes a listing from its own numbers only', () => {
    const villa = LISTINGS.find((row) => row.name === 'Villa Hasen')!;
    expect(describeListing(villa, 2)).toBe(
      'A two-storey house with four bedrooms and three bathrooms, 150 sqm of floor area on a 216 sqm lot in Block 8, Malolos Heights Estate.'
    );
    // No storey count on record: the sentence leaves it out instead of guessing one.
    expect(describeListing(villa, Number.NaN)).toMatch(/^A house with four bedrooms/);
  });

  it('drops a feature that restates a spec, and keeps the rest untouched', () => {
    expect(cleanFeatures(['2 Bedrooms', 'Gym', 'Garden', '3 bathrooms'])).toEqual(['Gym', 'Garden']);
    expect(cleanFeatures(undefined)).toEqual([]);
    const update = buildListingUpdate(LISTINGS[0], { stories: 2, features: ['3 Bedrooms', 'Garage'] });
    expect(update.features).toEqual(['Garage']);
    expect(Object.keys(update).sort()).toEqual(['bathrooms', 'bedrooms', 'description', 'features', 'floorArea', 'price', 'type']);
  });

  it('invents nothing a customer could act on: no payment channel, bank or contact detail', () => {
    const source = readFileSync(join(process.cwd(), 'scripts', 'lib', 'illustrative-data.js'), 'utf8');
    const data = source.slice(source.indexOf('const LISTINGS'), source.indexOf('function lotPart'));
    expect(data).not.toMatch(/gcash|maya|bank|account number|bdo|bpi|deposit/i);
  });
});

describe('the sample-data label', () => {
  it('says the figures are samples and not offers, in words pinned on both platforms', () => {
    expect(SAMPLE_DATA_NOTICE).toBe(
      'Prices and specifications on this site are sample figures for demonstration. They are not offers from Philstar Marketing & Development Inc.'
    );
  });

  it('is shown by both footers and by the listing page', () => {
    for (const file of ['PublicFooter.tsx', 'AppFooter.tsx', 'PropertyDetailPage.tsx']) {
      const source = readFileSync(join(process.cwd(), 'src', 'components', file), 'utf8');
      expect(source, file).toContain('SAMPLE_DATA_NOTICE');
    }
  });

  it('the apply script is dry-run unless --apply is passed', () => {
    const source = readFileSync(join(process.cwd(), 'scripts', 'apply-illustrative-data.js'), 'utf8');
    expect(source).toContain("process.argv.includes('--apply')");
    expect(source.indexOf('if (!apply) {')).toBeLessThan(source.indexOf('batch.commit()'));
  });
});
