import { describe, it, expect } from 'vitest';
import { readFileSync, existsSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { SHOWCASE_MEDIA } from '@/components/home/showcaseMedia';

/**
 * PR C of the 2026-09-26 UI overhaul: the homepage puts AR on the pedestal (Bench, spec review).
 * These pin what would quietly regress: the footage files existing and staying small, the clip
 * never autoplaying for someone who asked for reduced motion, the §14 scope line staying on the
 * section, and Philip staying the compact secondary band it was scoped to.
 */
const read = (...p: string[]) => readFileSync(join(process.cwd(), ...p), 'utf8');

describe('showcase media', () => {
  it('every poster and clip the homepage references exists in public/', () => {
    for (const [slot, media] of Object.entries(SHOWCASE_MEDIA)) {
      for (const url of [media.poster, media.mp4, media.webm].filter(Boolean) as string[]) {
        expect(existsSync(join(process.cwd(), 'public', url)), `${slot}: ${url}`).toBe(true);
      }
    }
  });

  it('clips stay under the homepage budget (2.5 MB each, posters under 150 KB)', () => {
    for (const media of Object.values(SHOWCASE_MEDIA)) {
      for (const url of [media.mp4, media.webm].filter(Boolean) as string[]) {
        expect(statSync(join(process.cwd(), 'public', url)).size, url).toBeLessThan(2.5 * 1024 * 1024);
      }
      expect(statSync(join(process.cwd(), 'public', media.poster)).size, media.poster).toBeLessThan(150 * 1024);
    }
  });
});

describe('ShowcaseVideo', () => {
  const src = read('src', 'components', 'home', 'ShowcaseVideo.tsx');

  it('is an illustration: muted, inline, looping, preload none, with a poster', () => {
    for (const attr of ['muted', 'playsInline', 'loop', 'preload="none"', 'poster={poster}']) expect(src).toContain(attr);
    const videoTag = src.slice(src.indexOf('<video'), src.indexOf('>', src.indexOf('<video')) + 1);
    expect(videoTag.length).toBeGreaterThan(10);
    expect(videoTag).not.toMatch(/\bcontrols\b/);
  });

  it('never swaps to video under prefers-reduced-motion', () => {
    expect(src).toMatch(/prefers-reduced-motion: reduce/);
    expect(src).toMatch(/if \(reduced\) return;/);
  });

  it('stays poster-first: the clip waits for the POSTER to load, then for idle (spec §8)', () => {
    // The hero is in view on first paint, so an IntersectionObserver alone swapped the high-priority
    // poster for the clip ~50 ms after it was requested (final review, finding #10). Waiting for the
    // window's load event is not enough: in this SPA it fires while only the auth card is on screen,
    // before the landing page (and its poster) even render -- measured +92 ms vs poster at +157 ms.
    expect(src).toMatch(/onLoad=\{\(\) => setPosterReady\(true\)\}/);
    expect(src).toMatch(/if \(!inView \|\| !posterReady\) return;/);
    expect(src).toMatch(/requestIdleCallback/);
    expect(src).toMatch(/cancelIdleCallback/);
  });
});

describe('homepage structure', () => {
  const landing = read('src', 'components', 'LandingPage.tsx');
  const showcase = read('src', 'components', 'home', 'ArShowcase.tsx');
  const philip = read('src', 'components', 'home', 'PhilipBand.tsx');

  it('AR comes before the capability grid, and Philip after the projects', () => {
    const ar = landing.indexOf('<ArShowcase');
    const grid = landing.indexOf('<PlatformFeaturesSection');
    const band = landing.indexOf('<PhilipBand');
    const projects = landing.indexOf('Explore Our Latest Projects');
    expect(ar).toBeGreaterThan(-1);
    expect(ar).toBeLessThan(grid);
    expect(band).toBeGreaterThan(projects);
  });

  it('the AR section states the §14 scope in plain words', () => {
    expect(showcase).toMatch(/Android app · interior furniture only/);
    expect(showcase).toMatch(/structure and exterior are shown, not edited/);
  });

  it('Philip has two states: staff get no button, everyone else chats (final review #1/#9, guests 2026-10-31)', () => {
    const shell = read('src', 'components', 'AppShell.tsx');
    expect(shell).toMatch(/philipAccess=\{philipAccessFor\(currentUser\?\.role\)\}/);
    expect(shell).not.toMatch(/canChatWithPhilip/);
    expect(philip).toMatch(/access === 'chat'/);
    expect(philip).not.toMatch(/sign-in/);
    expect(philip).not.toMatch(/canChat/);
  });

  it('Philip is a compact band: no scripted transcript, and it never claims to approve anything', () => {
    expect(philip).not.toMatch(/transcript|scripted/i);
    expect(philip).toMatch(/hands anything that needs a decision to a person/);
    expect(philip).not.toMatch(/\bapproves?\b(?! nothing)/i);
  });
});

describe('Bench, 2026-09-28: the AR steps rotate right to left, with buttons and swipe', () => {
  const showcase = read('src', 'components', 'home', 'ArShowcase.tsx');

  it('is a carousel driven by lib/carousel, with previous/next buttons and a swipe', () => {
    expect(showcase).toMatch(/from '@\/lib\/carousel'/);
    expect(showcase).toMatch(/aria-label="Previous feature"/);
    expect(showcase).toMatch(/aria-label="Next feature"/);
    expect(showcase).toMatch(/onPointerDown/);
    expect(showcase).toMatch(/swipeStep\(/);
    expect(showcase).toMatch(/aria-roledescription="carousel"/);
  });

  it('rotates on its own, but a visitor can stop it (WCAG 2.2.2) and reduced motion never starts it', () => {
    expect(showcase).toMatch(/setInterval|setTimeout/);
    expect(showcase).toMatch(/Pause the rotation|Pause rotation/);
    expect(showcase).toMatch(/prefers-reduced-motion/);
  });

  it('cover flow: the centre card full size, neighbours scaled down beside it, hidden from assistive tech', () => {
    expect(showcase).toMatch(/scale\(\$\{current \? 1 : 0\.8\}\)/);
    expect(showcase).toMatch(/aria-hidden=\{!current\}/);
  });
});

describe('Bench, 2026-09-28: the app download stays on screen, the clip is on the first screen, less text', () => {
  const landing = read('src', 'components', 'LandingPage.tsx');
  const showcase = read('src', 'components', 'home', 'ArShowcase.tsx');

  it('a floating get-app box: fixed, minimizable (never closed for good), QR only on desktop, after the cookie choice', () => {
    expect(read('src', 'components', 'AppShell.tsx')).toMatch(/<GetAppDock\b/);
    const dock = read('src', 'components', 'home', 'GetAppDock.tsx');
    expect(dock).toMatch(/\bfixed\b/);
    // QA 2026-10-19: minimizable but not permanently closable.
    expect(dock).toMatch(/'Minimize the app download'/);
    expect(dock).not.toMatch(/Hide the app download|dismissed/);
    // A phone cannot scan its own screen: the QR lives in a desktop-only block.
    expect(dock).toMatch(/hidden md:flex[^"]*"[\s\S]{0,400}ANDROID_APP_QR_SRC/);
    expect(dock).toMatch(/readConsentState/);
    expect(dock).toMatch(/localStorage/);
    expect(dock).toMatch(/catch/);
  });

  it('the recording is on the first screen at every width: a small window below lg, the phone frame above', () => {
    const videos = landing.match(/<ShowcaseVideo\b[\s\S]*?\/>/g) ?? [];
    expect(videos.length).toBe(2);
    expect(videos.some((v) => /lg:hidden/.test(v))).toBe(true);
    expect(videos.some((v) => /hidden lg:block/.test(v))).toBe(true);
  });

  it('the homepage says less', () => {
    expect(landing).not.toMatch(/<PlatformPromisesStrip/);
    expect(landing).not.toMatch(/Featuring PMDI-built landmark properties/);
    expect(landing).not.toMatch(/Humble Beginnings/);
    expect((landing.match(/<p className="text-lg/g) ?? []).length).toBeLessThanOrEqual(1);
    for (const body of showcase.match(/body: '([^']*)'/g) ?? []) expect(body.length, body).toBeLessThanOrEqual(80);
    expect(showcase).not.toMatch(/const FEATURES/);
  });
});
