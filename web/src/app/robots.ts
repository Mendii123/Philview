import type { MetadataRoute } from 'next';

/**
 * `/robots.txt`. Without it the catch-all answered the 404 page (QA 2026-10-13). The public pages
 * are open to crawlers; everything behind a sign-in, and the API, is not worth a crawl.
 */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: '*',
      allow: '/',
      disallow: ['/api/', '/login', '/client', '/broker', '/accountant', '/marketing', '/director', '/owner'],
    },
  };
}
