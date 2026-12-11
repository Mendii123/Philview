import {
  getMultiFactorResolver,
  multiFactor,
  TotpMultiFactorGenerator,
  type Auth,
  type MultiFactorError,
  type TotpSecret,
  type User,
  type UserCredential,
} from 'firebase/auth';

/**
 * Authenticator-app codes (TOTP) for customers (respondent feedback 2026-10-27, item 22, Ken Ryan
 * Calvez; Bench chose Firebase's built-in TOTP). Optional: a customer turns it on in Profile, and
 * from then on every sign-in asks for the 6-digit code from Google Authenticator or a similar app.
 *
 * **SWITCHED OFF until two things are true**, and the switch only hides the Turn on button:
 *  1. Identity Platform is enabled for the project with TOTP turned on (Firebase console, Bench);
 *  2. the Android app can answer the code at sign-in. An APK that cannot would lock an enrolled
 *     customer out of the app (Firebase refuses the sign-in until the second step is answered).
 * The sign-in half below ships live regardless: it only acts when Firebase asks for a second step,
 * which never happens while nobody is enrolled.
 *
 * Staff keep their emailed code (`staffSecondFactor.ts`); this is for customer accounts only.
 */
export const CUSTOMER_TOTP_ENABLED = false;

export const TOTP_ISSUER = 'PHILVIEW';

export function isSecondStepRequired(error: unknown): error is MultiFactorError {
  return (error as { code?: string } | null)?.code === 'auth/multi-factor-auth-required';
}

/** The code typed is 6 digits (spaces allowed); anything else is refused before Firebase is asked. */
export function normaliseTotpCode(raw: string): string | null {
  const digits = raw.replace(/\s+/g, '');
  return /^\d{6}$/.test(digits) ? digits : null;
}

/** The person closed the code prompt: nothing is signed in. Carries an `auth/`-style code for the feedback banner. */
export class TotpCancelled extends Error {
  readonly code = 'auth/totp-cancelled';
  constructor() {
    super('TOTP_CANCELLED');
  }
}

/**
 * Finishes a sign-in Firebase answered with "second step required": asks for the code (up to three
 * tries) and returns the signed-in credential. `askCode(message?)` resolves to the typed code, or to
 * null when the person cancels (then `TotpCancelled` is thrown and nothing is signed in).
 */
export async function completeTotpSignIn(
  auth: Auth,
  error: MultiFactorError,
  askCode: (message?: string) => Promise<string | null>,
): Promise<UserCredential> {
  const resolver = getMultiFactorResolver(auth, error);
  const hint = resolver.hints.find((h) => h.factorId === TotpMultiFactorGenerator.FACTOR_ID);
  if (!hint) throw error;
  let message: string | undefined;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const raw = await askCode(message);
    if (raw === null) throw new TotpCancelled();
    const code = normaliseTotpCode(raw);
    if (!code) {
      message = 'Enter the 6-digit code from your authenticator app.';
      continue;
    }
    try {
      return await resolver.resolveSignIn(TotpMultiFactorGenerator.assertionForSignIn(hint.uid, code));
    } catch (err) {
      const code_ = (err as { code?: string }).code;
      if (code_ !== 'auth/invalid-verification-code') throw err;
      message = 'That code did not match. Check the time on your phone and try the newest code.';
    }
  }
  throw Object.assign(new Error('Too many wrong codes.'), { code: 'auth/too-many-requests' });
}

export function hasTotp(user: User): boolean {
  return multiFactor(user).enrolledFactors.some((f) => f.factorId === TotpMultiFactorGenerator.FACTOR_ID);
}

/** Step 1 of turning it on: a secret, as an otpauth:// link (for the QR code) and as a key to type. */
export async function beginTotpEnrollment(user: User): Promise<{ secret: TotpSecret; uri: string; key: string }> {
  const session = await multiFactor(user).getSession();
  const secret = await TotpMultiFactorGenerator.generateSecret(session);
  return { secret, uri: secret.generateQrCodeUrl(user.email ?? 'account', TOTP_ISSUER), key: secret.secretKey };
}

/** Step 2: the first code from the app proves it was set up; Firebase then requires it at sign-in. */
export async function finishTotpEnrollment(user: User, secret: TotpSecret, code: string): Promise<void> {
  await multiFactor(user).enroll(TotpMultiFactorGenerator.assertionForEnrollment(secret, code), 'Authenticator app');
}

export async function removeTotp(user: User): Promise<void> {
  const factor = multiFactor(user).enrolledFactors.find((f) => f.factorId === TotpMultiFactorGenerator.FACTOR_ID);
  if (factor) await multiFactor(user).unenroll(factor);
}

/** A message for the errors enrollment actually raises. */
export function totpSetupError(error: unknown): string {
  const code = (error as { code?: string } | null)?.code ?? '';
  if (code === 'auth/requires-recent-login') return 'For your security, confirm it is you first, then try again.';
  if (code === 'auth/unverified-email') return 'Verify your email address first (use the link we emailed you), then try again.';
  if (code === 'auth/invalid-verification-code') return 'That code did not match. Check the time on your phone and try the newest code.';
  if (code === 'auth/operation-not-allowed') return 'Authenticator-app codes are not turned on for PHILVIEW yet.';
  return 'Could not complete the setup. Please try again.';
}
