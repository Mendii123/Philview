import { describe, expect, it } from 'vitest';
import { HOUSE_PLACEHOLDER_IMAGE, LOT_PLACEHOLDER_IMAGE, isLotOnly, propertyGalleryImages, resolvePropertyImage } from '@/lib/propertyImages';

describe('property images', () => {
  it('recognizes bare lot types without treating a house and lot as vacant land', () => {
    for (const type of ['Lot Only', 'LOT_ONLY', 'Residential Lot', 'commercial-lot', 'Industrial Lot', 'Vacant Lot']) expect(isLotOnly(type)).toBe(true);
    expect(isLotOnly('House and Lot')).toBe(false);
  });
  it('uses a parcel illustration for absent and legacy bedroom defaults', () => {
    for (const image of ['', HOUSE_PLACEHOLDER_IMAGE, HOUSE_PLACEHOLDER_IMAGE.split('?')[0] + '?w=400']) expect(resolvePropertyImage('Lot Only', image)).toBe(LOT_PLACEHOLDER_IMAGE);
  });
  it('preserves genuine covers and prefers real gallery photos over defaults', () => {
    const photo = 'https://example.com/real-lot.jpg';
    expect(resolvePropertyImage('Lot Only', photo)).toBe(photo);
    expect(resolvePropertyImage('Lot Only', HOUSE_PLACEHOLDER_IMAGE, [photo])).toBe(photo);
    expect(propertyGalleryImages('Lot Only', [HOUSE_PLACEHOLDER_IMAGE, LOT_PLACEHOLDER_IMAGE, ' ', photo])).toEqual([photo]);
  });
  it('keeps the established house default and genuine house gallery', () => {
    expect(resolvePropertyImage('House and Lot', '')).toBe(HOUSE_PLACEHOLDER_IMAGE);
    expect(propertyGalleryImages('House and Lot', [HOUSE_PLACEHOLDER_IMAGE])).toEqual([HOUSE_PLACEHOLDER_IMAGE]);
  });
});
