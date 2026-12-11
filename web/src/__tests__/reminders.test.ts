import { describe, it, expect } from 'vitest';
import {
  appointmentStart,
  formatManilaTime,
  manilaDatesInWindow,
  planAppointmentReminders,
  planEventReminders,
  reminderWindow,
  type ReminderAppointment,
  type ReminderEvent,
} from '@/lib/reminders';

// 2026-10-01 09:20 Manila = 01:20 UTC. The window is the hour 24 h after 09:00 Manila.
const NOW = new Date('2026-10-01T01:20:00.000Z');
const WINDOW = reminderWindow(NOW);

const appt = (over: Partial<ReminderAppointment> = {}): ReminderAppointment => ({
  id: 'a1',
  date: '2026-10-02',
  time: '09:30',
  status: 'Confirmed',
  type: 'Site Visit',
  department: 'broker',
  userId: 'cust-1',
  clientName: 'Ana Cruz',
  propertyName: 'Le Top House',
  ...over,
});

const event = (over: Partial<ReminderEvent> = {}): ReminderEvent => ({
  id: 'e1',
  title: 'Venue walk-through',
  type: 'Venue Consultation',
  status: 'Confirmed',
  startAt: '2026-10-02T01:45:00.000Z', // 09:45 Manila
  ...over,
});

describe('reminderWindow', () => {
  it('is the one-hour slot starting 24 h after the hour now falls in', () => {
    expect(WINDOW.start.toISOString()).toBe('2026-10-02T01:00:00.000Z');
    expect(WINDOW.end.toISOString()).toBe('2026-10-02T02:00:00.000Z');
  });

  it('gives consecutive hourly runs back-to-back windows, so each start time is reminded once', () => {
    const next = reminderWindow(new Date('2026-10-01T02:05:00.000Z'));
    expect(next.start.getTime()).toBe(WINDOW.end.getTime());
  });
});

describe('Manila time helpers', () => {
  it('reads an appointment date + "HH:MM" as Manila local time', () => {
    expect(appointmentStart('2026-10-02', '09:30')?.toISOString()).toBe('2026-10-02T01:30:00.000Z');
  });

  it('returns null for anything it cannot place in time', () => {
    expect(appointmentStart('2026-10-02', '')).toBeNull();
    expect(appointmentStart('2026-10-02', '9:30 AM')).toBeNull();
    expect(appointmentStart('tomorrow', '09:30')).toBeNull();
    expect(appointmentStart(undefined, undefined)).toBeNull();
  });

  it('formats a time for a Manila reader', () => {
    expect(formatManilaTime(new Date('2026-10-02T06:05:00.000Z'))).toBe('2:05 PM');
  });

  it('lists every Manila date the window touches (two when it crosses midnight)', () => {
    expect(manilaDatesInWindow(WINDOW)).toEqual(['2026-10-02']);
    const late = reminderWindow(new Date('2026-10-01T15:30:00.000Z')); // 23:30 Manila
    expect(manilaDatesInWindow(late)).toEqual(['2026-10-02']);
    const edge = { start: new Date('2026-10-01T15:30:00.000Z'), end: new Date('2026-10-01T16:30:00.000Z') };
    expect(manilaDatesInWindow(edge)).toEqual(['2026-10-01', '2026-10-02']);
  });
});

describe('planAppointmentReminders', () => {
  it('reminds the customer and the handling department for a confirmed appointment', () => {
    const plan = planAppointmentReminders([appt()], WINDOW);
    expect(plan).toHaveLength(2);
    expect(plan[0]).toEqual({
      recipients: { uids: ['cust-1'] },
      notification: {
        type: 'appointment',
        title: 'Appointment tomorrow',
        message: 'Reminder: your Site Visit for Le Top House is tomorrow at 9:30 AM (Manila time).',
        relatedId: 'a1',
      },
    });
    expect(plan[1].recipients).toEqual({ roles: ['broker'] });
    expect(plan[1].notification.title).toBe('Appointment in 24 hours');
    expect(plan[1].notification.message).toBe('Ana Cruz — Le Top House, tomorrow at 9:30 AM.');
  });

  it('tells only staff about a pending one, and says it still needs confirming', () => {
    const plan = planAppointmentReminders([appt({ status: 'Pending' })], WINDOW);
    expect(plan).toHaveLength(1);
    expect(plan[0].recipients).toEqual({ roles: ['broker'] });
    expect(plan[0].notification.title).toBe('Unconfirmed appointment in 24 hours');
    expect(plan[0].notification.message).toContain('still waiting for confirmation');
  });

  it('skips cancelled and completed appointments, and anything outside the window', () => {
    expect(planAppointmentReminders([appt({ status: 'Cancelled' })], WINDOW)).toEqual([]);
    expect(planAppointmentReminders([appt({ status: 'Completed' })], WINDOW)).toEqual([]);
    expect(planAppointmentReminders([appt({ time: '10:00' })], WINDOW)).toEqual([]); // end is exclusive
    expect(planAppointmentReminders([appt({ time: '08:59' })], WINDOW)).toEqual([]);
    expect(planAppointmentReminders([appt({ time: '09:00' })], WINDOW)).toHaveLength(2); // start inclusive
  });

  it('routes a department-less record the way the accountant dashboard does', () => {
    const payment = planAppointmentReminders(
      [appt({ department: undefined, type: 'Payment/Balance Consultation' })],
      WINDOW,
    );
    expect(payment[1].recipients).toEqual({ roles: ['accountant'] });
    const other = planAppointmentReminders([appt({ department: undefined })], WINDOW);
    expect(other[1].recipients).toEqual({ roles: ['broker'] });
  });

  it('skips the customer half when there is no customer to tell', () => {
    const plan = planAppointmentReminders([appt({ userId: undefined })], WINDOW);
    expect(plan.map((p) => p.recipients)).toEqual([{ roles: ['broker'] }]);
  });
});

describe('planEventReminders', () => {
  it('reminds the marketing team of an event starting in the window', () => {
    expect(planEventReminders([event()], WINDOW)).toEqual([
      {
        recipients: { roles: ['marketing'] },
        notification: {
          type: 'marketing_event',
          title: 'Venue Consultation in 24 hours',
          message: 'Venue walk-through — tomorrow at 9:45 AM.',
          relatedId: 'e1',
        },
      },
    ]);
  });

  it('words deadlines and follow-ups as things that are due', () => {
    expect(planEventReminders([event({ type: 'Deadline/Reminder' })], WINDOW)[0].notification.title).toBe(
      'Due in 24 hours',
    );
    expect(planEventReminders([event({ type: 'Follow-up' })], WINDOW)[0].notification.title).toBe(
      'Follow-up due tomorrow',
    );
  });

  it('skips cancelled, completed and no-show entries, and bad timestamps', () => {
    for (const status of ['Cancelled', 'Completed', 'No-show']) {
      expect(planEventReminders([event({ status })], WINDOW)).toEqual([]);
    }
    expect(planEventReminders([event({ startAt: 'not a date' })], WINDOW)).toEqual([]);
  });
});
