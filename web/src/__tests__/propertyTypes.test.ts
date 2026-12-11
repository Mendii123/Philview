import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  DEFAULT_PROPERTY_TYPE,
  MALOLOS_HEIGHTS_LOCATION,
  PROPERTY_TYPES,
  isKnownPropertyType,
} from '@/lib/propertyTypes';

/**
 * The property-type vocabulary used to exist in three places that disagreed.
 *
 * The accountant's create form was a free-text box defaulting to `Condominium`; the public
 * Properties filter and the broker's filter each hard-coded `Condominium | Townhouse | House`. So
 * `House` was filterable but not enterable, and anything typed into the form was unfilterable.
 *
 * These read the components as source TEXT rather than importing them, for the reason the rules
 * suites and `clientActionLists.test.ts` already establish: importing a dashboard pulls in the
 * Firebase client, Google Maps and half the app at module scope.
 */

const source = (relativePath: string): string =>
  readFileSync(join(process.cwd(), relativePath), 'utf8');

const FILTERS = [
  'src/components/PropertiesPage.tsx',
  'src/components/dashboards/BrokerDashboard.tsx',
];
const FORM = 'src/components/dashboards/AccountantDashboard.tsx';

describe('property type vocabulary', () => {
  it('offers House and Lot first, because that is what this estate sells', () => {
    expect(PROPERTY_TYPES[0]).toBe('House and Lot');
    expect(DEFAULT_PROPERTY_TYPE).toBe('House and Lot');
    expect(PROPERTY_TYPES).toContain(DEFAULT_PROPERTY_TYPE);
    expect(new Set(PROPERTY_TYPES).size).toBe(PROPERTY_TYPES.length);
  });

  it('offers only what the estate sells (team QA batch 6, QF-9)', () => {
    expect([...PROPERTY_TYPES]).toEqual(['House and Lot', 'Lot Only']);
  });

  it('treats an unknown stored type as unknown rather than throwing', () => {
    expect(isKnownPropertyType('House and Lot')).toBe(true);
    expect(isKnownPropertyType('Bungalow')).toBe(false);
  });

  it.each(FILTERS)('%s drives its type filter from the shared list', (path) => {
    const src = source(path);
    expect(src).toContain("from '@/lib/propertyTypes'");
    expect(src).toContain('PROPERTY_TYPES.map(');
    // The hard-coded options are gone — that is the drift this pins.
    expect(src).not.toContain('<SelectItem value="Condominium">');
    expect(src).not.toContain('<SelectItem value="Townhouse">');
  });

  it('the accountant form defaults to the shared default, not a literal', () => {
    const src = source(FORM);
    expect(src).toContain("from '@/lib/propertyTypes'");
    expect(src).toContain('DEFAULT_PROPERTY_TYPE as string');
    // Two places construct a blank property: initial state and the post-submit reset. Neither may
    // go back to a literal, or creating a second property would start from the wrong word again.
    expect(src.split('DEFAULT_PROPERTY_TYPE as string').length - 1).toBe(2);
    expect(src).not.toContain("type: 'Condominium'");
  });

  it('the accountant form defaults Location to the estate, not Makati', () => {
    const src = source(FORM);
    expect(src.split('location: MALOLOS_HEIGHTS_LOCATION').length - 1).toBe(2);
    expect(src).not.toContain('placeholder="Makati City"');
    expect(MALOLOS_HEIGHTS_LOCATION).toContain('Malolos Heights');
  });

  it('the picker shows the site plan so a lot can be clicked instead of aimed at', () => {
    const src = source(FORM);
    expect(src).toContain('<SitePlanOverlay');
    expect(src).toContain('onSelectLot={applyLotSelection}');
    // Satellite, not the default road map: a road map shows almost nothing of a subdivision.
    expect(src).toContain("mapTypeId: 'hybrid'");
    // The old blank-road-map framing must not come back.
    expect(src).not.toContain('zoom={selectedMapPoint ? 16 : 12}');
  });
});

describe('a Lot Only listing needs no 3D model or stories (team QA batch 6, QF-5)', () => {
  it('the create form skips both for Lot Only', async () => {
    const { readFileSync } = await import('node:fs');
    const src = readFileSync('src/components/dashboards/AccountantDashboard.tsx', 'utf8');
    expect(src).toContain("const isLotOnly = newPropertyData.type === 'Lot Only';");
    expect(src).toMatch(/requiredVariantKeys = isLotOnly \? \[\] :/);
    expect(src).toContain('...(isLotOnly ? {} : { stories }),');
  });
});
