import { describe, it, expect } from 'vitest';
import type { NextConfig } from 'next';
import * as nextConfigModule from '../../next.config';

/**
 * Read through a namespace import rather than `import nextConfig from '../../next.config'`.
 *
 * **Firebase App Hosting REWRITES `next.config.ts` during its build** ("Overriding Next Config to
 * add configs optimized for Firebase App Hosting"), and the file it generates has **no default
 * export**. That is invisible locally, where the real config is a normal `export default` -- so a
 * bare default import type-checks clean on this machine and fails the *deploy* with
 * `TS1192: Module '"/workspace/next.config"' has no default export`.
 *
 * It only started failing when Next went 16.1.1 -> 16.3.5, which widened what `next build`
 * type-checks to include `src/__tests__`. **The deploy is the only place this can be caught**, and
 * a failed App Hosting build does not roll out, so the symptom is a deploy that reports
 * "Deploy complete!" while production silently keeps serving the previous build.
 */
const nextConfig: NextConfig =
  (nextConfigModule as { default?: NextConfig }).default ??
  (nextConfigModule as unknown as NextConfig);

/**
 * Security response headers are configuration, and configuration is exactly the kind of thing that
 * gets dropped in a merge and noticed by nobody. These tests read the real `next.config.ts` and
 * assert the headers it will actually serve.
 *
 * Two of the values encode a *verified fact about the codebase* rather than a preference, and those
 * are the ones worth pinning:
 *
 *   frame-ancestors / X-Frame-Options -- nothing needs to embed this app. The app embedding other
 *     origins (Maps/YouTube in PropertyDetailPage) is unaffected; these govern who may frame US.
 *
 *   Permissions-Policy -- there is no getUserMedia, navigator.geolocation or capture= anywhere in
 *     src, which is the only reason camera/microphone/geolocation can be denied outright. If a web
 *     camera flow is ever added, this test should fail and force the list to be revisited, rather
 *     than the feature silently not working.
 */

type HeaderEntry = { key: string; value: string };

const getHeaders = async (): Promise<HeaderEntry[]> => {
  if (typeof nextConfig.headers !== 'function') {
    throw new Error('next.config.ts defines no headers() function');
  }
  const routes = await nextConfig.headers();
  expect(routes).toHaveLength(1);
  expect(routes[0].source).toBe('/:path*'); // must cover every route, API routes included
  return routes[0].headers as HeaderEntry[];
};

const valueOf = (headers: HeaderEntry[], key: string) =>
  headers.find((h) => h.key.toLowerCase() === key.toLowerCase())?.value;

describe('security response headers', () => {
  it('applies to every path, not just pages', async () => {
    const headers = await getHeaders();
    expect(headers.length).toBeGreaterThan(0);
  });

  it('denies framing, via both the legacy and modern header', async () => {
    const headers = await getHeaders();
    expect(valueOf(headers, 'X-Frame-Options')).toBe('DENY');
    expect(valueOf(headers, 'Content-Security-Policy')).toContain("frame-ancestors 'none'");
  });

  // Until 2026-09-30 there were TWO CSP headers: `frame-ancestors 'none'` alone, enforced, and the
  // full Q38 policy as Report-Only. The full policy was promoted after a browser pass over every
  // surface, and the test that pinned "ONLY frame-ancestors is enforced" was deleted in that commit,
  // as its own comment asked, rather than loosened. What must hold now:
  it('enforces exactly ONE CSP header -- the full policy, frame-ancestors included', async () => {
    const headers = await getHeaders();
    const csps = headers.filter((h) => h.key.toLowerCase() === 'content-security-policy');
    expect(csps).toHaveLength(1);
    expect(csps[0].value).toMatch(/default-src 'self'/);
    expect(csps[0].value).toMatch(/connect-src /);
    expect(csps[0].value).toContain("frame-ancestors 'none'");
    // No leftover Report-Only copy: it would double every report and read as "not yet enforced".
    expect(valueOf(headers, 'Content-Security-Policy-Report-Only')).toBeUndefined();
  });

  it('disables MIME sniffing', async () => {
    const headers = await getHeaders();
    expect(valueOf(headers, 'X-Content-Type-Options')).toBe('nosniff');
  });

  it('does not leak full URLs cross-origin', async () => {
    const headers = await getHeaders();
    expect(valueOf(headers, 'Referrer-Policy')).toBe('strict-origin-when-cross-origin');
  });

  it('denies the powerful features this app does not use', async () => {
    const headers = await getHeaders();
    const policy = valueOf(headers, 'Permissions-Policy') ?? '';
    for (const feature of ['camera', 'microphone', 'geolocation']) {
      expect(policy).toContain(`${feature}=()`);
    }
  });

  it('sets HSTS for a year including subdomains, but does not commit to preload', async () => {
    const headers = await getHeaders();
    const hsts = valueOf(headers, 'Strict-Transport-Security') ?? '';
    expect(hsts).toContain('max-age=31536000');
    expect(hsts).toContain('includeSubDomains');
    // `preload` is a hard-to-reverse commitment requiring browser-list submission -- keep it out
    // unless that has actually been done.
    expect(hsts).not.toContain('preload');
  });
});
