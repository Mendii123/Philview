import { expect, it } from 'vitest';
import type { CatalogueProperty } from '@/lib/philip/dataSource';
import { composePriceLine } from '@/lib/philip/compose';
import { priceText } from '@/lib/philip/context';
import { composeCatalogueAnswer } from '@/lib/philip/degradedFacts';

it('qualifies lot estimates in deterministic replies and model facts on both API clients', () => {
  const property: CatalogueProperty = { id: 'lot', name: 'Meadow Parcel', type: 'Lot Only', status: 'Available',
    price: 3264000, priceBasis: 'lot-area-estimate', lotArea: 96, features: [], nearbyPlaces: [], specsVerified: true };
  expect(composePriceLine(property)).toContain('estimated lot price from PHP 3,264,000');
  expect(priceText(property)).toContain('estimated lot total');
  expect(composePriceLine({ ...property, price: 0, priceBasis: undefined })).toContain('estimated lot price');
  expect(composeCatalogueAnswer('What is the cheapest property?', [property], true)).toBeNull();
  expect(composePriceLine({ ...property, priceBasis: 'parcel-rate' })).not.toContain('estimated');
});
