import { describe, it, expect } from 'vitest';
import { pageTitle, BRAND_TITLE } from '@/lib/pageTitles';
import { getRouteInfo } from '@/lib/appRoutes';

/**
 * The 2026-09-26 UI audit found every route serving the same <title>: the SPA renders every page
 * through one catch-all and never set document.title, so a visitor with five Philview tabs open saw
 * five identical labels, and history/bookmarks said nothing about the page.
 */
describe('pageTitle', () => {
  it('home keeps the brand title', () => {
    expect(pageTitle(getRouteInfo('/'))).toBe(BRAND_TITLE);
    expect(BRAND_TITLE).toBe('Philview | Philstar Marketing & Development');
  });

  it('public pages', () => {
    expect(pageTitle(getRouteInfo('/features'))).toBe('Features · Philview');
    expect(pageTitle(getRouteInfo('/buyers-guide'))).toBe("Buyer's Guide · Philview");
    expect(pageTitle(getRouteInfo('/terms'))).toBe('Terms and Conditions · Philview');
    expect(pageTitle(getRouteInfo('/about'))).toBe('Our Story · Philview');
  });

  it('role pages use the nav label', () => {
    expect(pageTitle(getRouteInfo('/client/balance'))).toBe('Balance · Philview');
    expect(pageTitle(getRouteInfo('/accountant/documents'))).toBe('Document Requests · Philview');
    expect(pageTitle(getRouteInfo('/broker/appointments'))).toBe('Appointments · Philview');
  });

  it('pages with no nav label still get one', () => {
    expect(pageTitle(getRouteInfo('/client/profile'))).toBe('Profile · Philview');
    expect(pageTitle(getRouteInfo('/client/company'))).toBe('Company Information · Philview');
    expect(pageTitle(getRouteInfo('/client/wishlist'))).toBe('Saved Properties · Philview');
  });

  it('property detail uses the property name when known, a generic label otherwise', () => {
    expect(pageTitle(getRouteInfo('/properties/abc'), { propertyName: 'Tierra Vista' })).toBe('Tierra Vista · Philview');
    expect(pageTitle(getRouteInfo('/properties/abc'))).toBe('Property · Philview');
  });

  it('unknown routes', () => {
    expect(pageTitle(getRouteInfo('/does-not-exist'))).toBe('Page not found · Philview');
  });

  it('every public route has its own title', () => {
    const routes = ['/features', '/our-story', '/featured-projects', '/buyers-guide', '/faqs', '/contact', '/properties', '/login', '/terms', '/privacy', '/cookies'];
    const titles = routes.map((r) => pageTitle(getRouteInfo(r)));
    expect(new Set(titles).size).toBe(routes.length);
    for (const t of titles) expect(t).not.toBe(BRAND_TITLE);
  });
});
