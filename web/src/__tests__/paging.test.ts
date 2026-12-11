import { describe, expect, it } from 'vitest';
import { pageOf } from '@/lib/paging';

const items = Array.from({ length: 217 }, (_, i) => i + 1);

describe('pageOf', () => {
  it('cuts a page and reports its range', () => {
    expect(pageOf(items, 1, 10)).toMatchObject({ page: 1, pageCount: 22, from: 1, to: 10 });
    expect(pageOf(items, 22, 10)).toMatchObject({ rows: [211, 212, 213, 214, 215, 216, 217], from: 211, to: 217 });
  });
  it('clamps a page past either end', () => {
    expect(pageOf(items, 99, 10).page).toBe(22);
    expect(pageOf(items, 0, 10).page).toBe(1);
  });
  it('handles an empty list', () => {
    expect(pageOf([], 3, 10)).toMatchObject({ rows: [], page: 1, pageCount: 1, from: 0, to: 0 });
  });
});
