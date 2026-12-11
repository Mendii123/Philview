import { describe, it, expect } from 'vitest';
import { NOTIFICATION_KINDS, isImportantNotification, notificationKind } from '@/lib/notificationKind';

describe('notification kinds (mock defense M2)', () => {
  it('has one legend entry per type, in a fixed order', () => {
    expect(NOTIFICATION_KINDS.map((k) => k.type)).toEqual([
      'appointment', 'inquiry', 'financial', 'payment_reminder', 'document_request',
      'interior_request', 'account', 'marketing_event', 'system',
    ]);
  });

  it('reads the older interior spelling and unknown types', () => {
    expect(notificationKind('interior')).toBe('interior_request');
    expect(notificationKind('payment')).toBe('financial');
    expect(notificationKind('whatever')).toBe('system');
    expect(notificationKind('inquiry')).toBe('inquiry');
  });

  it.each([
    ['system', 'Request Rejected'],
    ['financial', 'Quotation Declined'],
    ['appointment', 'Appointment Cancelled'],
    ['appointment', 'Unconfirmed appointment in 24 hours'],
    ['payment_reminder', 'Payment due tomorrow'],
    ['interior_request', 'Interior Design Rejected'],
  ])('marks %s "%s" important', (type, title) => {
    expect(isImportantNotification({ type, title })).toBe(true);
  });

  it.each([
    ['appointment', 'New Appointment Request'],
    ['financial', 'Payment Recorded'],
    ['interior_request', 'Interior Design Approved'],
    ['account', 'New Customer'],
  ])('leaves %s "%s" unmarked', (type, title) => {
    expect(isImportantNotification({ type, title })).toBe(false);
  });
});
