import { describe, expect, it } from 'vitest';
import { formatSpan, timeToResolution } from '@/lib/timeToResolution';

describe('formatSpan', () => {
  it('reads minutes, hours and days', () => {
    expect(formatSpan(45 * 60_000)).toBe('45 min');
    expect(formatSpan(200 * 60_000)).toBe('3 h 20 min');
    expect(formatSpan(24 * 3_600_000)).toBe('1 day');
    expect(formatSpan(52 * 3_600_000)).toBe('2 days 4 h');
  });
});

describe('timeToResolution', () => {
  const createdAt = new Date('2026-10-24T01:00:00Z');
  it('measures a resolved inquiry from creation to resolution', () => {
    expect(timeToResolution({ createdAt, resolvedAt: new Date('2026-10-24T04:20:00Z'), status: 'Resolved' })).toBe('Resolved in 3 h 20 min');
  });
  it('says how long an open one has waited', () => {
    expect(timeToResolution({ createdAt, status: 'New' }, new Date('2026-10-26T01:00:00Z'))).toBe('Open 2 days');
  });
  it('falls back to the answer time, then the last update, for older records', () => {
    expect(timeToResolution({ createdAt, respondedAt: new Date('2026-10-24T02:00:00Z'), status: 'Resolved' })).toBe('Resolved in 1 h');
    expect(timeToResolution({ createdAt, updatedAt: new Date('2026-10-24T01:45:00Z'), status: 'Resolved' })).toBe('Resolved in 45 min');
  });

  it('says nothing without the times it needs', () => {
    expect(timeToResolution({ status: 'New' })).toBeNull();
    expect(timeToResolution({ createdAt, status: 'Resolved' })).toBeNull();
  });
});
