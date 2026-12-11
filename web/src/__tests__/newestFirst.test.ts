import { describe, expect, it } from 'vitest';
import { newestFirst, recordTime } from '@/lib/newestFirst';

describe('newestFirst', () => {
  it('puts the newest record first, whatever form its time is stored in', () => {
    const rows = [
      { id: 'a', createdAt: new Date('2026-10-01T00:00:00Z') },
      { id: 'b', createdAt: '2026-10-21T09:00:00Z' },
      { id: 'c', createdAt: { toDate: () => new Date('2026-10-10T00:00:00Z') } },
      { id: 'd', submittedAt: '2026-10-15T00:00:00Z' },
    ];
    expect(newestFirst(rows).map((r) => r.id)).toEqual(['b', 'd', 'c', 'a']);
  });

  it('keeps records with no time in their order, at the end, and leaves the input alone', () => {
    const rows = [{ id: 'x' }, { id: 'y', date: '2026-10-02' }, { id: 'z' }];
    expect(newestFirst(rows).map((r) => r.id)).toEqual(['y', 'x', 'z']);
    expect(rows.map((r) => r.id)).toEqual(['x', 'y', 'z']);
    expect(recordTime({})).toBe(0);
  });

  it('never ranks a booking by its visit date, and reads millis, {seconds} and joinDate', () => {
    expect(recordTime({ date: '2026-12-25', time: '10:00' })).toBe(0);
    expect(recordTime({ createdAt: 1_700_000_000_000 })).toBe(1_700_000_000_000);
    expect(recordTime({ createdAt: { seconds: 1_700_000_000 } })).toBe(1_700_000_000_000);
    expect(recordTime({ joinDate: '2026-11-01' })).toBe(Date.parse('2026-11-01'));
    expect(recordTime({ createdAt: 0 })).toBe(0);
  });
});
