import { describe, expect, it } from 'vitest';
import { APPOINTMENT_SLOT_TAKEN, appointmentSlotProblem, hasOwnAppointmentAt } from '@/lib/appointmentTime';

// Wednesday 2026-10-21, 10:00 in Manila (02:00 UTC).
const NOW = new Date('2026-10-21T02:00:00Z');

describe('appointmentSlotProblem', () => {
  it('accepts a weekday time inside office hours, later than now', () => {
    expect(appointmentSlotProblem('2026-10-21', '10:30', NOW)).toBeNull();
    expect(appointmentSlotProblem('2026-10-23', '08:00', NOW)).toBeNull();
    expect(appointmentSlotProblem('2026-10-23', '17:00', NOW)).toBeNull();
  });

  it('refuses times outside 8:00 AM to 5:00 PM (the mock defense booked 2:00 AM)', () => {
    expect(appointmentSlotProblem('2026-10-28', '02:00', NOW)).toMatch(/office hours/);
    expect(appointmentSlotProblem('2026-10-28', '07:59', NOW)).toMatch(/office hours/);
    expect(appointmentSlotProblem('2026-10-28', '17:30', NOW)).toMatch(/office hours/);
  });

  it('refuses Saturday and Sunday', () => {
    expect(appointmentSlotProblem('2026-10-24', '10:00', NOW)).toMatch(/office hours/);
    expect(appointmentSlotProblem('2026-10-25', '10:00', NOW)).toMatch(/office hours/);
  });

  it('refuses a time already past in Manila', () => {
    expect(appointmentSlotProblem('2026-10-21', '10:00', NOW)).toMatch(/already passed/);
    expect(appointmentSlotProblem('2026-10-20', '14:00', NOW)).toMatch(/already passed/);
  });

  it('refuses malformed input', () => {
    expect(appointmentSlotProblem('', '10:00', NOW)).toMatch(/valid/);
    expect(appointmentSlotProblem('2026-10-28', '10am', NOW)).toMatch(/valid/);
  });
});

describe('hasOwnAppointmentAt', () => {
  const held = [{ date: '2026-11-09', time: '10:00', status: 'Pending' }, { date: '2026-11-10', time: '10:00', status: 'Cancelled' }];
  it('finds a live appointment in the slot and ignores a cancelled one', () => {
    expect(hasOwnAppointmentAt(held, '2026-11-09', '10:00')).toBe(true);
    expect(hasOwnAppointmentAt(held, '2026-11-09', '11:00')).toBe(false);
    expect(hasOwnAppointmentAt(held, '2026-11-10', '10:00')).toBe(false);
  });
  it('keeps the wording Android mirrors', () => {
    expect(APPOINTMENT_SLOT_TAKEN).toBe('You already have an appointment at that date and time.');
  });
});
