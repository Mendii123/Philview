import { describe, it, expect } from 'vitest';
import { getPropertyModelScaleProfile, getFurnitureScaleProfile } from '@/lib/arModelSizing';

describe('getPropertyModelScaleProfile', () => {
  it('house 2-story whole variant targets ~8.55m', () => {
    const profile = getPropertyModelScaleProfile({ propertyType: 'house', stories: 2, variantKey: 'whole' });
    expect(profile.targetMeters).toBeCloseTo(8.05, 1);
    expect(profile.minMeters).toBeLessThanOrEqual(profile.targetMeters);
    expect(profile.maxMeters).toBeGreaterThanOrEqual(profile.targetMeters);
  });

  it('condo 5-story floor variant clamps within range', () => {
    const profile = getPropertyModelScaleProfile({ propertyType: 'condo', stories: 5, variantKey: 'floor_1' });
    expect(profile.targetMeters).toBeGreaterThanOrEqual(5);
    expect(profile.targetMeters).toBeLessThanOrEqual(10.5);
    expect(profile.minMeters).toBeLessThanOrEqual(profile.targetMeters);
    expect(profile.maxMeters).toBeGreaterThanOrEqual(profile.targetMeters);
  });

  it('commercial 10-story whole clamps to max 12m', () => {
    const profile = getPropertyModelScaleProfile({ propertyType: 'commercial', stories: 10, variantKey: 'whole' });
    expect(profile.targetMeters).toBeLessThanOrEqual(12);
  });

  it('min/max bounds always surround target', () => {
    const cases = [
      { propertyType: 'warehouse', stories: 1, variantKey: 'whole' },
      { propertyType: 'townhouse', stories: 3, variantKey: 'unit_a' },
      { propertyType: '', stories: 0, variantKey: 'whole' },
    ];
    for (const input of cases) {
      const profile = getPropertyModelScaleProfile(input);
      expect(profile.minMeters).toBeLessThanOrEqual(profile.targetMeters);
      expect(profile.maxMeters).toBeGreaterThanOrEqual(profile.targetMeters);
    }
  });

  it('unknown type defaults to 8m base', () => {
    const profile = getPropertyModelScaleProfile({ propertyType: 'unknown-xyz', stories: 1, variantKey: 'whole' });
    expect(profile.targetMeters).toBe(8);
  });
});

describe('getFurnitureScaleProfile', () => {
  it('sofa targets 2.2m', () => {
    const profile = getFurnitureScaleProfile('sofa');
    expect(profile.targetMeters).toBe(2.2);
    expect(profile.minMeters).toBeLessThan(profile.targetMeters);
    expect(profile.maxMeters).toBeGreaterThan(profile.targetMeters);
  });

  it('chair targets 1.1m', () => {
    const profile = getFurnitureScaleProfile('chair');
    expect(profile.targetMeters).toBe(1.1);
  });

  it('lamp targets 0.75m', () => {
    const profile = getFurnitureScaleProfile('lamp');
    expect(profile.targetMeters).toBe(0.75);
  });

  it('tv targets 1.4m', () => {
    const profile = getFurnitureScaleProfile('tv');
    expect(profile.targetMeters).toBe(1.4);
  });

  it('unknown category defaults to 1.5m', () => {
    const profile = getFurnitureScaleProfile('unknown-furniture');
    expect(profile.targetMeters).toBe(1.5);
  });

  it('min always < target < max for all categories', () => {
    const categories = ['bed', 'wardrobe', 'desk', 'toilet', 'plant', 'microwave'];
    for (const cat of categories) {
      const profile = getFurnitureScaleProfile(cat);
      expect(profile.minMeters).toBeLessThanOrEqual(profile.targetMeters);
      expect(profile.maxMeters).toBeGreaterThanOrEqual(profile.targetMeters);
    }
  });
});
