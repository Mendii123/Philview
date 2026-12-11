import { getRolePageLabel, type RouteInfo } from '@/lib/appRoutes';

/**
 * The browser-tab title for a route.
 *
 * The app renders every page through one catch-all route, so Next's `metadata` can only ever give
 * the document ONE title; before this, every page -- public, dashboard, property -- was titled
 * `BRAND_TITLE`, and five open Philview tabs read identically (2026-09-26 UI audit). Titles come
 * from `generateMetadata` in `src/app/[[...slug]]/page.tsx` via `pageTitle(getRouteInfo(...))` --
 * a client-side `document.title` loses to Next's own head management. The one exception is
 * `PropertyDetailPage`, which upgrades its title to the property's name once that has loaded.
 *
 * Pure and DOM-free so the unit suite can pin it (`pageTitles.test.ts`).
 */
export const BRAND_TITLE = 'Philview | Philstar Marketing & Development';

const SUFFIX = ' · Philview';

const PUBLIC_TITLES: Record<string, string> = {
  features: 'Features',
  about: 'Our Story',
  'our-story': 'Our Story',
  'featured-projects': 'Featured Projects',
  'buyers-guide': "Buyer's Guide",
  faqs: 'FAQs',
  contact: 'Contact Us',
  properties: 'Properties & Lots',
  login: 'Sign in',
  'reset-password': 'Reset your password',
  'verify-email': 'Verify your email',
  terms: 'Terms and Conditions',
  privacy: 'Privacy Policy',
  cookies: 'Cookie Policy',
};

/** Role pages that deliberately have no nav tab (see `ROLE_PAGE_LABELS`) still need a title. */
const UNLABELLED_ROLE_PAGES: Record<string, string> = {
  profile: 'Profile',
  company: 'Company Information',
  wishlist: 'Saved Properties',
};

export function pageTitle(route: RouteInfo, opts: { propertyName?: string } = {}): string {
  if (route.scope === 'unknown') return `Page not found${SUFFIX}`;

  if (route.scope === 'public') {
    if (route.page === 'home') return BRAND_TITLE;
    if (route.page.startsWith('property-detail/')) {
      const name = opts.propertyName?.trim();
      return `${name || 'Property'}${SUFFIX}`;
    }
    const label = PUBLIC_TITLES[route.page];
    return label ? `${label}${SUFFIX}` : BRAND_TITLE;
  }

  const label = getRolePageLabel(route.role, route.page) ?? UNLABELLED_ROLE_PAGES[route.page];
  return label ? `${label}${SUFFIX}` : BRAND_TITLE;
}
