import { describe, it, expect, beforeEach } from 'vitest';
import { setNotificationFocus, takeNotificationFocus } from '@/lib/notificationFocus';

describe('notificationFocus', () => {
  beforeEach(() => setNotificationFocus(null));

  it('hands the record id to the page of the same notification type, once', () => {
    setNotificationFocus({ type: 'document_request', id: 'd9' });
    expect(takeNotificationFocus('document_request')).toBe('d9');
    expect(takeNotificationFocus('document_request')).toBeNull();
  });

  it('a page of another type does not consume it', () => {
    setNotificationFocus({ type: 'interior_request', id: 'u1_p9' });
    expect(takeNotificationFocus('document_request')).toBeNull();
    expect(takeNotificationFocus('interior_request')).toBe('u1_p9');
  });

  it('a notice without a record clears any earlier focus', () => {
    setNotificationFocus({ type: 'document_request', id: 'd9' });
    setNotificationFocus(null);
    expect(takeNotificationFocus('document_request')).toBeNull();
  });
});
