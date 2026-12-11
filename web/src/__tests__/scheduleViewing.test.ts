import { describe, expect, it } from 'vitest';
import { clientActionPage } from '@/lib/chatAnnouncements';
import { scheduleViewingAction } from '@/lib/scheduleViewing';
import { requiresAutoSubmitConfirmation } from '@/types/actions';

describe('scheduleViewingAction (Q87 H1)', () => {
  it('opens the booking form for the property the button belongs to', () => {
    const action = scheduleViewingAction('prop-1', 1000);
    expect(action).toEqual({
      type: 'client',
      name: 'schedule_appointment',
      payload: { propertyId: 'prop-1' },
      actionId: 'schedule-viewing:prop-1:1000',
    });
    expect(clientActionPage(action.name)).toBe('appointments');
  });

  it('never submits: the customer sends the form themselves', () => {
    const action = scheduleViewingAction('prop-1');
    expect(action.payload).not.toHaveProperty('autoSubmit');
    expect(requiresAutoSubmitConfirmation(action)).toBe(false);
  });

  it('gives each click its own id, so a second click on the same listing is not ignored', () => {
    expect(scheduleViewingAction('prop-1', 1).actionId).not.toBe(scheduleViewingAction('prop-1', 2).actionId);
  });
});
