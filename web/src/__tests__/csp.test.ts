import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { join } from 'path';
import {
  buildCsp,
  buildReportTo,
  CSP_HEADER_NAME,
  CSP_REPORT_PATH,
  REPORT_ONLY,
} from '@/lib/csp';

/**
 * The point of these tests is not "the string contains what we wrote". It is to pin the handful of
 * entries whose absence would take the application down, and the deliberate absences that someone
 * will otherwise "helpfully" add back.
 *
 * A CSP is the rare config where a mistake is not a degradation but an outage: drop
 * `https://*.googleapis.com` from connect-src and Firestore stops, which is every page.
 */

const directives = (): Map<string, string[]> => {
  const map = new Map<string, string[]>();
  for (const part of buildCsp().split(';')) {
    const [name, ...values] = part.trim().split(/\s+/);
    if (name) map.set(name, values);
  }
  return map;
};

describe('CSP is enforced (since 2026-09-30, after a full browser pass)', () => {
  // It shipped Report-Only from Q38 until a pass over every surface came back clean. `REPORT_ONLY`
  // is the emergency switch back; flipping it also needs the separate frame-ancestors header restored
  // in next.config.ts (securityHeaders.test.ts pins that pairing).
  it('is enforced', () => {
    expect(REPORT_ONLY).toBe(false);
    expect(CSP_HEADER_NAME).toBe('Content-Security-Policy');
  });

  it('points violations at the collector, in both the legacy and modern form', () => {
    const csp = buildCsp();
    expect(csp).toContain(`report-uri ${CSP_REPORT_PATH}`);
    expect(csp).toContain('report-to csp-endpoint');
  });

  it('emits a Report-To group matching the report-to directive', () => {
    const parsed = JSON.parse(buildReportTo());
    expect(parsed.group).toBe('csp-endpoint');
    expect(parsed.endpoints).toEqual([{ url: CSP_REPORT_PATH }]);
  });
});

describe('directives whose absence would break the app', () => {
  it('allows googleapis over connect-src — without this, Firestore and Auth stop', () => {
    expect(directives().get('connect-src')).toContain('https://*.googleapis.com');
  });

  it('allows the model-viewer script origin used by app/layout.tsx', () => {
    expect(directives().get('script-src')).toContain('https://ajax.googleapis.com');
  });

  it('allows the reCAPTCHA loader and its challenge frame', () => {
    expect(directives().get('script-src')).toContain('https://www.google.com');
    expect(directives().get('frame-src')).toContain('https://www.google.com');
  });

  it('allows the Firebase Auth handler iframe', () => {
    expect(directives().get('frame-src')).toContain('https://*.firebaseapp.com');
  });

  it('allows blob: images, which the file-preview flows depend on', () => {
    // Chatbot and AccountantDashboard both use URL.createObjectURL for previews.
    expect(directives().get('img-src')).toContain('blob:');
  });

  it('allows blob: workers, which model-viewer uses', () => {
    expect(directives().get('worker-src')).toContain('blob:');
  });

  // The four below were all MEASURED, not derived from source (2026-09-23): a browser pass over
  // philview.org plus 30 days of production reports. Each would break a real surface once enforced.
  it('allows the Maps JavaScript API script and tiles — without them every map is blocked', () => {
    // One Map View load: 12 script-src and 13 img-src violations against maps.googleapis.com. The
    // site plan, the property map and the accountant's location picker all load it.
    expect(directives().get('script-src')).toContain('https://maps.googleapis.com');
    expect(directives().get('img-src')).toContain('https://maps.googleapis.com');
  });

  it("allows blob: over connect-src — model-viewer fetches a GLB's embedded textures as blob: URLs", () => {
    // 26 violations per 3D view (homepage dialog and the detail page's 3D tab), every one raised by
    // model-viewer.min.js. Enforced, the models would load without their textures.
    expect(directives().get('connect-src')).toContain('blob:');
  });

  it("allows reCAPTCHA's runtime beacons, not just its loader", () => {
    // api2/clr is an XHR, so a source read cannot see it; production reported it 9 times on /login.
    expect(directives().get('connect-src')).toContain('https://www.google.com');
  });

  it("allows Analytics' tag-diagnostics beacon, an image request from the gtag it already loads", () => {
    expect(directives().get('img-src')).toContain('https://www.googletagmanager.com');
  });

  it('keeps the inline allowances Next currently requires', () => {
    // Removing these needs nonce plumbing through middleware. Until that exists, dropping them
    // would break hydration and styling on every page.
    expect(directives().get('script-src')).toContain("'unsafe-inline'");
    expect(directives().get('style-src')).toContain("'unsafe-inline'");
  });
});

describe('the lockdowns worth having', () => {
  it('denies framing, plugins, and off-site form posts', () => {
    const d = directives();
    expect(d.get('frame-ancestors')).toEqual(["'none'"]);
    expect(d.get('object-src')).toEqual(["'none'"]);
    expect(d.get('form-action')).toEqual(["'self'"]);
    expect(d.get('base-uri')).toEqual(["'self'"]);
  });

  it('has a default-src to fall back on', () => {
    expect(directives().get('default-src')).toEqual(["'self'"]);
  });
});

/**
 * These pin *absences*. Each one is a thing a reasonable person would add on sight, and each would
 * be wrong here — so the test carries the reason rather than leaving it to be rediscovered.
 */
describe('deliberate absences', () => {
  it("allows Firestore's connectivity probe image, which every signed-in dashboard requests", () => {
    expect(directives().get('img-src')).toContain('https://www.google.com');
  });

  it('allows Google Fonts ONLY where Google Maps needs them — our own fonts stay self-hosted', () => {
    // next/font self-hosts IBM Plex at build time, so nothing of ours needs these origins. The Maps
    // JavaScript API injects its own stylesheet and font files: one Map View load logged 2 style-src
    // and 190 font-src violations. They are granted for that, in those two directives, and no wider.
    const d = directives();
    expect(d.get('style-src')).toContain('https://fonts.googleapis.com');
    expect(d.get('font-src')).toContain('https://fonts.gstatic.com');
    for (const name of ['script-src', 'connect-src', 'img-src', 'frame-src']) {
      expect(d.get(name)).not.toContain('https://fonts.googleapis.com');
      expect(d.get(name)).not.toContain('https://fonts.gstatic.com');
    }
  });

  it('keeps the app on next/font, which is what makes the Maps-only reasoning above true', () => {
    // If someone swapped next/font for a Google Fonts <link>, the grant above would silently cover
    // it and the reasoning would be false. Pin the premise, not just the policy.
    const layout = readFileSync(join(process.cwd(), 'src/app/layout.tsx'), 'utf8');
    expect(layout).toMatch(/from ["']next\/font\/google["']/);
    expect(layout).not.toContain('fonts.googleapis.com');
  });

  it('names maps.googleapis.com in script-src, never *.googleapis.com', () => {
    // firebasestorage.googleapis.com and storage.googleapis.com serve UPLOADED files. A wildcard in
    // script-src would let anyone able to upload a .js file there run it on this origin.
    expect(directives().get('script-src')).not.toContain('https://*.googleapis.com');
  });

  it('does not allow the Hugging Face Space, which is only ever called server-side', () => {
    // /api/image-search calls it from the server; the browser never does.
    expect(buildCsp()).not.toContain('hf.space');
  });

  it("grants 'unsafe-eval' in script-src only -- the measured gltf-transform need, nowhere else", () => {
    // Report-Only found exactly one consumer (ndarray-ops via @gltf-transform/functions, see csp.ts).
    // It belongs to script-src; anywhere else it would be meaningless or a mistake.
    const d = directives();
    expect(d.get('script-src')).toContain("'unsafe-eval'");
    for (const [name, values] of d) {
      if (name !== 'script-src') expect(values, name).not.toContain("'unsafe-eval'");
    }
  });

  it('never allows a wildcard source', () => {
    const csp = buildCsp();
    expect(csp).not.toMatch(/(^|[\s;])\*([\s;]|$)/);
    expect(csp).not.toContain('http:');
  });
});
