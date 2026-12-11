import { describe, it, expect } from 'vitest';
import {
  shouldConfirmAction,
  describeScheduleAppointmentConfirmation,
  fallbackCommand,
  PHILIP_BASIC_MODE_NOTICE,
  isChatServerFailure,
} from '@/lib/chatWidgetActions';
import type { ChatAction } from '@/types/actions';

describe('shouldConfirmAction — autoSubmit override (C13)', () => {
  it('requires confirmation for schedule_appointment with autoSubmit: true, even when requiresConfirmation: false is explicitly set', () => {
    const action: ChatAction = {
      type: 'client',
      name: 'schedule_appointment',
      payload: { date: '2026-07-11', time: '14:00', autoSubmit: true },
      requiresConfirmation: false,
    };
    expect(shouldConfirmAction(action)).toBe(true);
  });

  it('does not require confirmation for schedule_appointment without autoSubmit', () => {
    const action: ChatAction = {
      type: 'client',
      name: 'schedule_appointment',
      payload: { date: '2026-07-11' },
      requiresConfirmation: false,
    };
    expect(shouldConfirmAction(action)).toBe(false);
  });

  it('still requires confirmation for cancel_appointment (existing behavior unaffected)', () => {
    const action: ChatAction = { type: 'client', name: 'cancel_appointment', payload: {} };
    expect(shouldConfirmAction(action)).toBe(true);
  });

  it('still does not require confirmation for navigate actions', () => {
    const action: ChatAction = { type: 'navigate', target: 'properties' };
    expect(shouldConfirmAction(action)).toBe(false);
  });

  it('requires confirmation for escalate_inquiry, even when requiresConfirmation: false is explicitly set', () => {
    const action: ChatAction = {
      type: 'client',
      name: 'escalate_inquiry',
      payload: { message: 'test', department: 'broker' },
      requiresConfirmation: false,
    };
    expect(shouldConfirmAction(action)).toBe(true);
  });

  it('requires confirmation for reschedule_appointment, even when requiresConfirmation: false is explicitly set', () => {
    const action: ChatAction = {
      type: 'client',
      name: 'reschedule_appointment',
      payload: { newDate: '2026-07-20', newTime: '15:00' },
      requiresConfirmation: false,
    };
    expect(shouldConfirmAction(action)).toBe(true);
  });
});

describe('describeScheduleAppointmentConfirmation', () => {
  it('summarizes date, time, type, contact, and no-property', () => {
    const text = describeScheduleAppointmentConfirmation({
      date: '2026-07-11',
      time: '14:00',
      type: 'Residential Consultation',
      contact: '0917 123 4567',
      noProperty: true,
    });
    expect(text).toContain('Residential Consultation');
    expect(text).toContain('2026-07-11');
    expect(text).toContain('14:00');
    expect(text).toContain('0917 123 4567');
    expect(text).toContain('no property selected');
  });

  it('names the property when one is set', () => {
    const text = describeScheduleAppointmentConfirmation({
      date: '2026-07-11',
      time: '14:00',
      propertyName: 'Skyline Residences',
    });
    expect(text).toContain('Skyline Residences');
  });
});

describe('fallbackCommand — company keyword fix (B3)', () => {
  it('matches "what is your address"', () => {
    const result = fallbackCommand('what is your address');
    expect(result.action?.type).toBe('client');
    if (result.action?.type === 'client') {
      expect(result.action.name).toBe('show_company_details');
    }
  });
});

describe('fallbackCommand — faqs navigation (Gap Register: SS4.3 system-usage help)', () => {
  it('routes a "how do I use this app" question to the faqs nav target', () => {
    const result = fallbackCommand('how do I use this app');
    expect(result.action).toMatchObject({ type: 'navigate', target: 'faqs' });
  });
});

describe('fallbackCommand — escalate_inquiry (Gap Register: AI escalation routing)', () => {
  it('routes an explicit human-escalation request to escalate_inquiry with requiresConfirmation: true', () => {
    const result = fallbackCommand('can I talk to a real person about my balance');
    expect(result.action?.type).toBe('client');
    if (result.action?.type === 'client') {
      expect(result.action.name).toBe('escalate_inquiry');
      expect(result.action.requiresConfirmation).toBe(true);
      expect((result.action.payload as { department?: string })?.department).toBe('accountant');
    }
  });
});

describe('fallbackCommand — reschedule routing (roadmap #6)', () => {
  it('routes a reschedule request to reschedule_appointment, not schedule_appointment', () => {
    const result = fallbackCommand('I want to reschedule my appointment');
    expect(result.action?.type).toBe('client');
    if (result.action?.type === 'client') {
      expect(result.action.name).toBe('reschedule_appointment');
      expect(result.action.requiresConfirmation).toBe(true);
    }
  });

  it('still opens the schedule form when "reschedule" is not mentioned', () => {
    const result = fallbackCommand('schedule an appointment');
    expect(result.action?.type).toBe('client');
    if (result.action?.type === 'client') {
      expect(result.action.name).toBe('schedule_appointment');
    }
  });
});

describe('fallbackCommand — compound request caveat (Gap Register Q10)', () => {
  it('flags that the property-viewing half of a compound request was not handled', () => {
    const result = fallbackCommand('show me Villa Hasen and schedule a viewing appointment for it');
    expect(result.action?.type).toBe('client');
    if (result.action?.type === 'client') {
      expect(result.action.name).toBe('schedule_appointment');
    }
    expect(result.reply).toContain('one request at a time');
  });

  it('does not add the caveat for a plain scheduling request', () => {
    const result = fallbackCommand('schedule a viewing appointment for a property in Quezon City');
    expect(result.reply).toBe('Opening the appointment form.');
  });
});

// QA #19: the basic-mode notice is a cross-platform literal -- Android pins the same string.
describe('PHILIP_BASIC_MODE_NOTICE', () => {
  it('is exactly the agreed sentence', () => {
    expect(PHILIP_BASIC_MODE_NOTICE).toBe(
      "Philip's smart replies aren't available right now, so this is a simpler answer. Please try again later, or ask our team."
    );
  });

  it('never claims that anything was approved or done', () => {
    expect(PHILIP_BASIC_MODE_NOTICE).not.toMatch(/approved|confirmed|done|completed|submitted/i);
  });
});

describe('isChatServerFailure (QA #19)', () => {
  it('treats every 5xx as a failed route, the same as a network failure', () => {
    for (const status of [500, 502, 503, 504, 599]) expect(isChatServerFailure(status)).toBe(true);
  });

  it('leaves success and the 4xx answers that carry their own reply alone', () => {
    for (const status of [200, 400, 401, 429, 499, 600]) expect(isChatServerFailure(status)).toBe(false);
  });
});
