import { describe, expect, it } from 'vitest';
import { firstBookableDate, isWeekendDate } from '@/lib/appointmentTime';

// Instants are UTC; Manila is UTC+8.
describe('firstBookableDate (team QA 2026-10-25)', () => {
  it('is today on a weekday before 5:00 PM Manila', () => {
    expect(firstBookableDate(new Date('2026-10-26T03:00:00Z'))).toBe('2026-10-26'); // Mon 11:00
  });
  it('moves to the next weekday after 5:00 PM Manila', () => {
    expect(firstBookableDate(new Date('2026-10-26T09:30:00Z'))).toBe('2026-10-27'); // Mon 17:30
    expect(firstBookableDate(new Date('2026-10-23T10:00:00Z'))).toBe('2026-10-26'); // Fri 18:00
  });
  it('skips the weekend, including Saturday 10 PM from the QA report', () => {
    expect(firstBookableDate(new Date('2026-10-24T14:00:00Z'))).toBe('2026-10-26'); // Sat 22:00
    expect(firstBookableDate(new Date('2026-10-25T02:00:00Z'))).toBe('2026-10-26'); // Sun 10:00
  });
});

describe('isWeekendDate', () => {
  it('knows Saturday and Sunday', () => {
    expect(isWeekendDate('2026-10-24')).toBe(true);
    expect(isWeekendDate('2026-10-25')).toBe(true);
    expect(isWeekendDate('2026-10-26')).toBe(false);
  });
});
