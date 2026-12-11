import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import manifest from '@/app/manifest';

const source = (relativePath: string) => readFileSync(join(process.cwd(), relativePath), 'utf8');

/** Respondent feedback 2026-10-27: item 8 (Mark Jayson Diaz) and item 18 (Ken Ryan Calvez). */
describe('landing explains PHILVIEW (item 8)', () => {
  it('a short "What is PHILVIEW?" block sits right under the hero, before the AR showcase', () => {
    const landing = source('src/components/LandingPage.tsx');
    expect(landing.indexOf('<WhatIsPhilview />')).toBeGreaterThan(0);
    expect(landing.indexOf('<WhatIsPhilview />')).toBeLessThan(landing.indexOf('<ArShowcase />'));
    expect(source('src/components/home/WhatIsPhilview.tsx')).toContain('What is PHILVIEW?');
  });
});

describe('installable web app (item 18)', () => {
  const m = manifest();

  it('has what Chrome needs to offer an install', () => {
    expect(m.name).toBeTruthy();
    expect(m.display).toBe('standalone');
    expect(m.start_url).toBe('/login');
    const sizes = (m.icons ?? []).map((icon) => icon.sizes);
    expect(sizes).toContain('192x192');
    expect(sizes).toContain('512x512');
  });

  it('every icon file exists in public/', () => {
    for (const icon of m.icons ?? []) {
      expect(existsSync(join(process.cwd(), 'public', icon.src))).toBe(true);
    }
  });

  it('ships no service worker (a cache must never serve a stale balance)', () => {
    expect(existsSync(join(process.cwd(), 'public', 'sw.js'))).toBe(false);
  });
});
