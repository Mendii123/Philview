import { describe, expect, it } from 'vitest';
import { formatPropertyPrice, listingPrice, lotListingProblem } from '@/lib/propertyPricing';

describe('lot listing prices and required area', () => {
  const lot = { type: 'Lot Only', price: 0, lotArea: 96 };
  it('calculates the plan-rate estimate, including decimal areas', () => {
    expect(listingPrice(lot)).toBe(3_264_000);
    expect(listingPrice({ ...lot, lotArea: 96.5 })).toBe(3_281_000);
    expect(formatPropertyPrice(lot)).toContain('(estimated)');
  });
  it('preserves a published total and never prices a house from its land area', () => {
    expect(listingPrice({ ...lot, price: 4_000_000 })).toBe(4_000_000);
    expect(formatPropertyPrice({ ...lot, price: 4_000_000 })).not.toContain('estimated');
    expect(listingPrice({ ...lot, type: 'House and Lot' })).toBeNull();
    expect(formatPropertyPrice({ ...lot, type: 'House and Lot' })).toBe('Price not published');
  });
  it.each([undefined, 0, -1, NaN, Infinity, -Infinity, '96'])('rejects missing or invalid lot area %s', (lotArea) => {
    expect(lotListingProblem({ type: 'Lot Only', lotArea })).toBeTruthy();
  });
  it('accepts positive decimal sqm and does not require house area', () => {
    expect(lotListingProblem({ type: 'Lot Only', lotArea: 0.25 })).toBeNull();
    expect(lotListingProblem({ type: 'House and Lot' })).toBeNull();
  });
  it.each([undefined, 0, -1, NaN, Infinity, Number.MAX_VALUE])('does not fabricate a total for unusable area %s', (lotArea) => {
    expect(formatPropertyPrice({ ...lot, lotArea })).toBe('Lot area not yet listed');
  });
});
