import { describe, expect, it } from 'vitest';
import { phoneNumberProblem, typePhoneNumber } from '@/lib/phoneNumber';

describe('typePhoneNumber', () => {
  it('keeps digits only and stops at 11', () => {
    expect(typePhoneNumber('0917 123 4567')).toBe('09171234567');
    expect(typePhoneNumber('0999999999999999999')).toBe('09999999999');
    expect(typePhoneNumber('+63 917-abc')).toBe('63917');
  });
});

describe('phoneNumberProblem', () => {
  it('allows empty and exactly 11 digits', () => {
    expect(phoneNumberProblem('')).toBeNull();
    expect(phoneNumberProblem('09171234567')).toBeNull();
  });
  it('refuses anything else', () => {
    expect(phoneNumberProblem('0917123456')).toMatch(/11-digit/);
    expect(phoneNumberProblem('0917 123 4567')).toMatch(/11-digit/);
  });
});
