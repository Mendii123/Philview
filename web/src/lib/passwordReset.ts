'use client';

import { sendPasswordResetEmail } from 'firebase/auth';
import { auth } from './firebaseClient';

export class PasswordResetError extends Error {
  constructor(message: string, readonly code?: string) {
    super(message);
  }
}

/**
 * "Forgot password?" from every screen that offers it (the sign-in page, Profile, an expired
 * temporary password). Asks `/api/password-reset` for Philview's own email (to the personal inbox
 * for staff); when that route is not configured (503) it falls back to Firebase's built-in email, so
 * a reset is never impossible. Never reveals whether an account exists.
 */
export async function requestPasswordReset(email: string): Promise<void> {
  let res: Response;
  try {
    res = await fetch('/api/password-reset', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email }),
    });
  } catch {
    throw new PasswordResetError('Could not reach the server. Check your connection and try again.', 'auth/network-request-failed');
  }
  if (res.ok) return;
  if (res.status === 503) {
    await sendPasswordResetEmail(auth, email);
    return;
  }
  const data = (await res.json().catch(() => ({}))) as { error?: string };
  if (res.status === 400) throw new PasswordResetError(data.error || 'Enter a valid email address.', 'auth/invalid-email');
  throw new PasswordResetError(data.error || 'The reset email could not be sent. Try again.');
}
