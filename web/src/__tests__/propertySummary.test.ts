import { describe, expect, it } from 'vitest';
import { propertyStatusCounts } from '@/lib/propertySummary';

describe('propertyStatusCounts (M12)', () => {
  it('counts every status and the total', () => {
    const counts = propertyStatusCounts([{ status: 'Available' }, { status: 'Reserved' }, { status: 'Reserved' }, { status: 'Sold' }, {}]);
    expect(counts.total).toBe(5);
    expect(counts.byStatus).toEqual([
      { status: 'Available', count: 1 },
      { status: 'Reserved', count: 2 },
      { status: 'Sold', count: 1 },
    ]);
  });
});
