import { describe, it, expect } from 'vitest';
import { arVariantLabel, propertyArVariantKeys } from '@/lib/propertyArModels';

describe('propertyArVariantKeys', () => {
  it('lists the whole model and one slot per storey', () => {
    expect(propertyArVariantKeys(2)).toEqual(['whole', 'floor_1', 'floor_2']);
    expect(propertyArVariantKeys(undefined)).toEqual(['whole', 'floor_1']);
    expect(propertyArVariantKeys('0')).toEqual(['whole', 'floor_1']);
  });

  it('keeps a slot the record already has, even past its storey count', () => {
    expect(propertyArVariantKeys(1, { whole: {}, floor_1: {}, floor_3: {} })).toEqual(['whole', 'floor_1', 'floor_3']);
  });
});

describe('arVariantLabel', () => {
  it('names the slots the way the New Property form does', () => {
    expect(arVariantLabel('whole')).toBe('Whole');
    expect(arVariantLabel('floor_2')).toBe('Floor 2');
    expect(arVariantLabel('roof')).toBe('roof');
  });
});
