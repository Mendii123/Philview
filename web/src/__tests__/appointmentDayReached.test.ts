import { describe, it, expect } from 'vitest';
import { appointmentDayReached } from '@/lib/appointmentTime';

// 2026-10-18 01:00 PHT is still 2026-10-17 in UTC: the check must use Philippine time.
const now = new Date('2026-10-17T17:00:00Z');

describe('appointmentDayReached', () => {
  it('allows the appointment day itself and any day before today', () => {
    expect(appointmentDayReached('2026-10-18', now)).toBe(true);
    expect(appointmentDayReached('2026-10-01', now)).toBe(true);
  });

  it('refuses a future day', () => {
    expect(appointmentDayReached('2026-10-28', now)).toBe(false);
    expect(appointmentDayReached('2026-10-19', now)).toBe(false);
  });

  it('does not block a date it cannot read', () => {
    expect(appointmentDayReached('Oct 28', now)).toBe(true);
  });
});
