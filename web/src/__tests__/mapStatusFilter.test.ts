import { describe, it, expect } from 'vitest';
import { isStatusShown, type MapStatus } from '@/lib/mapStatusFilter';

describe('estate map status filter (team QA 2026-10-26)', () => {
  const onlySold = new Set<MapStatus>(['Sold']);

  it('matches house and lot spellings alike', () => {
    expect(isStatusShown('Sold', onlySold)).toBe(true);
    expect(isStatusShown('sold', onlySold)).toBe(true);
    expect(isStatusShown('Available', onlySold)).toBe(false);
    expect(isStatusShown('reserved', onlySold)).toBe(false);
  });

  it('always draws a status outside the three', () => {
    expect(isStatusShown('not-available', new Set())).toBe(true);
    expect(isStatusShown(undefined, new Set())).toBe(true);
  });
});
