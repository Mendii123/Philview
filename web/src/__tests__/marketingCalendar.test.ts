import { describe, it, expect } from 'vitest';
import { mergeMarketingCalendarItems, findVenueConflicts, type CalendarItem } from '@/lib/marketingCalendar';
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
  title: 'Follow-up call',
  type: 'Follow-up',
  startAt: '2026-10-01T15:00:00.000Z',
  endAt: '2026-10-01T15:30:00.000Z',
  status: 'Pending',
  assignedTo: 'coordinator-uid',
  ...overrides,
});

describe('mergeMarketingCalendarItems', () => {
  it('includes marketing-department appointments and marketingEvents, sorted by start time', () => {
    const items = mergeMarketingCalendarItems(
      [appt({ id: 'later', date: '2026-10-02', time: '09:00' })],
      [event({ id: 'earlier', startAt: '2026-10-01T15:00:00.000Z', endAt: '2026-10-01T15:30:00.000Z' })]
    );
    expect(items.map((i) => i.id)).toEqual(['earlier', 'later']);
    expect(items.find((i) => i.id === 'earlier')?.source).toBe('marketingEvent');
    expect(items.find((i) => i.id === 'later')?.source).toBe('appointment');
  });

  it('drops appointments outside the marketing department', () => {
    const items = mergeMarketingCalendarItems([appt({ department: 'broker' })], []);
    expect(items).toEqual([]);
  });

  it('drops an appointment with an unparseable date rather than crashing the grid', () => {
    const items = mergeMarketingCalendarItems([appt({ date: '' })], []);
    expect(items).toEqual([]);
  });

  it('synthesizes a one-hour block for an appointment, which has no stored duration', () => {
    const items = mergeMarketingCalendarItems([appt({ date: '2026-10-01', time: '14:00' })], []);
    const durationMs = items[0].end.getTime() - items[0].start.getTime();
    expect(durationMs).toBe(60 * 60 * 1000);
  });
});

describe('findVenueConflicts', () => {
  const asItem = (id: string, venueId: string, start: string, end: string): CalendarItem => ({
    id,
    source: 'marketingEvent',
    title: id,
    start: new Date(start),
    end: new Date(end),
    venueId,
    status: 'Pending',
    raw: event({ id, venueId }),
  });

  it('flags an overlapping booking at the same venue', () => {
    const existing = [asItem('existing', 'venue-1', '2026-10-01T14:00:00.000Z', '2026-10-01T17:00:00.000Z')];
    const conflicts = findVenueConflicts(
      { venueId: 'venue-1', start: new Date('2026-10-01T16:00:00.000Z'), end: new Date('2026-10-01T18:00:00.000Z') },
      existing
    );
    expect(conflicts).toHaveLength(1);
  });

  it('does not flag a non-overlapping booking at the same venue', () => {
    const existing = [asItem('existing', 'venue-1', '2026-10-01T14:00:00.000Z', '2026-10-01T17:00:00.000Z')];
    const conflicts = findVenueConflicts(
      { venueId: 'venue-1', start: new Date('2026-10-01T17:00:00.000Z'), end: new Date('2026-10-01T18:00:00.000Z') },
      existing
    );
    expect(conflicts).toHaveLength(0);
  });

  it('never flags a candidate with no venue', () => {
    const existing = [asItem('existing', 'venue-1', '2026-10-01T14:00:00.000Z', '2026-10-01T17:00:00.000Z')];
    const conflicts = findVenueConflicts(
      { start: new Date('2026-10-01T14:00:00.000Z'), end: new Date('2026-10-01T17:00:00.000Z') },
      existing
    );
    expect(conflicts).toHaveLength(0);
  });

  it('ignores a different venue entirely', () => {
    const existing = [asItem('existing', 'venue-1', '2026-10-01T14:00:00.000Z', '2026-10-01T17:00:00.000Z')];
    const conflicts = findVenueConflicts(
      { venueId: 'venue-2', start: new Date('2026-10-01T14:00:00.000Z'), end: new Date('2026-10-01T17:00:00.000Z') },
      existing
    );
    expect(conflicts).toHaveLength(0);
  });

  it('excludes the candidate itself when editing an existing event', () => {
    const existing = [asItem('self', 'venue-1', '2026-10-01T14:00:00.000Z', '2026-10-01T17:00:00.000Z')];
    const conflicts = findVenueConflicts(
      { venueId: 'venue-1', start: new Date('2026-10-01T14:00:00.000Z'), end: new Date('2026-10-01T17:00:00.000Z'), excludeId: 'self' },
      existing
    );
    expect(conflicts).toHaveLength(0);
  });
});
