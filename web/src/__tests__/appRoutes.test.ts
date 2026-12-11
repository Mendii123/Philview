import { describe, it, expect } from 'vitest';
import {
  getRouteInfo,
  getPathForPage,
  getDefaultPathForRole,
  isProtectedRoute,
  getNavItemsForRole,
} from '@/lib/appRoutes';
import type { User } from '@/types/user';

const clientUser: User = { id: 'u1', name: 'Test', email: 'test@test.com', role: 'client' };
const brokerUser: User = { id: 'u2', name: 'Broker', email: 'broker@test.com', role: 'broker' };

describe('getRouteInfo', () => {
  it('/ resolves to public home', () => {
    expect(getRouteInfo('/')).toEqual({ scope: 'public', page: 'home' });
  });

  it('/properties resolves to public properties', () => {
    expect(getRouteInfo('/properties')).toEqual({ scope: 'public', page: 'properties' });
  });

  it('/login resolves to public login', () => {
    expect(getRouteInfo('/login')).toEqual({ scope: 'public', page: 'login' });
  });

  it('/client resolves to role:client dashboard', () => {
    expect(getRouteInfo('/client')).toEqual({ scope: 'role', role: 'client', page: 'dashboard' });
  });

  it('/client/balance resolves to role:client balance', () => {
    expect(getRouteInfo('/client/balance')).toEqual({ scope: 'role', role: 'client', page: 'balance' });
  });

  it('/broker/inquiries resolves to role:broker inquiries', () => {
    expect(getRouteInfo('/broker/inquiries')).toEqual({ scope: 'role', role: 'broker', page: 'inquiries' });
  });

  it('/marketing/calendar resolves to role:marketing calendar', () => {
    expect(getRouteInfo('/marketing/calendar')).toEqual({ scope: 'role', role: 'marketing', page: 'calendar' });
  });

  it('/unknown-path falls back to unknown scope', () => {
    expect(getRouteInfo('/unknown-path')).toEqual({ scope: 'unknown', page: 'home' });
  });

  it('trailing slash is normalized', () => {
    expect(getRouteInfo('/client/')).toEqual(getRouteInfo('/client'));
    expect(getRouteInfo('/properties/')).toEqual(getRouteInfo('/properties'));
  });
});

describe('getPathForPage', () => {
  it('client balance page returns /client/balance', () => {
    expect(getPathForPage('balance', clientUser)).toBe('/client/balance');
  });

  it('client dashboard page returns /client', () => {
    expect(getPathForPage('dashboard', clientUser)).toBe('/client');
  });

  it('broker appointments page returns /broker/appointments', () => {
    expect(getPathForPage('appointment-requests', brokerUser)).toBe('/broker/appointments');
  });

  it('unknown page with logged-in user falls back to role default', () => {
    expect(getPathForPage('nonexistent', clientUser)).toBe('/client');
  });

  it('unknown (role-only) page without user falls back to /login, not silently home', () => {
    expect(getPathForPage('nonexistent', null)).toBe('/login');
  });

  it('login always returns /login regardless of user', () => {
    expect(getPathForPage('login', clientUser)).toBe('/login');
    expect(getPathForPage('login', null)).toBe('/login');
  });

  it('public page without user returns correct path', () => {
    expect(getPathForPage('properties', null)).toBe('/properties');
  });
});

describe('getDefaultPathForRole', () => {
  it('client default is /client', () => {
    expect(getDefaultPathForRole('client')).toBe('/client');
  });

  it('owner default is /owner', () => {
    expect(getDefaultPathForRole('owner')).toBe('/owner');
  });

  it('accountant default is /accountant', () => {
    expect(getDefaultPathForRole('accountant')).toBe('/accountant');
  });
});

describe('isProtectedRoute', () => {
  it('role paths are protected', () => {
    expect(isProtectedRoute('/client')).toBe(true);
    expect(isProtectedRoute('/owner/directors')).toBe(true);
    expect(isProtectedRoute('/accountant/clients')).toBe(true);
  });

  it('public paths are not protected', () => {
    expect(isProtectedRoute('/')).toBe(false);
    expect(isProtectedRoute('/properties')).toBe(false);
    expect(isProtectedRoute('/login')).toBe(false);
  });

  it('unknown paths are not protected', () => {
    expect(isProtectedRoute('/nonexistent')).toBe(false);
  });
});

describe('legal pages (Terms, Privacy, Cookies)', () => {
  it.each([
    ['/terms', 'terms'],
    ['/privacy', 'privacy'],
    ['/cookies', 'cookies'],
  ])('%s resolves to the public %s page', (path, page) => {
    expect(getRouteInfo(path)).toEqual({ scope: 'public', page });
  });

  it.each(['terms', 'privacy', 'cookies'])('%s maps back to its path, signed out or in', (page) => {
    expect(getPathForPage(page, null)).toBe(`/${page}`);
    expect(getPathForPage(page, clientUser)).toBe(`/${page}`);
    expect(getPathForPage(page, brokerUser)).toBe(`/${page}`);
  });

  it('legal pages are not protected — a signed-out visitor must read them before signing up', () => {
    expect(isProtectedRoute('/terms')).toBe(false);
    expect(isProtectedRoute('/privacy')).toBe(false);
  });
});

describe('tab order follows the scope §7 (mock defense M20)', () => {
  it.each([
    ['owner', ['dashboard', 'directors', 'approvals']],
    ['director', ['dashboard', 'management', 'appointments', 'properties', 'interior-approvals', 'create-staff', 'approvals']],
    ['broker', ['dashboard', 'inquiries', 'appointment-requests', 'properties']],
    ['accountant', ['dashboard', 'clients', 'properties', 'inquiries', 'appointments', 'documents']],
    ['marketing', ['dashboard', 'inquiries', 'appointments', 'events', 'calendar']],
  ] as const)('%s', (role, ids) => {
    expect(getNavItemsForRole(role).map((item) => item.id)).toEqual(ids);
  });
});
