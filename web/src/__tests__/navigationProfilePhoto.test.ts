import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/firebaseClient', () => ({ db: {} }));
import { Navigation } from '@/components/Navigation';

describe('saved profile photo in the real account-menu trigger', () => {
  it('renders the saved photo instead of only initials', () => {
    const savedUser = { id: 'test-customer', name: 'Bench Customer', email: 'demo+client@philview.local', role: 'client' as const, photoUrl: 'https://example.test/profile.jpg' };
    const html = renderToStaticMarkup(React.createElement(Navigation, {
      currentUser: savedUser, currentPage: 'profile', onLogout: () => {}, onNavigate: () => {},
      hrefFor: page => '/' + page, onOpenLogin: () => {}, notificationsOpen: false, onNotificationsOpenChange: () => {},
    }));
    expect(html).toContain('aria-label="Open account menu"');
    expect(html).toContain('src="https://example.test/profile.jpg"');
  });
});
