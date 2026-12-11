import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'fs';
import { join } from 'path';

/**
 * QA #10. A signed-out visitor can change the theme, and dark mode uses the reverse PhilView mark
 * instead of a white plate behind the navy one.
 *
 * There is no DOM in this suite (`environment: 'node'`), so the wiring is pinned as source text, the
 * way sessionHint.test.ts pins Navigation's storage key. The rule that matters most is the hydration
 * one: the signed-out header is server-rendered, and `isDark` is read from localStorage on the
 * client, so anything in that markup chosen from `isDark` renders differently on the server and the
 * client in dark mode. CSS (`dark:` keyed on the class the head script sets) has to do the choosing.
 */

const root = process.cwd();
const read = (rel: string) => readFileSync(join(root, rel), 'utf8');

const navigation = read('src/components/Navigation.tsx');
const authPage = read('src/components/AuthPage.tsx');
const css = read('src/app/globals.css');

const signedOutStart = navigation.indexOf('if (!currentUser) {');
const signedOutEnd = navigation.indexOf('const navItems = getNavItemsForRole');
const signedOut = navigation.slice(signedOutStart, signedOutEnd);

describe('signed-out theme toggle (QA #10)', () => {
  it('finds the signed-out branch (control: the slice is not empty)', () => {
    expect(signedOutStart).toBeGreaterThan(-1);
    expect(signedOutEnd).toBeGreaterThan(signedOutStart);
    expect(signedOut).toContain('Get Started');
  });

  it('renders a toggle in the desktop header AND the mobile sheet, both through toggleDark', () => {
    expect(navigation).toMatch(/const toggleDarkFromPage = \(\) => toggleDark\(/);
    const uses = signedOut.match(/onClick=\{toggleDarkFromPage\}/g) ?? [];
    expect(uses).toHaveLength(2);
  });

  it('gives the icon-only control a static accessible name', () => {
    expect(signedOut).toContain('aria-label="Toggle dark mode"');
  });

  it('swaps icons and labels with CSS, never with isDark (SSR hydration)', () => {
    expect(signedOut).toMatch(/<Moon className="[^"]*\bdark:hidden\b/);
    expect(signedOut).toMatch(/<Sun className="[^"]*\bhidden\b[^"]*\bdark:block\b/);
    expect(signedOut).toContain('<span className="dark:hidden">');
    expect(signedOut).toContain('<span className="hidden dark:inline">');
    // Comments may explain the rule; the markup itself must not read the state.
    const code = signedOut.replace(/\{\/\*[\s\S]*?\*\/\}/g, '').replace(/\/\/.*$/gm, '');
    expect(code).not.toMatch(/\bisDark\b/);
  });

  it('still persists the choice under the key the head script reads', () => {
    expect(navigation).toContain('localStorage.setItem(DARK_MODE_STORAGE_KEY');
  });
});

describe('reverse PhilView mark in dark mode (QA #10)', () => {
  it('ships the white-wordmark asset copied from Android', () => {
    expect(existsSync(join(root, 'public/philview-logo-light.png'))).toBe(true);
  });

  it('header renders both marks and lets CSS pick one, with no white plate', () => {
    expect(navigation).toContain("const philviewLogoLight = '/philview-logo-light.png'");
    expect(navigation).toMatch(/src=\{philviewLogo\}[^>]*'dark:hidden'/);
    expect(navigation).toMatch(/src=\{philviewLogoLight\}[^>]*'hidden dark:block'/);
    // Every PhilView mark in the header goes through the swap.
    expect(navigation.match(/<PhilviewMark /g) ?? []).toHaveLength(2);
    expect(navigation).not.toMatch(/src=\{philviewLogo\}[^>]*bg-logo-plate/);
  });

  it('AuthPage card renders both marks with no white plate', () => {
    expect(authPage).toContain("const philviewLogoLight = '/philview-logo-light.png'");
    expect(authPage).toMatch(/src=\{philviewLogo\}[^>]*className="[^"]*\bdark:hidden\b/);
    expect(authPage).toMatch(/src=\{philviewLogoLight\}[^>]*className="hidden [^"]*\bdark:block\b/);
    expect(authPage).not.toContain('dark:bg-logo-plate');
  });

  it('never downloads the mark it is hiding: every swapped image is lazy', () => {
    // An eager <img> is fetched even under display:none, so rendering both marks cost every visitor
    // both PNGs. A lazy image with no layout box is never requested; the visible one is in the
    // viewport and loads at once. Each of the four swapped tags must say so.
    const swapped = [navigation, authPage].flatMap(
      (source) => source.match(/<img\b[^>]*src=\{philviewLogo(?:Light)?\}[^>]*>/g) ?? []
    );
    expect(swapped).toHaveLength(4);
    for (const tag of swapped) {
      expect(tag, tag).toMatch(/\bloading="lazy"/);
      expect(tag, tag).toMatch(/\bdecoding="async"/);
      expect(tag, tag).not.toMatch(/loading="eager"|fetchPriority/);
    }
  });

  it('the Philstar logo has no plate (team QA 2026-11-01, QG-3); the --logo-plate token stays', () => {
    expect(navigation).not.toMatch(/philstar-logo\.png"[^>]*dark:bg-logo-plate/);
    // QR codes (ArShowcase, GetAppDock) and the footer still paint on it.
    expect(css).toMatch(/--logo-plate:\s*#ffffff;/);
    expect(css).toContain('--color-logo-plate: var(--logo-plate);');
  });
});
