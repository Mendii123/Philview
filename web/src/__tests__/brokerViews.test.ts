import { describe, it, expect } from 'vitest';
import { brokerAppointmentsToday, customerPropertyRows } from '@/lib/brokerViews';
import type { AppointmentRecord } from '@/lib/appointments';
import type { InquiryRecord } from '@/lib/inquiries';
import type { PropertyRecord } from '@/lib/properties';

const appt = (overrides: Partial<AppointmentRecord>): AppointmentRecord => ({
  id: 'a',
  userId: 'c1',
  clientName: 'Maria',
  clientEmail: '',
  propertyId: 'p1',
  propertyName: 'Villa',
  date: '2026-10-19',
  time: '10:00',
  status: 'Pending',
  type: 'Viewing',
  ...overrides,
});

const property = (id: string, name: string): PropertyRecord => ({
  id,
  name,
  location: 'Malolos',
  coordinates: { lat: 0, lng: 0 },
  price: 1000,
  type: 'House',
  status: 'Available',
  description: '',
  image: '',
  features: [],
});

describe('brokerAppointmentsToday (§7.3)', () => {
  // 00:30 on 19 Oct in Manila is still 18 Oct in UTC: the Philippine day must win.
  const now = new Date('2026-10-19T00:30:00+08:00');

  it("lists the broker department's appointments dated today in Manila, soonest first", () => {
    const result = brokerAppointmentsToday(
      [
        appt({ id: 'afternoon', time: '14:00' }),
        appt({ id: 'early', time: '9:30' }),
        appt({ id: 'legacy', time: '11:00', department: undefined }),
        appt({ id: 'cancelled', time: '12:00', status: 'Cancelled', department: 'broker' }),
        appt({ id: 'marketing', time: '08:00', department: 'marketing' }),
        appt({ id: 'tomorrow', date: '2026-10-20' }),
        appt({ id: 'utc-day', date: '2026-10-18' }),
      ],
      now
    );
    expect(result.map((a) => a.id)).toEqual(['early', 'legacy', 'cancelled', 'afternoon']);
  });
});

describe('customerPropertyRows (§7.3)', () => {
  const properties = [property('p1', 'Villa'), property('p2', 'Bungalow'), property('p3', 'Unrelated')];

  it("joins one customer's appointments and inquiries to the listings, with how each is linked", () => {
    const rows = customerPropertyRows(
      'c1',
      [appt({ propertyId: 'p1' }), appt({ id: 'other', userId: 'c2', propertyId: 'p3' })],
      [
        { id: 'i1', userId: 'c1', propertyId: 'p1' } as InquiryRecord,
        { id: 'i2', userId: 'c1', propertyId: 'p2' } as InquiryRecord,
      ],
      properties
    );
    expect(rows.map((row) => [row.property.id, row.links])).toEqual([
      ['p2', ['inquiry']],
      ['p1', ['appointment', 'inquiry']],
    ]);
  });

  it('leaves out records with no property id or an id that is no longer listed', () => {
    const rows = customerPropertyRows(
      'c1',
      [appt({ propertyId: '' }), appt({ propertyId: 'deleted' })],
      [],
      properties
    );
    expect(rows).toEqual([]);
  });
});
