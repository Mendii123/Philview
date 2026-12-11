import { describe, it, expect } from 'vitest';
import { fitLightboxPhoto, stepLightboxIndex } from '@/lib/lightbox';

describe('fitLightboxPhoto', () => {
  it('scales a small photo UP to fill the box, keeping its proportions', () => {
    expect(fitLightboxPhoto(318, 236, 1000, 800)).toEqual({ width: 1000, height: 742 });
  });

  it('scales a large photo down to the limiting side', () => {
    expect(fitLightboxPhoto(4000, 3000, 400, 800)).toEqual({ width: 400, height: 300 });
  });

  it('falls back to the box when the size is unknown', () => {
    expect(fitLightboxPhoto(0, 0, 400, 300)).toEqual({ width: 400, height: 300 });
  });
});

describe('stepLightboxIndex', () => {
  it('moves forward and back', () => {
    expect(stepLightboxIndex(1, 1, 4)).toBe(2);
    expect(stepLightboxIndex(2, -1, 4)).toBe(1);
  });

  it('wraps at both ends', () => {
    expect(stepLightboxIndex(3, 1, 4)).toBe(0);
    expect(stepLightboxIndex(0, -1, 4)).toBe(3);
  });

  it('stays at 0 for a single photo or none', () => {
    expect(stepLightboxIndex(0, 1, 1)).toBe(0);
    expect(stepLightboxIndex(0, -1, 0)).toBe(0);
  });
});
