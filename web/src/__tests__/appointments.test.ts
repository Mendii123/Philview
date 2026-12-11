import { vi } from 'vitest';

vi.mock('firebase/firestore', () => ({
  addDoc: vi.fn(),
  collection: vi.fn(() => 'col-ref'),
  deleteDoc: vi.fn(),
  doc: vi.fn(() => ({ id: 'appt-1' })),
  getDocs: vi.fn(),
  query: vi.fn(),
  updateDoc: vi.fn(),
  where: vi.fn(),
  serverTimestamp: vi.fn(() => 'SERVER_TS'),
}));

vi.mock('@/lib/firebaseClient', () => ({
  db: {},
}));

vi.mock('@/lib/notifications', () => ({
  createNotification: vi.fn().mockResolvedValue(undefined),
  createNotificationsForRole: vi.fn().mockResolvedValue(undefined),
}));

import { describe, it, expect } from 'vitest';
import {
  formatAppointmentTime,
  isAppointmentPast,
  isAwaitingOverdueConfirmation,
  sortByConfirmationUrgency,
  type AppointmentRecord,
} from '@/lib/appointments';

type AppointmentStatus = AppointmentRecord['status'];

describe('formatAppointmentTime', () => {
  it('formats morning hours', () => {
    expect(formatAppointmentTime('09:00')).toBe('9:00 AM');
  });

  it('formats afternoon hours', () => {
    expect(formatAppointmentTime('15:00')).toBe('3:00 PM');
  });

  it('formats noon as 12 PM', () => {
    expect(formatAppointmentTime('12:00')).toBe('12:00 PM');
  });

  it('formats midnight as 12 AM', () => {
    expect(formatAppointmentTime('00:00')).toBe('12:00 AM');
  });

  it('preserves minutes', () => {
    expect(formatAppointmentTime('14:30')).toBe('2:30 PM');
  });

  it('returns the input unchanged when it does not match HH:MM', () => {
    expect(formatAppointmentTime('10am')).toBe('10am');
    expect(formatAppointmentTime('')).toBe('');
    expect(formatAppointmentTime('25:00')).toBe('25:00');
  });
});

describe('isAppointmentPast', () => {
  // B42: neither platform filtered appointments by date, so a slot weeks in the past still
  // counted as "Upcoming". These pin the same rules Android's util/Appointments.kt uses.
  const now = new Date(2026, 7, 11, 12, 0); // 2026-08-11 12:00 local

  it('treats an earlier slot today as past and a later one as upcoming', () => {
    expect(isAppointmentPast('2026-08-11', '09:00', now)).toBe(true);
    expect(isAppointmentPast('2026-08-11', '18:00', now)).toBe(false);
  });

  it('treats yesterday as past and tomorrow as upcoming', () => {
    expect(isAppointmentPast('2026-08-10', '23:59', now)).toBe(true);
    expect(isAppointmentPast('2026-08-12', '00:01', now)).toBe(false);
  });

  it('treats a missing time as end of day, so today stays upcoming', () => {
    expect(isAppointmentPast('2026-08-11', '', now)).toBe(false);
    expect(isAppointmentPast('2026-08-10', '', now)).toBe(true);
  });

  it('never treats an unparseable date as past, so nothing is silently hidden', () => {
    expect(isAppointmentPast('', '10:00', now)).toBe(false);
    expect(isAppointmentPast('not-a-date', '10:00', now)).toBe(false);
    expect(isAppointmentPast(undefined, undefined, now)).toBe(false);
  });

  it('falls back to end of day on an unparseable time rather than failing the check', () => {
    expect(isAppointmentPast('2026-08-11', 'half past ten', now)).toBe(false);
    expect(isAppointmentPast('2026-08-09', 'half past ten', now)).toBe(true);
  });
});

describe('isAwaitingOverdueConfirmation', () => {
  // B43: nothing retires a request nobody actioned, so Pendings from May were still Pending in
  // August. This is the staff-side signal; it deliberately never mutates the record.
  const now = new Date(2026, 7, 11, 12, 0); // 2026-08-11 12:00 local
  const appt = (status: AppointmentStatus, date: string, time = '10:00') => ({ status, date, time });

  it('flags a Pending request whose slot has passed', () => {
    expect(isAwaitingOverdueConfirmation(appt('Pending', '2026-07-28'), now)).toBe(true);
  });

  it('leaves a Pending request in the future alone', () => {
    expect(isAwaitingOverdueConfirmation(appt('Pending', '2026-08-20'), now)).toBe(false);
  });

  it('only ever flags Pending — an actioned request is not overdue however old', () => {
    expect(isAwaitingOverdueConfirmation(appt('Confirmed', '2026-05-31'), now)).toBe(false);
    expect(isAwaitingOverdueConfirmation(appt('Cancelled', '2026-05-31'), now)).toBe(false);
    expect(isAwaitingOverdueConfirmation(appt('Completed', '2026-05-31'), now)).toBe(false);
  });

  it('never flags an unparseable date, inheriting isAppointmentPast safe failure', () => {
    expect(isAwaitingOverdueConfirmation(appt('Pending', ''), now)).toBe(false);
    expect(isAwaitingOverdueConfirmation(appt('Pending', 'not-a-date'), now)).toBe(false);
  });
});

describe('sortByConfirmationUrgency', () => {
  const now = new Date(2026, 7, 11, 12, 0);
  const appt = (id: string, status: AppointmentStatus, date: string) =>
    ({ id, status, date, time: '10:00' });

  it('lifts overdue-pending requests to the front', () => {
    // The request that prompted B43 was last of seventeen, so position is the whole point.
    const sorted = sortByConfirmationUrgency(
      [appt('future', 'Pending', '2026-08-20'), appt('done', 'Completed', '2026-05-31'), appt('overdue', 'Pending', '2026-07-28')],
      now,
    );
    expect(sorted.map((a) => a.id)).toEqual(['overdue', 'future', 'done']);
  });

  it('is stable — everything else keeps the order it came in', () => {
    const sorted = sortByConfirmationUrgency(
      [appt('a', 'Confirmed', '2026-05-01'), appt('b', 'Pending', '2026-08-20'), appt('c', 'Completed', '2026-04-01')],
      now,
    );
    expect(sorted.map((a) => a.id)).toEqual(['a', 'b', 'c']);
  });

  it('preserves relative order among several overdue requests', () => {
    const sorted = sortByConfirmationUrgency(
      [appt('x', 'Pending', '2026-07-15'), appt('ok', 'Confirmed', '2026-08-20'), appt('y', 'Pending', '2026-05-31')],
      now,
    );
    expect(sorted.map((a) => a.id)).toEqual(['x', 'y', 'ok']);
  });

  it('returns a new array rather than sorting the caller in place', () => {
    const input = [appt('future', 'Pending', '2026-08-20'), appt('overdue', 'Pending', '2026-07-28')];
    const sorted = sortByConfirmationUrgency(input, now);
    expect(input.map((a) => a.id)).toEqual(['future', 'overdue']);
    expect(sorted.map((a) => a.id)).toEqual(['overdue', 'future']);
  });
});
