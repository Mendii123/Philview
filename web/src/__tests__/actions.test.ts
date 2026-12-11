import { describe, it, expect } from 'vitest';
import { requiresAutoSubmitConfirmation, requiresEscalationConfirmation, requiresRescheduleConfirmation, guardPrematureCompletionClaims } from '@/types/actions';

describe('requiresAutoSubmitConfirmation', () => {
  it('returns true for schedule_appointment with autoSubmit: true', () => {
    expect(
      requiresAutoSubmitConfirmation({
        type: 'client',
        name: 'schedule_appointment',
        payload: { autoSubmit: true },
      })
    ).toBe(true);
  });

  it('returns false for schedule_appointment without autoSubmit', () => {
    expect(
      requiresAutoSubmitConfirmation({
        type: 'client',
        name: 'schedule_appointment',
        payload: {},
      })
    ).toBe(false);
  });

  it('returns false for schedule_appointment with autoSubmit: false', () => {
    expect(
      requiresAutoSubmitConfirmation({
        type: 'client',
        name: 'schedule_appointment',
        payload: { autoSubmit: false },
      })
    ).toBe(false);
  });

  it('returns false for schedule_appointment with no payload at all', () => {
    expect(
      requiresAutoSubmitConfirmation({ type: 'client', name: 'schedule_appointment' })
    ).toBe(false);
  });

  it('returns false for other client actions even with autoSubmit: true in payload', () => {
    expect(
      requiresAutoSubmitConfirmation({
        type: 'client',
        name: 'show_balance',
        payload: { autoSubmit: true },
      })
    ).toBe(false);
  });

  it('returns false for navigate actions', () => {
    expect(
      requiresAutoSubmitConfirmation({ type: 'navigate', payload: { autoSubmit: true } })
    ).toBe(false);
  });

  it('returns false for logout actions', () => {
    expect(requiresAutoSubmitConfirmation({ type: 'logout' })).toBe(false);
  });
});

describe('requiresEscalationConfirmation', () => {
  it('returns true for escalate_inquiry regardless of payload', () => {
    expect(
      requiresEscalationConfirmation({ type: 'client', name: 'escalate_inquiry' })
    ).toBe(true);
  });

  it('returns false for other client actions', () => {
    expect(
      requiresEscalationConfirmation({ type: 'client', name: 'show_balance' })
    ).toBe(false);
  });

  it('returns false for navigate actions', () => {
    expect(requiresEscalationConfirmation({ type: 'navigate' })).toBe(false);
  });
});

describe('requiresRescheduleConfirmation', () => {
  it('returns true for reschedule_appointment regardless of payload', () => {
    expect(
      requiresRescheduleConfirmation({ type: 'client', name: 'reschedule_appointment' })
    ).toBe(true);
  });

  it('returns false for other client actions', () => {
    expect(
      requiresRescheduleConfirmation({ type: 'client', name: 'schedule_appointment' })
    ).toBe(false);
  });

  it('returns false for navigate actions', () => {
    expect(requiresRescheduleConfirmation({ type: 'navigate' })).toBe(false);
  });
});

describe('guardPrematureCompletionClaims', () => {
  const pendingActions = [
    { requiresConfirmation: false },
    { requiresConfirmation: true },
  ];

  it('rewrites "has been X" completed-claim language on a multi-action reply with a pending action', () => {
    expect(
      guardPrematureCompletionClaims(
        'Your viewing has been scheduled for August 20 at 4:00 PM.',
        pendingActions
      )
    ).toBe('Your viewing can be scheduled for August 20 at 4:00 PM.');
  });

  it('rewrites "I\'ve X" completed-claim language on a multi-action reply with a pending action', () => {
    expect(
      guardPrematureCompletionClaims(
        "I've scheduled a viewing for August 25, 2026 at Villa Hasen.",
        pendingActions
      )
    ).toBe('I can schedule a viewing for August 25, 2026 at Villa Hasen.');
  });

  it('rewrites "have been X" completed-claim language', () => {
    expect(
      guardPrematureCompletionClaims('Both appointments have been cancelled.', pendingActions)
    ).toBe('Both appointments can be cancelled.');
  });

  it('rewrites multiple distinct claims in the same reply', () => {
    expect(
      guardPrematureCompletionClaims(
        "I've booked your viewing and it has been rescheduled to 3 PM.",
        pendingActions
      )
    ).toBe('I can book your viewing and it can be rescheduled to 3 PM.');
  });

  it('leaves a correctly offer-phrased reply unchanged', () => {
    const reply = 'Here are Villa Hasen\'s details. Shall I book a viewing for August 15 at 3 PM?';
    expect(guardPrematureCompletionClaims(reply, pendingActions)).toBe(reply);
  });

  it('does not touch a single-action reply (B24 territory, not Q12)', () => {
    const reply = 'Your appointment has been rescheduled to July 24.';
    expect(guardPrematureCompletionClaims(reply, [{ requiresConfirmation: true }])).toBe(reply);
  });

  it('does not touch a multi-action reply where no action needs confirmation', () => {
    const reply = 'Your appointment has been rescheduled to July 24.';
    expect(
      guardPrematureCompletionClaims(reply, [
        { requiresConfirmation: false },
        { requiresConfirmation: false },
      ])
    ).toBe(reply);
  });

  it('is a no-op for empty, null, or undefined actions', () => {
    const reply = 'Your appointment has been rescheduled to July 24.';
    expect(guardPrematureCompletionClaims(reply, [])).toBe(reply);
    expect(guardPrematureCompletionClaims(reply, null)).toBe(reply);
    expect(guardPrematureCompletionClaims(reply, undefined)).toBe(reply);
  });

  it('is a no-op for an empty reply', () => {
    expect(guardPrematureCompletionClaims('', pendingActions)).toBe('');
  });
});
