import { describe, it, expect } from 'vitest';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { statusFromRecords } = require('../../scripts/fix-unit-status.js') as {
  statusFromRecords: (id: string, schedules: object[], transactions: object[]) => string;
};

describe('fix-unit-status: a house reads what its records say (team QA 2026-10-26)', () => {
  it('schedule -> Sold, reservation only -> Reserved, neither -> Available', () => {
    expect(statusFromRecords('h', [{ propertyId: 'h' }], [])).toBe('Sold');
    expect(statusFromRecords('h', [], [{ propertyId: 'h', type: 'reservation', status: 'completed' }])).toBe('Reserved');
    expect(statusFromRecords('h', [], [{ propertyId: 'h', type: 'payment', status: 'completed' }])).toBe('Reserved');
    expect(statusFromRecords('h', [], [{ propertyId: 'h', type: 'refund', status: 'completed' }])).toBe('Available');
    expect(statusFromRecords('h', [{ propertyId: 'x' }], [{ propertyId: 'x', type: 'reservation' }])).toBe('Available');
  });

  it('a reservation released by an unlink, or not completed, holds nothing', () => {
    expect(statusFromRecords('h', [], [{ propertyId: 'h', type: 'reservation', releasedAt: new Date() }])).toBe('Available');
    expect(statusFromRecords('h', [], [{ propertyId: 'h', type: 'reservation', status: 'cancelled' }])).toBe('Available');
  });
});
