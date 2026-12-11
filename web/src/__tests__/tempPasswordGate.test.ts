import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * Where the temporary-password screen sits in sign-in (src/lib/tempPassword.ts). There is no DOM in
 * this suite, so the wiring is pinned as source text; the decision itself is server-side and
 * tested in tempPasswordServer.test.ts.
 */
const read = (...parts: string[]) => readFileSync(join(process.cwd(), ...parts), 'utf8');
const session = read('src', 'lib', 'useAuthSession.ts');
const authPage = read('src', 'components', 'AuthPage.tsx');
const panel = read('src', 'components', 'TempPasswordPanel.tsx');

describe('the sign-in screen holds a new staff account until it chooses its own password', () => {
  it('on a fresh sign-in: every path ends in finishLogin, which checks the flag before any dashboard', () => {
    expect(session).toMatch(/const finishLogin = useCallback/);
    expect(session).toMatch(/hasTemporaryPassword\(\(await getDoc\(doc\(db, "users", user\.id\)\)\)\.data\(\)\)/);
    // Both branches of handleLogin (2FA off, and 2FA satisfied) go through it.
    expect(session.match(/finishLogin\(user, feedback\)/g)).toHaveLength(2);
    expect(session).not.toMatch(/handleLogin = useCallback\([\s\S]{0,400}completeLogin\(user, feedback\)/);
  });

  it('fails closed: an unreadable profile shows the screen, and the screen asks the server', () => {
    expect(session).toMatch(/let mustChange = true;/);
    expect(panel).toContain("fetch('/api/temp-password'");
    expect(panel).toMatch(/if \(!result\.required\) \{\s*onDone\(\);/);
  });

  it('on a reload: the restored session is held the same way', () => {
    expect(session).toMatch(/if \(hasTemporaryPassword\(profile\)\) \{\s*setCurrentUser\(null\);\s*setPendingPasswordChange\(resolvedUser\);/);
  });

  it('customers are never asked', () => {
    expect(session).toMatch(/if \(user\.role === "client"\) \{\s*completeLogin\(user, feedback\);/);
  });

  it('the sign-in page shows the panel, and finishing it signs in through the same path', () => {
    expect(authPage).toMatch(/\) : pendingPasswordChange \? \(\s*<TempPasswordPanel/);
    expect(authPage).toMatch(/onLogin\(pendingPasswordChange, \{/);
  });

  it('re-authenticates with the temporary password before changing it', () => {
    expect(panel).toMatch(/reauthenticateWithCredential\(user, EmailAuthProvider\.credential\(email, current\)\);\s*await updatePassword\(user, next\);/);
  });
});

describe('only the server can clear the flag', () => {
  const rules = read('firestore.rules');

  it('no client-writable field list on users/{uid} names the temporary-password fields', () => {
    const lists = rules.match(/changedKeys\(\)\.hasOnly\(\[[\s\S]*?\]\)/g) ?? [];
    expect(lists.length).toBeGreaterThan(5);
    for (const list of lists) {
      expect(list).not.toMatch(/mustChangePassword|tempPassword/);
    }
  });
});
