import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { join } from 'path';
import { getRouteInfo } from '@/lib/appRoutes';
import { buildCsp } from '@/lib/csp';
import { REMEMBER_ME_KEY, REMEMBER_ME_MS } from '@/lib/rememberMe';
import {
  DARK_MODE_STORAGE_KEY,
  SESSION_HINT_ATTRIBUTE,
  SESSION_HINT_SCRIPT,
  rendersPageBeforeAuthResolves,
  syncSessionHint,
} from '@/lib/sessionHint';

/**
 * Q74. Public routes render their real page while auth resolves, so the server HTML carries the body;
 * an inline <head> script marks a probable signed-in session so CSS can cover that page with the
 * loading card instead of flashing it. See src/lib/sessionHint.ts.
 *
 * There is no DOM in this suite (`environment: 'node'`), so the script -- a string -- is executed
 * against hand-made `document`/storage stand-ins, and the wiring into layout/AppShell/CSS is pinned
 * as source text, the way the rules suites pin `firestore.rules`.
 */

const API_KEY = 'AIzaFakeKeyForTests';
const DEFAULT_USER_KEY = `firebase:authUser:${API_KEY}:[DEFAULT]`;

type StoreInit = Record<string, string> | 'throws';

function makeStorage(init: StoreInit) {
  if (init === 'throws') {
    return {
      get length(): number {
        throw new Error('SecurityError: storage blocked');
      },
      key(): string | null {
        throw new Error('SecurityError: storage blocked');
      },
      getItem(): string | null {
        throw new Error('SecurityError: storage blocked');
      },
    };
  }
  const keys = Object.keys(init);
  return {
    get length() {
      return keys.length;
    },
    key: (i: number) => keys[i] ?? null,
    getItem: (k: string) => (Object.prototype.hasOwnProperty.call(init, k) ? init[k] : null),
  };
}

function runHintScript({ local = {}, session = {} }: { local?: StoreInit; session?: StoreInit } = {}) {
  const attributes = new Map<string, string>();
  const classes = new Set<string>();
  const documentElement = {
    setAttribute: (name: string, value: string) => attributes.set(name, value),
    classList: { add: (c: string) => classes.add(c) },
  };
  // Executing the real inline script (a compile-time constant) is the point of this helper.
  const run = new Function('document', 'localStorage', 'sessionStorage', SESSION_HINT_SCRIPT);
  run({ documentElement }, makeStorage(local), makeStorage(session));
  return { hinted: attributes.has(SESSION_HINT_ATTRIBUTE), dark: classes.has('dark') };
}

const read = (path: string) => readFileSync(join(process.cwd(), path), 'utf8');

describe('which routes render their page before auth resolves', () => {
  it.each(['/', '/features', '/faqs', '/our-story', '/about', '/properties', '/properties/abc123', '/contact', '/terms'])(
    '%s renders its real page (crawlable server HTML)',
    (path) => {
      expect(rendersPageBeforeAuthResolves(getRouteInfo(path))).toBe(true);
    },
  );

  // Each of these redirects someone once auth resolves, so rendering it first would flash the wrong
  // page. `/login` is public, but it is the one public route that sends a signed-in user to a dashboard.
  it.each(['/login', '/client', '/client/balance', '/owner/approvals', '/no-such-page'])(
    '%s keeps the loading card',
    (path) => {
      expect(rendersPageBeforeAuthResolves(getRouteInfo(path))).toBe(false);
    },
  );
});

describe('the inline session-hint script', () => {
  it('marks nothing for an anonymous visitor with empty storage (control)', () => {
    expect(runHintScript()).toEqual({ hinted: false, dark: false });
  });

  it('hints a session from an unexpired "remember me" stamp', () => {
    const stamp = String(Date.now() + REMEMBER_ME_MS / 2);
    expect(runHintScript({ local: { [REMEMBER_ME_KEY]: stamp } }).hinted).toBe(true);
  });

  it('does not hint from an expired or unparseable stamp', () => {
    expect(runHintScript({ local: { [REMEMBER_ME_KEY]: String(Date.now() - 1000) } }).hinted).toBe(false);
    expect(runHintScript({ local: { [REMEMBER_ME_KEY]: 'not-a-number' } }).hinted).toBe(false);
  });

  it("hints from Firebase's session-persistence user key (sign-in without remember me)", () => {
    expect(runHintScript({ session: { other: 'x', [DEFAULT_USER_KEY]: '{}' } }).hinted).toBe(true);
  });

  it("hints from Firebase's local-persistence user key (before it migrates to IndexedDB)", () => {
    expect(runHintScript({ local: { [DEFAULT_USER_KEY]: '{}' } }).hinted).toBe(true);
  });

  it('ignores the secondary app used to create staff accounts, and other Firebase keys', () => {
    expect(
      runHintScript({
        session: {
          [`firebase:authUser:${API_KEY}:secondary`]: '{}',
          [`firebase:redirectUser:${API_KEY}:[DEFAULT]`]: '{}',
          [`firebase:pendingRedirect:${API_KEY}:[DEFAULT]`]: '"true"',
        },
      }).hinted,
    ).toBe(false);
  });

  it('survives storage that throws, and falls toward no hint', () => {
    expect(() => runHintScript({ local: 'throws', session: 'throws' })).not.toThrow();
    expect(runHintScript({ local: 'throws', session: 'throws' })).toEqual({ hinted: false, dark: false });
  });

  it('one unreadable store does not hide a signal found in another', () => {
    const stamp = String(Date.now() + 60_000);
    expect(runHintScript({ local: { [REMEMBER_ME_KEY]: stamp }, session: 'throws' }).hinted).toBe(true);
    expect(runHintScript({ local: 'throws', session: { [DEFAULT_USER_KEY]: '{}' } }).hinted).toBe(true);
  });

  it('applies dark mode before first paint, from the key Navigation writes', () => {
    expect(runHintScript({ local: { [DARK_MODE_STORAGE_KEY]: 'true' } }).dark).toBe(true);
    expect(runHintScript({ local: { [DARK_MODE_STORAGE_KEY]: 'false' } }).dark).toBe(false);
  });

  it('cannot close its own <script> element', () => {
    expect(SESSION_HINT_SCRIPT.toLowerCase()).not.toContain('</script');
  });
});

describe('syncSessionHint keeps the attribute true to the resolved session', () => {
  it('sets it when signed in and removes it when signed out', () => {
    const attrs = new Set<string>();
    const root = {
      setAttribute: (name: string) => void attrs.add(name),
      removeAttribute: (name: string) => void attrs.delete(name),
    };
    syncSessionHint(root, true);
    expect(attrs.has(SESSION_HINT_ATTRIBUTE)).toBe(true);
    syncSessionHint(root, false);
    expect(attrs.has(SESSION_HINT_ATTRIBUTE)).toBe(false);
  });
});

describe('the wiring (pinned as source text)', () => {
  const layout = read('src/app/layout.tsx');
  const appShell = read('src/components/AppShell.tsx');
  const css = read('src/app/globals.css');
  const navigation = read('src/components/Navigation.tsx');

  it('layout.tsx runs the script inline in <head>, before <body>', () => {
    const head = layout.slice(layout.indexOf('<head>'), layout.indexOf('</head>'));
    expect(head).toContain('dangerouslySetInnerHTML={{ __html: SESSION_HINT_SCRIPT }}');
    expect(layout.indexOf('</head>')).toBeLessThan(layout.indexOf('<body'));
    // The script adds an attribute and a class to <html> before React hydrates it.
    expect(layout).toMatch(/<html[^>]*suppressHydrationWarning/);
  });

  it('AppShell gates the loading card on the route, and marks the pending shell', () => {
    expect(appShell).toContain('if (isAuthInitializing && !rendersPageBeforeAuthResolves(routeInfo))');
    expect(appShell).toContain('data-auth-pending={isAuthInitializing ? "" : undefined}');
    expect(appShell).toContain('className="session-restore-overlay"');
    expect(appShell).toContain('syncSessionHint(document.documentElement, currentUser !== null)');
  });

  it('globals.css hides the overlay by default and swaps it in only under a hint AND a pending shell', () => {
    expect(css).toMatch(/\.session-restore-overlay\s*\{\s*display:\s*none;/);
    const hinted = `html[${SESSION_HINT_ATTRIBUTE}] [data-auth-pending]`;
    expect(css).toContain(`${hinted} > .session-restore-overlay {`);
    expect(css).toContain(`${hinted} > :not(.session-restore-overlay) {`);
  });

  it('Navigation persists dark mode under the key the script reads', () => {
    expect(navigation).toContain('localStorage.setItem(DARK_MODE_STORAGE_KEY');
    expect(navigation).not.toContain("'philview-dark-mode'");
  });
});

describe('CSP still allows the inline script', () => {
  // A nonce or hash source makes browsers IGNORE 'unsafe-inline'. The hint script has no nonce, so
  // either the policy keeps 'unsafe-inline' with no nonce/hash beside it, or the script gets a nonce.
  it("keeps 'unsafe-inline' and no nonce/hash in script-src while the script carries no nonce", () => {
    const layout = read('src/app/layout.tsx');
    if (/nonce=/.test(layout)) return;
    const scriptSrc = buildCsp()
      .split(';')
      .map((part) => part.trim().split(/\s+/))
      .find(([name]) => name === 'script-src')
      ?.slice(1) ?? [];
    expect(scriptSrc).toContain("'unsafe-inline'");
    expect(scriptSrc.filter((v) => /^'(nonce-|sha(256|384|512)-)/.test(v))).toEqual([]);
  });
});
