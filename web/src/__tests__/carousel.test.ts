import { describe, it, expect } from 'vitest';
import { wrapIndex, slideOffset, swipeStep } from '@/lib/carousel';

describe('wrapIndex', () => {
  it('wraps forward past the end and backward past the start', () => {
    expect(wrapIndex(3, 3)).toBe(0);
    expect(wrapIndex(-1, 3)).toBe(2);
    expect(wrapIndex(1, 3)).toBe(1);
    expect(wrapIndex(7, 3)).toBe(1);
  });
});

describe('slideOffset', () => {
  it('puts the active slide at 0, the next on the right, the previous on the left', () => {
    expect(slideOffset(1, 1, 3)).toBe(0);
    expect(slideOffset(2, 1, 3)).toBe(1);
    expect(slideOffset(0, 1, 3)).toBe(-1);
  });

  it('wraps: from the last slide, the first one waits on the right', () => {
    expect(slideOffset(0, 2, 3)).toBe(1);
    expect(slideOffset(1, 2, 3)).toBe(-1);
  });

  it('with more slides, the far ones sit off to either side', () => {
    expect(slideOffset(3, 0, 5)).toBe(-2);
    expect(slideOffset(2, 0, 5)).toBe(2);
  });
});

describe('swipeStep', () => {
  it('a leftward swipe goes to the next slide, a rightward one to the previous', () => {
    expect(swipeStep(-80, 5)).toBe(1);
    expect(swipeStep(80, -5)).toBe(-1);
  });

  it('a short drag or a mostly vertical one (page scroll) is ignored', () => {
    expect(swipeStep(-20, 0)).toBe(0);
    expect(swipeStep(-60, 120)).toBe(0);
  });
});
