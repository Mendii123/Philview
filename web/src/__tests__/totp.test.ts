import { describe, it, expect, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

vi.mock('@/lib/firebaseClient', () => ({ db: {}, auth: {} }));

import { CUSTOMER_TOTP_ENABLED, TotpCancelled, isSecondStepRequired, normaliseTotpCode, totpSetupError } from '@/lib/totp';

const source = (relativePath: string) => readFileSync(join(process.cwd(), relativePath), 'utf8');

/** Respondent feedback 2026-10-27 (Ken Ryan Calvez), item 22; Bench chose Firebase TOTP. */
describe('authenticator-app second step', () => {
  it('stays switched off until Identity Platform TOTP is on AND Android can answer the code', () => {
    // Flipping this before the APK supports TOTP locks enrolled customers out of the Android app.
    expect(CUSTOMER_TOTP_ENABLED).toBe(false);
    expect(source('src/components/ProfileSettingsPage.tsx')).toMatch(
      /CUSTOMER_TOTP_ENABLED && currentUser\.role === 'client' \? <TotpSetupCard \/> : null/,
    );
  });

  it('accepts six digits, spaces allowed, nothing else', () => {
    expect(normaliseTotpCode('123 456')).toBe('123456');
    expect(normaliseTotpCode('12345')).toBeNull();
    expect(normaliseTotpCode('12a456')).toBeNull();
  });

  it('recognises Firebase asking for the second step, and a cancel carries its own code', () => {
    expect(isSecondStepRequired({ code: 'auth/multi-factor-auth-required' })).toBe(true);
    expect(isSecondStepRequired({ code: 'auth/wrong-password' })).toBe(false);
    expect(new TotpCancelled().code).toBe('auth/totp-cancelled');
    expect(totpSetupError({ code: 'auth/unverified-email' })).toMatch(/Verify your email/);
  });

  it('every sign-in path can answer the second step (password, Google popup, Google redirect)', () => {
    const page = source('src/components/AuthPage.tsx');
    expect(page.match(/withSecondStep\(\(\) => signInWithEmailAndPassword/g)?.length).toBe(2);
    expect(page).toContain('withSecondStep(() => signInWithPopup(auth, googleProvider))');
    expect(page).toMatch(/withSecondStep\(\(\) => getRedirectResult\(auth\)/);
    expect(page).toMatch(/code === 'auth\/totp-cancelled'/);
  });
});
