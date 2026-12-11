import { describe, expect, it } from 'vitest';
import { pageSlice } from '@/lib/previewList';

const rows = Array.from({ length: 19 }, (_, i) => i);

describe('pageSlice', () => {
  it('cuts pages of the given size and counts them', () => {
    expect(pageSlice(rows, 1, 8)).toEqual({ visible: [0, 1, 2, 3, 4, 5, 6, 7], page: 1, pageCount: 3 });
    expect(pageSlice(rows, 3, 8).visible).toEqual([16, 17, 18]);
  });

  it('clamps an out-of-range page (a filter shrank the list)', () => {
    expect(pageSlice(rows, 9, 8).page).toBe(3);
    expect(pageSlice(rows, 0, 8).page).toBe(1);
    expect(pageSlice([], 4, 8)).toEqual({ visible: [], page: 1, pageCount: 1 });
  });
});
