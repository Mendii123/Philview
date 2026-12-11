import { describe, it, expect } from 'vitest';
import {
  buildRecentActivityItems,
  describeActivityActor,
  computeActiveInactiveSummary,
  tallyAccounts,
  type BuildRecentActivityInput,
  type DashboardUserRecord,
} from '@/lib/recentActivity';
import type { InquiryRecord } from '@/lib/inquiries';
import type { AppointmentRecord } from '@/lib/appointments';
import type { FinancialTransactionRecord, PaymentScheduleRecord } from '@/lib/financial';
import { formatDate } from '@/lib/dateFormat';

const baseInput: BuildRecentActivityInput = {
  userRecords: [],
  inquiries: [],
  appointments: [],
  transactions: [],
  paymentSchedules: [],
  properties: [],
  interiors: [],
};

describe('buildRecentActivityItems', () => {
  it('builds one item per category, sorted newest first', () => {
    const input: BuildRecentActivityInput = {
      ...baseInput,
      userRecords: [
        {
          id: 'u1',
          name: 'Alice Broker',
          email: 'alice@test.com',
          role: 'broker',
          archived: false,
          createdAt: new Date('2026-07-01T10:00:00Z'),
        },
      ],
      inquiries: [
        {
          id: 'i1',
          clientName: 'Bob Client',
          clientEmail: 'bob@test.com',
          propertyId: 'p1',
          propertyName: 'Villa Hasen',
          message: 'Is this available?',
          date: '2026-07-02',
          status: 'New',
          createdAt: new Date('2026-07-02T10:00:00Z'),
        } as InquiryRecord,
      ],
      appointments: [
        {
          id: 'a1',
          userId: 'u2',
          clientName: 'Carol Client',
          clientEmail: 'carol@test.com',
          propertyId: 'p1',
          propertyName: 'Villa Hasen',
          date: '2026-07-05',
          time: '10:00',
          status: 'Confirmed',
          type: 'Viewing',
          approvedAt: new Date('2026-07-05T09:00:00Z'),
          persisted: true,
        } as AppointmentRecord,
      ],
      transactions: [
        {
          id: 't1',
          customerId: 'c1',
          customerName: 'Dave Customer',
          type: 'payment',
          amount: 50000,
          status: 'completed',
          processedAt: new Date('2026-07-03T10:00:00Z'),
        } as unknown as FinancialTransactionRecord,
      ],
      paymentSchedules: [
        {
          id: 's1',
          customerName: 'Eve Customer',
          propertyName: 'Oakwood Quartz',
          termMonths: 60,
          createdAt: new Date('2026-07-04T10:00:00Z'),
        } as unknown as PaymentScheduleRecord,
      ],
      properties: [
        {
          id: 'p1',
          name: 'Villa Hasen',
          location: 'Pasay City',
          coordinates: { lat: 0, lng: 0 },
          price: 9000000,
          type: 'Condominium',
          status: 'Available',
          description: '',
          image: '',
          features: [],
          createdAt: new Date('2026-07-06T10:00:00Z'),
        },
      ],
      interiors: [
        {
          id: 'int1',
          clientName: 'Frank Client',
          propertyName: 'Villa Hasen',
          details: 'Repaint walls',
          status: 'Pending',
          createdAt: new Date('2026-07-07T10:00:00Z'),
        },
      ],
    };

    const result = buildRecentActivityItems(input);

    expect(result).toHaveLength(7);
    // Newest first: interior (07-07) > property (07-06) > appointment (07-05) > schedule (07-04) > transaction (07-03) > inquiry (07-02) > user (07-01)
    expect(result.map((item) => item.source)).toEqual([
      'Interior Requests',
      'Properties',
      'Appointments',
      'Financials',
      'Financials',
      'Inquiries',
      'Accounts',
    ]);
    expect(result[0]).toMatchObject({ title: 'Interior request submitted', badgeText: 'Pending' });
    expect(result[1]).toMatchObject({ title: 'Property added', badgeText: 'Available' });
    expect(result[2]).toMatchObject({ title: 'Appointment confirmed', badgeText: 'Confirmed' });
    expect(result[6]).toMatchObject({ title: 'Broker account created', badgeText: 'Broker' });

    // Final review #11: a status is drawn as the status mark, so each status item says which
    // vocabulary it belongs to; a role label ("Broker") stays a plain label.
    expect(result[0].status).toEqual({ domain: 'interior', value: 'Pending' });
    expect(result[1].status).toEqual({ domain: 'property', value: 'Available' });
    expect(result[2].status).toEqual({ domain: 'appointment', value: 'Confirmed' });
    expect(result[5].status).toEqual({ domain: 'inquiry', value: 'New' });
    expect(result[6].status).toBeUndefined();

    // Final review #13: the appointment row reads as a date and a clock time, not the stored ISO.
    expect(result[2].description).toContain(formatDate('2026-07-05'));
    expect(result[2].description).toContain('10:00 AM');
    expect(result[2].description).not.toContain('2026-07-05');
  });

  it('returns every item, newest first (the dashboards page through it)', () => {
    const userRecords = Array.from({ length: 13 }, (_, i) => ({
      id: `u${i}`,
      name: `User ${i}`,
      email: `u${i}@test.com`,
      role: 'client',
      archived: false,
      createdAt: new Date(2026, 6, i + 1),
    }));

    const result = buildRecentActivityItems({ ...baseInput, userRecords });

    expect(result).toHaveLength(13);
    // Day 13 (index 12) is newest, so first; day 1 (index 0) is kept, last.
    expect(result[0].id).toBe('user-created-u12');
    expect(result[12].id).toBe('user-created-u0');
  });

  it('returns an archived-account item when a user is archived, not a created item', () => {
    const result = buildRecentActivityItems({
      ...baseInput,
      userRecords: [
        {
          id: 'u1',
          name: 'Grace Director',
          email: 'grace@test.com',
          role: 'director',
          archived: true,
          createdAt: new Date('2026-07-01T10:00:00Z'),
          archivedAt: new Date('2026-07-08T10:00:00Z'),
        },
      ],
    });

    expect(result).toHaveLength(1);
    expect(result[0]).toMatchObject({
      id: 'user-archived-u1',
      title: 'Director archived',
      badgeText: 'Archived',
      badgeVariant: 'secondary',
    });
  });
});

describe('computeActiveInactiveSummary', () => {
  it('computes active/archived split correctly for well-formed records', () => {
    const roleCounts = { directors: 2, brokers: 1, accountants: 1, marketing: 1, clients: 3 };
    const userRecords: DashboardUserRecord[] = [
      { id: 'd1', name: 'D1', email: '', role: 'director', archived: false },
      { id: 'd2', name: 'D2', email: '', role: 'director', archived: true },
      { id: 'b1', name: 'B1', email: '', role: 'broker', archived: false },
      { id: 'a1', name: 'A1', email: '', role: 'accountant', archived: false },
      { id: 'm1', name: 'M1', email: '', role: 'marketing', archived: false },
      { id: 'c1', name: 'C1', email: '', role: 'client', archived: false },
      { id: 'c2', name: 'C2', email: '', role: 'client', archived: false },
      { id: 'c3', name: 'C3', email: '', role: 'client', archived: false },
    ];
    const result = computeActiveInactiveSummary(roleCounts, userRecords);
    expect(result).toEqual({ active: 7, archived: 1 });
  });

  it('excludes a malformed doc whose role was defaulted but was never counted in roleCounts (the bug found in live verification)', () => {
    const roleCounts = { directors: 0, brokers: 0, accountants: 0, marketing: 0, clients: 1 };
    const userRecords: DashboardUserRecord[] = [
      { id: 'c1', name: 'C1', email: '', role: 'client', archived: false },
      { id: 'demo', name: 'User', email: '', role: 'client', archived: false },
    ];
    const result = computeActiveInactiveSummary(roleCounts, userRecords);
    expect(result.active + result.archived).toBe(1);
    expect(result).toEqual({ active: 1, archived: 0 });
  });

  it('excludes owner role entirely', () => {
    const roleCounts = { directors: 0, brokers: 0, accountants: 0, marketing: 0, clients: 0 };
    const userRecords: DashboardUserRecord[] = [
      { id: 'o1', name: 'Owner', email: '', role: 'owner', archived: false },
    ];
    const result = computeActiveInactiveSummary(roleCounts, userRecords);
    expect(result).toEqual({ active: 0, archived: 0 });
  });
});

// QA #12: a tile labelled 'Active' must not count archived accounts.
describe('tallyAccounts', () => {
  it('splits one role list into active and archived, with the total alongside', () => {
    const customers = [
      { archived: false },
      { archived: true },
      { archived: false },
      { archived: true },
      { archived: false },
    ];
    expect(tallyAccounts(customers)).toEqual({ total: 5, active: 3, archived: 2 });
  });

  it('treats a missing archived flag as active -- only an explicit true archives', () => {
    expect(tallyAccounts([{}, { archived: undefined }, { archived: true }])).toEqual({
      total: 3,
      active: 2,
      archived: 1,
    });
  });

  it('returns zeros for an empty list', () => {
    expect(tallyAccounts([])).toEqual({ total: 0, active: 0, archived: 0 });
  });

  it('control: an all-archived list reads zero active, which the old label-only count showed as the total', () => {
    const directors = [{ archived: true }, { archived: true }];
    expect(tallyAccounts(directors).active).toBe(0);
    expect(directors.length).toBe(2);
  });
});

describe('recent activity actors (§7.2)', () => {
  const staff: DashboardUserRecord[] = [
    { id: 'acc-1', name: 'Ana Accountant', email: 'ana@test.com', role: 'accountant' },
    { id: 'dir-1', name: 'Dan Director', email: 'dan@test.com', role: 'director' },
  ];

  const input: BuildRecentActivityInput = {
    ...baseInput,
    userRecords: staff,
    inquiries: [
      { id: 'i-new', clientName: 'Bea Buyer', propertyName: 'Villa', status: 'New', date: '', createdAt: new Date('2026-07-01T10:00:00Z') } as InquiryRecord,
      { id: 'i-done', clientName: 'Bea Buyer', propertyName: 'Villa', status: 'Resolved', date: '', createdAt: new Date('2026-07-01T10:00:00Z'), updatedAt: new Date('2026-07-02T10:00:00Z') } as InquiryRecord,
    ],
    appointments: [
      { id: 'a-pending', clientName: 'Carl Customer', propertyName: 'Villa', date: '2026-07-09', time: '10:00', status: 'Pending', type: 'Viewing', requestedAt: new Date('2026-07-03T10:00:00Z') } as AppointmentRecord,
      { id: 'a-confirmed', clientName: 'Carl Customer', propertyName: 'Villa', date: '2026-07-09', time: '10:00', status: 'Confirmed', type: 'Viewing', approvedAt: new Date('2026-07-04T10:00:00Z') } as AppointmentRecord,
    ],
    transactions: [
      { id: 't1', customerName: 'Dave', type: 'payment', amount: 1000, status: 'completed', processedBy: 'dir-1', processedByName: 'Dan Director', processedAt: new Date('2026-07-05T10:00:00Z') } as unknown as FinancialTransactionRecord,
    ],
    interiors: [
      { id: 'int-1', clientName: 'Eli Client', propertyName: 'Villa', details: '', status: 'Approved', respondedBy: 'dir-1', respondedByName: 'Dan Director', updatedAt: new Date('2026-07-06T10:00:00Z') },
    ],
    approvals: [
      {
        id: 'p1',
        type: 'financial_transaction',
        status: 'rejected',
        submittedBy: 'acc-1',
        submittedByName: 'Ana Accountant',
        submittedByRole: 'accountant',
        submittedAt: '2026-07-07T10:00:00Z',
        reviewedBy: 'someone-not-loaded',
        reviewedByName: 'Owen Owner',
        reviewedAt: '2026-07-08T10:00:00Z',
        rejectionReason: 'Wrong amount',
        summary: 'Payment of 1,000 for Dave',
        data: {},
      },
    ],
  };

  const actorsById = (input: BuildRecentActivityInput) =>
    Object.fromEntries(buildRecentActivityItems(input).map((item) => [item.id, item.actor]));

  it('names the actor only where the record stores one', () => {
    const actors = actorsById(input);
    expect(actors['inquiry-i-new']).toEqual({ name: 'Bea Buyer', role: 'client' });
    // A staff reply stores no responder, so nobody is named.
    expect(actors['inquiry-i-done']).toBeUndefined();
    expect(actors['appointment-a-pending']).toEqual({ name: 'Carl Customer', role: 'client' });
    expect(actors['appointment-a-confirmed']).toBeUndefined();
    // Role resolved from the loaded users by uid.
    expect(actors['transaction-t1']).toEqual({ name: 'Dan Director', role: 'director' });
    expect(actors['interior-int-1']).toEqual({ name: 'Dan Director', role: 'director' });
    expect(actors['approval-submitted-p1']).toEqual({ name: 'Ana Accountant', role: 'accountant' });
    // A named reviewer whose account is not loaded keeps the name and gets no guessed role.
    expect(actors['approval-reviewed-p1']).toEqual({ name: 'Owen Owner' });
  });

  it('names the staff member stamped on a reply, confirmation or completion, never on a cancellation', () => {
    const broker: DashboardUserRecord = { id: 'brk-1', name: 'Bob Broker', email: 'bob@test.com', role: 'broker' };
    const stamped = { handledBy: 'brk-1' };
    const actors = actorsById({
      ...input,
      userRecords: [...staff, broker],
      inquiries: [{ ...input.inquiries[1], ...stamped } as InquiryRecord],
      appointments: [
        { ...input.appointments[1], ...stamped } as AppointmentRecord,
        { ...input.appointments[1], id: 'a-done', status: 'Completed', completedAt: new Date('2026-07-10T10:00:00Z'), ...stamped } as AppointmentRecord,
        { ...input.appointments[1], id: 'a-cancelled', status: 'Cancelled', cancelledAt: new Date('2026-07-11T10:00:00Z'), ...stamped } as AppointmentRecord,
      ],
    });
    // Only the uid is stored; the name comes from the loaded staff account.
    expect(actors['inquiry-i-done']).toEqual({ name: 'Bob Broker', role: 'broker' });
    expect(actors['appointment-a-confirmed']).toEqual({ name: 'Bob Broker', role: 'broker' });
    expect(actors['appointment-a-done']).toEqual({ name: 'Bob Broker', role: 'broker' });
    expect(actors['appointment-a-cancelled']).toBeUndefined();
  });

  it('draws a reviewed approval as its own item with the decision status', () => {
    const reviewed = buildRecentActivityItems(input).find((item) => item.id === 'approval-reviewed-p1');
    expect(reviewed?.title).toBe('Request rejected');
    expect(reviewed?.status).toEqual({ domain: 'approval', value: 'rejected' });
    expect(reviewed?.description).toContain('Wrong amount');
  });

  it('filters by actor role over the whole feed', () => {
    const many: BuildRecentActivityInput = {
      ...input,
      properties: Array.from({ length: 20 }, (_, n) => ({
        id: `p${n}`,
        name: `Lot ${n}`,
        location: '',
        coordinates: { lat: 0, lng: 0 },
        price: 0,
        type: 'House',
        status: 'Available' as const,
        description: '',
        image: '',
        features: [],
        createdAt: new Date('2026-08-01T10:00:00Z'),
      })),
    };
    // Uncapped since 2026-10-21: the accountant's request stays in the feed under twenty newer rows.
    expect(buildRecentActivityItems(many).some((item) => item.id === 'approval-submitted-p1')).toBe(true);
    expect(buildRecentActivityItems({ ...many, actorRole: 'accountant' }).map((item) => item.id)).toEqual([
      'approval-submitted-p1',
    ]);
    expect(
      buildRecentActivityItems({ ...many, actorRole: 'client' }).map((item) => item.id).sort()
    ).toEqual(['appointment-a-pending', 'inquiry-i-new']);
    expect(buildRecentActivityItems({ ...many, actorRole: 'broker' })).toEqual([]);
  });

  it('describes an actor with and without a role', () => {
    expect(describeActivityActor({ name: 'Ana', role: 'accountant' })).toBe('by Ana (Accountant)');
    expect(describeActivityActor({ name: 'Mia', role: 'marketing' })).toBe('by Mia (Marketing Coordinator)');
    expect(describeActivityActor({ name: 'Owen' })).toBe('by Owen');
  });
});

describe('documents and quotations in the feed (mock defense M3)', () => {
  it('names the customer for a request and the staff member for an answer', () => {
    const items = buildRecentActivityItems({
      ...baseInput,
      documentRequests: [
        { id: 'd1', customerId: 'c1', customerName: 'Maria Santos', documentType: 'Contract to Sell', status: 'requested', createdAt: new Date('2026-10-20T01:00:00Z') },
        { id: 'd2', customerId: 'c1', customerName: 'Maria Santos', documentType: 'Statement of Account', status: 'delivered', respondedByName: 'Ana Cruz', respondedAt: new Date('2026-10-21T01:00:00Z') },
      ],
      quotations: [
        { id: 'q1', customerId: 'c1', customerName: 'Maria Santos', propertyId: 'p1', propertyName: 'Villa Hasen', totalPrice: 1000, downPaymentPercentage: 0, downPayment: 0, loanAmount: 0, interestRate: 0, termMonths: 0, estimatedMonthlyAmortization: 0, estimatedTotalInterest: 0, estimatedTotalPayable: 0, status: 'accepted', validUntil: new Date('2026-11-20T00:00:00Z'), createdAt: new Date('2026-10-19T00:00:00Z'), respondedAt: new Date('2026-10-22T00:00:00Z') },
      ],
    });
    expect(items.map((i) => [i.id, i.title, i.actor?.name])).toEqual([
      ['quotation-q1', 'Quotation accepted', 'Maria Santos'],
      ['document-d2', 'Document delivered', 'Ana Cruz'],
      ['document-d1', 'Document requested', 'Maria Santos'],
    ]);
  });
});

describe('filters the Director and Owner rely on (2026-11-05)', () => {
  it('mapAppointmentRecord keeps the team, so the Director can filter appointments by it', async () => {
    const { mapAppointmentRecord } = await import('@/lib/recentActivity');
    const row = (department?: string) =>
      mapAppointmentRecord({ id: 'a', data: () => ({ status: 'Pending', department }) }).department;
    expect(row('marketing')).toBe('marketing');
    expect(row('accountant')).toBe('accountant');
    expect(row('broker')).toBe('broker');
    expect(row(undefined)).toBeUndefined();
    expect(row('sales')).toBeUndefined();
  });

  it('attributes a hidden (demo) staff member through actorDirectory', () => {
    const confirmed = {
      id: 'appt-m',
      clientName: 'C',
      status: 'Confirmed',
      handledBy: 'demo-marketing',
      approvedAt: new Date('2026-10-28T08:00:00Z'),
      date: '2026-10-28',
      time: '10:00',
    } as unknown as AppointmentRecord;
    const input = { ...baseInput, appointments: [confirmed], actorRole: 'marketing' as const };
    // Without the directory the demo account (kept out of userRecords) acts as nobody.
    expect(buildRecentActivityItems(input)).toEqual([]);
    const items = buildRecentActivityItems({
      ...input,
      actorDirectory: [{ id: 'demo-marketing', name: 'Marketing Coordinator', role: 'marketing' }],
    });
    expect(items.map((item) => [item.id, item.actor])).toEqual([
      ['appointment-appt-m', { name: 'Marketing Coordinator', role: 'marketing' }],
    ]);
  });
});
