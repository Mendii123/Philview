import type { MetadataRoute } from 'next';

/**
 * Installable web app (respondent feedback 2026-10-27, item 18, Ken Ryan Calvez): Chrome and Edge on
 * desktop and Android offer "Install PHILVIEW" from this manifest. Next serves it at
 * /manifest.webmanifest and links it from every page's head.
 *
 * It opens at /login: a signed-in user is sent straight on to their own dashboard (AppShell), a
 * signed-out one signs in. There is deliberately NO service worker: every page here reads live
 * Firestore data behind a sign-in, and a cache that served a stale balance or a signed-out shell would
 * be worse than no offline mode. Current Chrome installs from the manifest alone.
 */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'PHILVIEW by Philstar',
    short_name: 'PHILVIEW',
    description: 'Explore Malolos Heights Estate houses and lots, ask Philip, book viewings and follow your payments.',
    id: '/',
    start_url: '/login',
    scope: '/',
    display: 'standalone',
    background_color: '#ffffff',
    theme_color: '#1f518d',
    icons: [
      { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: '/icons/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  };
}
