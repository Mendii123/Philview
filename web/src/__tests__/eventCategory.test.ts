import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { EVENT_CATEGORIES, parseEventCategory } from '@/lib/eventCategory';
import { teamEventRows } from '@/lib/marketingCalendar';
import type { MarketingEventRecord } from '@/lib/marketingEvents';

const source = (relativePath: string) => readFileSync(join(process.cwd(), relativePath), 'utf8');

/** Team QA 2026-10-27 (QC-14, Bench: "category on the booking"). */
describe('Venues & Events category', () => {
  it('reads only the three known values', () => {
    expect(EVENT_CATEGORIES).toEqual(['event', 'venue_booking', 'consultation']);
    expect(parseEventCategory('venue_booking')).toBe('venue_booking');
    expect(parseEventCategory('Venue booking')).toBeUndefined();
    expect(parseEventCategory(3)).toBeUndefined();
  });

  it('the customer must choose one on a Venues & Events booking', () => {
    const client = source('src/components/dashboards/ClientDashboard.tsx');
    expect(client).toMatch(/venuesRequest && !eventCategory/);
    expect(client).toMatch(/eventCategory: getDepartmentForType\(typeValue\) === 'marketing' \? categoryValue : undefined/);
  });

  it('every marketing booking lands on Appointments, labelled; Events is the team calendar (batch 5, QE-4)', () => {
    const marketing = source('src/components/dashboards/MarketingCoordinatorDashboard.tsx');
    expect(marketing).toMatch(/const appointmentRequests = marketingAppointments;/);
    expect(marketing).toMatch(/\{appointmentRequests\.map\(/);
    expect(marketing).toMatch(/<Badge variant="outline">\{EVENT_CATEGORY_SHORT\[appointment\.eventCategory\]\}<\/Badge>/);
    // The event and venue bookings brought their Decline and Mark Complete with them.
    expect(marketing).toMatch(/changeStatus\(appointment, 'Cancelled'/);
    expect(marketing).toMatch(/changeStatus\(appointment, 'Completed'/);
    expect(marketing).not.toMatch(/marketingModuleFor|eventRequests/);
  });
});

describe('teamEventRows (the Events page)', () => {
  const ev = (id: string, type: string, startAt: string, status = 'Confirmed', endAt = ''): MarketingEventRecord =>
    ({ id, title: id, type, startAt, endAt, status, assignedTo: 'm' }) as MarketingEventRecord;
  const now = new Date('2026-10-27T12:00:00+08:00');

  it('keeps only Event entries, upcoming first, then past; each group by event date when none has a creation stamp', () => {
    const rows = teamEventRows([
      ev('late', 'Event', '2026-12-01T10:00:00+08:00'),
      ev('meeting', 'Customer Meeting', '2026-11-01T10:00:00+08:00'),
      ev('soon', 'Event', '2026-11-01T10:00:00+08:00'),
      ev('old', 'Event', '2026-09-01T10:00:00+08:00'),
      ev('older', 'Event', '2026-08-01T10:00:00+08:00'),
      ev('cancelled', 'Event', '2026-11-15T10:00:00+08:00', 'Cancelled'),
      ev('bad', 'Event', 'not a date'),
    ], now);
    expect(rows.map((r) => r.event.id)).toEqual(['late', 'soon', 'cancelled', 'old', 'older']);
    expect(rows.filter((r) => r.upcoming).map((r) => r.event.id)).toEqual(['late', 'soon']);
  });

  it('puts the newest-created event on top of its group', () => {
    const made = (id: string, startAt: string, createdAt: string) => ({ ...ev(id, 'Event', startAt), createdAt });
    const rows = teamEventRows([
      made('first-made', '2026-11-02T10:00:00+08:00', '2026-10-01T00:00:00Z'),
      made('just-made', '2026-12-20T10:00:00+08:00', '2026-10-26T00:00:00Z'),
    ], now);
    expect(rows.map((r) => r.event.id)).toEqual(['just-made', 'first-made']);
  });

  it('an event still running counts as upcoming until it ends', () => {
    const rows = teamEventRows([ev('running', 'Event', '2026-10-27T09:00:00+08:00', 'Confirmed', '2026-10-27T18:00:00+08:00')], now);
    expect(rows[0]!.upcoming).toBe(true);
  });
});
