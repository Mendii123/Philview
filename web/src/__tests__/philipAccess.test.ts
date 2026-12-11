import { describe, it, expect } from 'vitest';
import { philipAccessFor } from '@/lib/philipChat';

/**
 * Philip's chat widget mounts for a signed-in client and for a signed-out visitor (AppShell). Signed-in
 * STAFF have no widget, so the homepage must not offer them a button that does nothing (final review
 * of the UI overhaul, findings #1/#9).
 */
describe('philipAccessFor', () => {
  it('a signed-in client can chat', () => {
    expect(philipAccessFor('client')).toBe('chat');
  });

  it('an anonymous visitor can chat too', () => {
    expect(philipAccessFor(undefined)).toBe('chat');
    expect(philipAccessFor(null)).toBe('chat');
  });

  it('signed-in staff get no call to action -- Philip is the customer assistant', () => {
    for (const role of ['owner', 'director', 'broker', 'accountant', 'marketing']) {
      expect(philipAccessFor(role), role).toBe('none');
    }
  });
});
