import { describe, it, expect } from 'vitest';
import {
  findAppointmentConflicts,
  mergeMarketingCalendarItems,
  ongoingMarketingEvents,
  upcomingFollowUps,
} from '@/lib/marketingCalendar';
import type { AppointmentRecord } from '@/lib/appointments';
import type { MarketingEventRecord } from '@/lib/marketingEvents';

const appt = (overrides: Partial<AppointmentRecord> = {}): AppointmentRecord => ({
  id: 'a1',
  userId: 'u1',
  clientName: 'Maria Santos',
  clientEmail: 'maria@test.com',
  propertyId: '',
  propertyName: '',
  date: '2026-10-01',
  time: '14:00',
  status: 'Pending',
  type: 'Venues & Events Consultation',
  department: 'marketing',
  ...overrides,
});

const event = (overrides: Partial<MarketingEventRecord> = {}): MarketingEventRecord => ({
  id: 'e1',
  title: 'Garden wedding',
  type: 'Event',
  startAt: '2026-10-01T10:00:00+08:00',
  endAt: '2026-10-01T12:00:00+08:00',
  status: 'Confirmed',
  assignedTo: 'coordinator-uid',
  ...overrides,
});

// Appointments are placed on the grid in the browser's local time, so the overlapping entries
// are built from local components too; the test then holds in any time zone.
const local = (hour: number, minute = 0) => new Date(2026, 9, 1, hour, minute).toISOString();

describe('findAppointmentConflicts (§7.5 confirm based on availability)', () => {
  const pending = appt({ id: 'req', time: '14:00' });

  it('flags a live coordinator entry overlapping the one-hour block', () => {
    const items = mergeMarketingCalendarItems([pending], [event({ startAt: local(14, 30), endAt: local(16) })]);
    expect(findAppointmentConflicts(pending, items).map((item) => item.id)).toEqual(['e1']);
  });

  it('flags another confirmed marketing appointment in the same slot, but not a pending one', () => {
    const items = mergeMarketingCalendarItems(
      [pending, appt({ id: 'booked', status: 'Confirmed' }), appt({ id: 'waiting', status: 'Pending' })],
      []
    );
    expect(findAppointmentConflicts(pending, items).map((item) => item.id)).toEqual(['booked']);
  });

  it('ignores the appointment itself, released entries and adjacent slots', () => {
    const items = mergeMarketingCalendarItems(
      [pending],
      [
        event({ id: 'cancelled', status: 'Cancelled', startAt: local(14), endAt: local(15) }),
        event({ id: 'before', startAt: local(13), endAt: local(14) }),
        event({ id: 'after', startAt: local(15), endAt: local(16) }),
      ]
    );
    expect(findAppointmentConflicts(pending, items)).toEqual([]);
  });

  it('cannot place an appointment without a date, so reports nothing rather than guessing', () => {
    const items = mergeMarketingCalendarItems([], [event({ startAt: local(14), endAt: local(15) })]);
    expect(findAppointmentConflicts(appt({ date: '' }), items)).toEqual([]);
  });
});

describe('ongoingMarketingEvents (§7.5)', () => {
  const now = new Date('2026-10-01T11:00:00+08:00');

  it('lists entries under way now or starting later today, soonest first', () => {
    const result = ongoingMarketingEvents(
      [
        event({ id: 'later-today', startAt: '2026-10-01T18:00:00+08:00', endAt: '2026-10-01T20:00:00+08:00' }),
        event({ id: 'now' }),
        // A multi-day fair that began yesterday is still in progress.
        event({ id: 'fair', startAt: '2026-09-30T09:00:00+08:00', endAt: '2026-10-02T17:00:00+08:00' }),
        event({ id: 'tomorrow', startAt: '2026-10-02T10:00:00+08:00', endAt: '2026-10-02T11:00:00+08:00' }),
      ],
      now
    );
    expect(result.map((item) => item.id)).toEqual(['fair', 'now', 'later-today']);
  });

  it('uses the Philippine day: 7 AM Manila is still "today" though it is the previous UTC day', () => {
    const early = event({ id: 'early', startAt: '2026-10-01T07:00:00+08:00', endAt: '2026-10-01T08:00:00+08:00' });
    expect(ongoingMarketingEvents([early], now).map((item) => item.id)).toEqual(['early']);
  });

  it('leaves out cancelled or finished entries and follow-ups', () => {
    const result = ongoingMarketingEvents(
      [
        event({ id: 'cancelled', status: 'Cancelled' }),
        event({ id: 'done', status: 'Completed' }),
        event({ id: 'call', type: 'Follow-up' }),
      ],
      now
    );
    expect(result).toEqual([]);
  });
});

describe('upcomingFollowUps (§7.5)', () => {
  const now = new Date('2026-10-01T11:00:00+08:00');

  it('lists open follow-ups from today on, soonest first', () => {
    const followUp = (id: string, startAt: string, status: MarketingEventRecord['status'] = 'Pending') =>
      event({ id, type: 'Follow-up', startAt, endAt: startAt, status });
    const result = upcomingFollowUps(
      [
        followUp('next-week', '2026-10-08T09:00:00+08:00'),
        followUp('this-morning', '2026-10-01T08:00:00+08:00'),
        followUp('yesterday', '2026-09-30T09:00:00+08:00'),
        followUp('done', '2026-10-02T09:00:00+08:00', 'Completed'),
        event({ id: 'not-a-follow-up', startAt: '2026-10-02T09:00:00+08:00' }),
      ],
      now
    );
    expect(result.map((item) => item.id)).toEqual(['this-morning', 'next-week']);
  });
});
