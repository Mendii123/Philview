import { describe, it, expect } from 'vitest';
import { appointmentTimeSlots, formatTimeSlot } from '@/lib/appointmentTime';

describe('appointmentTimeSlots', () => {
  it('offers every half hour from 8:00 AM to 5:00 PM', () => {
    const slots = appointmentTimeSlots();
    expect(slots[0]).toBe('08:00');
    expect(slots.at(-1)).toBe('17:00');
    expect(slots).toHaveLength(19);
  });

  it('keeps a prefilled time that is not on the list, in order, so the picker shows what the form holds', () => {
    const slots = appointmentTimeSlots('20:00');
    expect(slots.at(-1)).toBe('20:00');
    expect(appointmentTimeSlots('10:15')).toContain('10:15');
    expect(appointmentTimeSlots('10:00')).toHaveLength(19);
  });

  it('ignores a value that is not a time', () => {
    expect(appointmentTimeSlots('8pm')).toHaveLength(19);
  });
});

describe('formatTimeSlot', () => {
  it('labels in 12-hour time', () => {
    expect(formatTimeSlot('08:00')).toBe('8:00 AM');
    expect(formatTimeSlot('12:30')).toBe('12:30 PM');
    expect(formatTimeSlot('17:00')).toBe('5:00 PM');
  });
});
