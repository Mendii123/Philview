import { describe, it, expect } from 'vitest';
import { canReceiveEmail, EMAILED_NOTICE_TYPES } from '@/lib/customerEmail';
import { canReassign, currentTeam } from '@/lib/reassign';

describe('reassigning an inquiry or appointment (QG-7)', () => {
  it('reads the team the dashboards show, department first', () => {
    expect(currentTeam({ department: 'marketing', type: 'Residential Consultation' })).toBe('marketing');
    expect(currentTeam({ type: 'Payment/Balance Consultation' })).toBe('accountant');
    expect(currentTeam({ type: 'Venues & Events Consultation' })).toBe('marketing');
    expect(currentTeam({})).toBe('broker');
  });

  it('a team passes on only what it holds', () => {
    expect(canReassign('broker', 'broker', 'accountant')).toBe(true);
    expect(canReassign('broker', 'marketing', 'accountant')).toBe(false);
    expect(canReassign('client', 'broker', 'accountant')).toBe(false);
  });

  it('the Owner and Director may move anything, but never to the same team or an unknown one', () => {
    expect(canReassign('director', 'marketing', 'broker')).toBe(true);
    expect(canReassign('owner', 'accountant', 'marketing')).toBe(true);
    expect(canReassign('owner', 'broker', 'broker')).toBe(false);
    expect(canReassign('owner', 'broker', 'sales')).toBe(false);
  });
});

describe('customer emails (QG-9)', () => {
  it('covers each kind of staff response, and not account notices', () => {
    for (const type of ['inquiry', 'appointment', 'document_request', 'interior_request', 'financial', 'payment_reminder']) {
      expect(EMAILED_NOTICE_TYPES.has(type), type).toBe(true);
    }
    expect(EMAILED_NOTICE_TYPES.has('account')).toBe(false);
  });

  it('never mails a demo .local address, which would bounce and be suppressed', () => {
    expect(canReceiveEmail('demo+client@philview.local')).toBe(false);
    expect(canReceiveEmail('')).toBe(false);
    expect(canReceiveEmail(undefined)).toBe(false);
    expect(canReceiveEmail('juan@example.com')).toBe(true);
  });
});
