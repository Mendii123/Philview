import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { MALOLOS_HEIGHTS_CENTER, MALOLOS_HEIGHTS_ZOOM } from '@/lib/googleMapsLoader';

/**
 * Every Philview map opens on Malolos Heights Estate, and this is the only place that says so
 * in a way a build can check.
 *
 * Before 2026-09-13 three constants disagreed: the browse map (public / broker / client) and
 * Android's Properties map both opened on Manila — 14.5995, 120.9842 at zoom 11, a regional
 * view of the wrong province — while the accountant's location picker opened near Malolos but
 * ~5.9 km west of the estate. The thesis deployment covers exactly one subdivision, so three
 * origins was three chances to be wrong.
 *
 * The Android half (`defaultMapCenter` / `defaultMapZoom` in `PropertiesScreen.kt`) is a
 * hand-kept mirror with **no build-time link**, the same arrangement as
 * `passwordPolicy.ts`/`PasswordPolicy.kt` and `glbValidation.ts`/`GlbValidation.kt`. This suite
 * cannot reach the mobile repo, so it pins the web side and the mobile repo pins its own; the
 * tests on each side are the link.
 */
describe('map default centre', () => {
  it('is Malolos Heights Estate, not Manila', () => {
    // Nominatim 2026-09-13: "Malolos Heights Estate, Santor, Niugan, Malolos, Bulacan".
    expect(MALOLOS_HEIGHTS_CENTER).toEqual({ lat: 14.8357025, lng: 120.8592187 });
    // The Manila pair this replaced, pinned so it cannot quietly come back.
    expect(MALOLOS_HEIGHTS_CENTER.lat).not.toBeCloseTo(14.5995, 3);
    expect(MALOLOS_HEIGHTS_CENTER.lng).not.toBeCloseTo(120.9842, 3);
  });

  it('sits inside the estate bounding box Nominatim reports', () => {
    // 14.8340328..14.8372549 / 120.8573907..120.8607485 — roughly 360 m across. A centre that
    // drifts outside this is pointing at something other than the estate.
    expect(MALOLOS_HEIGHTS_CENTER.lat).toBeGreaterThan(14.8340328);
    expect(MALOLOS_HEIGHTS_CENTER.lat).toBeLessThan(14.8372549);
    expect(MALOLOS_HEIGHTS_CENTER.lng).toBeGreaterThan(120.8573907);
    expect(MALOLOS_HEIGHTS_CENTER.lng).toBeLessThan(120.8607485);
  });

  it('opens at a subdivision-scale zoom, not a regional one', () => {
    // z11 showed Angeles to Antipolo. A ~360 m estate needs to actually be visible.
    expect(MALOLOS_HEIGHTS_ZOOM).toBe(16);
    expect(MALOLOS_HEIGHTS_ZOOM).toBeGreaterThanOrEqual(15);
  });
});

describe('the constant is actually used', () => {
  // A shared constant nothing imports is just a comment. These read source text rather than
  // rendering, because vitest runs with no jsdom and neither component is reachable otherwise.
  const read = (p: string) => readFileSync(join(process.cwd(), p), 'utf8');

  it('drives the browse map used by public, broker and client', () => {
    const src = read('src/components/PropertyMapView.tsx');
    expect(src).toContain('MALOLOS_HEIGHTS_CENTER');
    expect(src).toContain('MALOLOS_HEIGHTS_ZOOM');
    expect(src).not.toMatch(/lat:\s*14\.5995/);
  });

  it('drives the accountant location picker', () => {
    const src = read('src/components/dashboards/AccountantDashboard.tsx');
    expect(src).toContain('DEFAULT_PICKER_CENTER = MALOLOS_HEIGHTS_CENTER');
    expect(src).not.toMatch(/lat:\s*14\.8449/);
  });
});
