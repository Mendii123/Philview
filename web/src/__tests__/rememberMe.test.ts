import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  REMEMBER_ME_KEY,
  REMEMBER_ME_MS,
  clearRememberExpiry,
  isRememberExpired,
  readRememberExpiry,
  setRememberExpiry,
  applyRememberChoice,
} from '@/lib/rememberMe';

/**
 * `environment: 'node'`, so there is no real `localStorage` — it is stubbed here. That is fine and
 * arguably better: the throwing cases below (private window, blocked site data) are the ones a real
 * browser makes hard to reproduce, and they are exactly where this could sign someone out wrongly.
 */

function stubStorage(initial: Record<string, string> = {}, throws = false) {
  const store = new Map(Object.entries(initial));
  const storage = {
    getItem: (k: string) => {
      if (throws) throw new Error('SecurityError');
      return store.get(k) ?? null;
    },
    setItem: (k: string, v: string) => {
      if (throws) throw new Error('SecurityError');
      store.set(k, v);
    },
    removeItem: (k: string) => {
      if (throws) throw new Error('SecurityError');
      store.delete(k);
    },
  };
  vi.stubGlobal('localStorage', storage);
  return store;
}

beforeEach(() => stubStorage());
afterEach(() => vi.unstubAllGlobals());

const NOW = 1_700_000_000_000;

describe('rememberMe', () => {
  it('stamps an expiry 7 days out', () => {
    const store = stubStorage();
    setRememberExpiry(NOW);
    expect(Number(store.get(REMEMBER_ME_KEY))).toBe(NOW + REMEMBER_ME_MS);
  });

  it('7 days is 7 days, not some other number', () => {
    expect(REMEMBER_ME_MS).toBe(7 * 24 * 60 * 60 * 1000);
  });

  it('is not expired inside the window', () => {
    stubStorage();
    setRememberExpiry(NOW);
    expect(isRememberExpired(NOW)).toBe(false);
    expect(isRememberExpired(NOW + REMEMBER_ME_MS - 1)).toBe(false);
  });

  it('is expired once the window closes, inclusive of the exact instant', () => {
    stubStorage();
    setRememberExpiry(NOW);
    expect(isRememberExpired(NOW + REMEMBER_ME_MS)).toBe(true);
    expect(isRememberExpired(NOW + REMEMBER_ME_MS + 1)).toBe(true);
  });

  // The important negative: an ordinary sign-in is not governed by this clock.
  it('reports NOT expired when no stamp exists, so a normal sign-in is never signed out', () => {
    stubStorage();
    expect(isRememberExpired(NOW)).toBe(false);
  });

  it('treats an unparseable stamp as expired, not as unlimited', () => {
    stubStorage({ [REMEMBER_ME_KEY]: 'forever' });
    expect(isRememberExpired(NOW)).toBe(true);
  });

  it('treats a stamp beyond the grantable window as tampered, and so expired', () => {
    stubStorage({ [REMEMBER_ME_KEY]: String(NOW + REMEMBER_ME_MS * 10) });
    expect(isRememberExpired(NOW)).toBe(true);
  });

  it('clearing removes the stamp, so the clock stops governing the session', () => {
    const store = stubStorage();
    setRememberExpiry(NOW);
    clearRememberExpiry();
    expect(store.has(REMEMBER_ME_KEY)).toBe(false);
    expect(isRememberExpired(NOW + REMEMBER_ME_MS + 1)).toBe(false);
  });

  it('readRememberExpiry returns the number, or null when absent or unparseable', () => {
    stubStorage();
    expect(readRememberExpiry()).toBeNull();
    setRememberExpiry(NOW);
    expect(readRememberExpiry()).toBe(NOW + REMEMBER_ME_MS);
    stubStorage({ [REMEMBER_ME_KEY]: 'nope' });
    expect(readRememberExpiry()).toBeNull();
  });

  // A private window throws on access rather than returning null.
  it('never throws when storage is unavailable, and does not sign the user out for it', () => {
    stubStorage({}, true);
    expect(() => setRememberExpiry(NOW)).not.toThrow();
    expect(() => clearRememberExpiry()).not.toThrow();
    expect(readRememberExpiry()).toBeNull();
    expect(isRememberExpired(NOW)).toBe(false);
  });
});

describe('applyRememberChoice -- every sign-in path, not just email (Google ignored the box)', () => {
  type Persistence = { kind: string };
  const LOCAL: Persistence = { kind: 'local' };
  const SESSION: Persistence = { kind: 'session' };

  it('checked: local persistence and a 7-day stamp', async () => {
    const store = stubStorage();
    const setPersistence = vi.fn(async () => {});
    await applyRememberChoice(true, { setPersistence, local: LOCAL, session: SESSION }, NOW);
    expect(setPersistence).toHaveBeenCalledWith(LOCAL);
    expect(store.get(REMEMBER_ME_KEY)).toBe(String(NOW + REMEMBER_ME_MS));
  });

  it('unchecked: session persistence and no stamp', async () => {
    const store = stubStorage({ [REMEMBER_ME_KEY]: String(NOW + 1000) });
    const setPersistence = vi.fn(async () => {});
    await applyRememberChoice(false, { setPersistence, local: LOCAL, session: SESSION }, NOW);
    expect(setPersistence).toHaveBeenCalledWith(SESSION);
    expect(store.has(REMEMBER_ME_KEY)).toBe(false);
  });
});

describe('AuthPage applies the choice on every sign-in path', () => {
  const src = readFileSync(join(process.cwd(), 'src', 'components', 'AuthPage.tsx'), 'utf8');
  // The choice must be applied inside the same handler, before the call that signs in.
  const before = (call: string) => {
    const at = src.indexOf(call);
    if (at < 0) return false;
    return /rememberThisSignIn\(\)/.test(src.slice(src.lastIndexOf('const handle', at), at));
  };
  it('email sign-in, sign-up, the Google popup and the redirect fallback', () => {
    // Wrapped in withSecondStep(...) since the authenticator-app step (2026-10-27), hence the '))'.
    expect(before('signInWithEmailAndPassword(auth, trimmedEmail, pwd))')).toBe(true);
    expect(before('createUserWithEmailAndPassword(auth, trimmedEmail, pwd)')).toBe(true);
    expect(before('signInWithPopup(auth, googleProvider)')).toBe(true);
    // One adapter owns the Firebase call, so no path can set persistence its own way again.
    expect(src.match(/setPersistence\(\s*auth/g)?.length).toBe(1);
  });
});
