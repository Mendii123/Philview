import { describe, it, expect, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { FRESH_SIGN_IN_WINDOW_MS, clearFreshSignIn, isFreshSignIn, markFreshSignIn } from '@/lib/signInFlow';

/**
 * 2026-10-01, Bench: refreshing the sign-in code screen emailed another code every time. A refresh
 * now signs the half-finished sign-in out to the login page; only the Resend button sends again.
 */
const read = (...parts: string[]) => readFileSync(join(process.cwd(), 'src', ...parts), 'utf8');
const NOW = Date.UTC(2026, 9, 1, 12, 0, 0);

afterEach(() => clearFreshSignIn());

describe('a sign-in happening now vs a restored session', () => {
  it('a sign-in this tab started is fresh, whatever the token says', () => {
    markFreshSignIn();
    expect(isFreshSignIn(undefined, NOW)).toBe(true);
    expect(isFreshSignIn(NOW / 1000 - 3600, NOW)).toBe(true);
  });

  it('after a reload, only a token issued in the last two minutes counts (Google redirect)', () => {
    expect(isFreshSignIn(NOW / 1000 - 30, NOW)).toBe(true);
    expect(isFreshSignIn((NOW - FRESH_SIGN_IN_WINDOW_MS) / 1000, NOW)).toBe(false);
    expect(isFreshSignIn(NOW / 1000 - 3600, NOW)).toBe(false);
    expect(isFreshSignIn(undefined, NOW)).toBe(false);
  });
});

describe('wiring', () => {
  const session = read('lib', 'useAuthSession.ts');
  const authPage = read('components', 'AuthPage.tsx');
  const panel = read('components', 'StaffSecondFactorPanel.tsx');

  it('a reload that owes a code is signed out to the login page, never shown the code screen', () => {
    expect(session).toMatch(
      /if \(isFreshSignIn\(claims\.auth_time\)\) \{\s*setPendingSecondFactor\(resolvedUser\);\s*return;\s*\}\s*setPendingSecondFactor\(null\);\s*await signOut\(auth\);/
    );
    expect(session).toMatch(/router\.replace\("\/login"\);\s*return;\s*\}/);
  });

  it('every sign-in path marks itself fresh, through the one helper they all call first', () => {
    expect(authPage).toMatch(/const rememberThisSignIn = \(\) => \{\s*markFreshSignIn\(\);/);
  });

  it('the code screen sends once when it opens; only the button resends', () => {
    expect(panel).toMatch(/if \(sentOnce\.current\) return;\s*sentOnce\.current = true;\s*void sendCode\(false\);/);
    expect(panel).toContain('onClick={() => void sendCode(true)}');
    expect(panel.match(/sendCode\(true\)/g)).toHaveLength(1);
    // The first send no longer depends on the parent's callback identity.
    expect(panel).toMatch(/const sendCode = React\.useCallback\(async \(resend: boolean\) => \{[\s\S]*?\}, \[\]\);/);
  });

  it('every "Forgot password?" goes through Philview\'s own email', () => {
    for (const file of [['components', 'AuthPage.tsx'], ['components', 'ProfileSettingsPage.tsx'], ['components', 'TempPasswordPanel.tsx']]) {
      const source = read(...file);
      expect(source, file.join('/')).toContain('await requestPasswordReset(');
      expect(source, file.join('/')).not.toMatch(/sendPasswordResetEmail\(/);
    }
  });
});
