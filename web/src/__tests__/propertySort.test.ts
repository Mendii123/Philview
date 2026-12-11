import { describe, it, expect } from 'vitest';
import { sortProperties } from '@/lib/propertySort';

const listings = [
  { id: 'a', price: 12, lotArea: 200 },
  { id: 'b', price: 9 },
  { id: 'c', price: 20, lotArea: 320 },
];
const ids = (list: Array<{ id: string }>) => list.map((item) => item.id).join('');

describe('sortProperties', () => {
  it('orders by price both ways and by lot area, missing areas last', () => {
    expect(ids(sortProperties(listings, 'price-asc'))).toBe('bac');
    expect(ids(sortProperties(listings, 'price-desc'))).toBe('cab');
    expect(ids(sortProperties(listings, 'lot-desc'))).toBe('cab');
  });

  it('keeps the listed order and never mutates its input', () => {
    expect(ids(sortProperties(listings, 'listed'))).toBe('abc');
    sortProperties(listings, 'price-asc');
    expect(ids(listings)).toBe('abc');
  });
});
