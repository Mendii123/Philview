import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

/**
 * Google Analytics sets cookies, so it may start only after the visitor accepts them.
 *
 * Until 2026-09-11 firebaseClient.ts started it at IMPORT time — on every page, for every
 * visitor — and nothing in the app ever read the result (no logEvent anywhere). This pins the
 * gated shape by structure, the same way the rules suites pin firestore.rules: firebaseClient
 * cannot be imported in the node test environment without a real Firebase app.
 */
const root = process.cwd();
const clientSource = readFileSync(join(root, 'src/lib/firebaseClient.ts'), 'utf8');

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) return name === '__tests__' ? [] : sourceFiles(full);
    return /\.(ts|tsx)$/.test(name) ? [full] : [];
  });
}

describe('Analytics consent gating', () => {
  it('does not start Analytics at import time', () => {
    expect(clientSource).not.toMatch(/export const analyticsPromise/);
  });

  it('calls getAnalytics() exactly once, inside startAnalytics()', () => {
    expect(clientSource.match(/getAnalytics\(/g) ?? []).toHaveLength(1);
    const body = clientSource.slice(
      clientSource.indexOf('export function startAnalytics'),
      clientSource.indexOf('export function stopAnalytics'),
    );
    expect(body).toContain('getAnalytics(');
  });

  it('is started only by the cookie consent banner', () => {
    const callers = sourceFiles(join(root, 'src'))
      .filter((file) => !file.endsWith('firebaseClient.ts'))
      .filter((file) => /startAnalytics\(/.test(readFileSync(file, 'utf8')))
      .map((file) => relative(root, file).split('\\').join('/'));
    expect(callers).toEqual(['src/components/CookieConsentBanner.tsx']);
  });
});
