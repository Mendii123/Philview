'use client';

import { auth } from '@/lib/firebaseClient';

export const PASSWORD_REUSE_MESSAGE = 'Choose a password you are not already using. Your new password must be different from your current one.';

/**
 * Whether `password` is this account's CURRENT password (team QA 2026-10-19: "previous password
 * cannot be reused"). Asked of Firebase Auth's REST sign-in, which answers without touching this
 * page's signed-in session, so nothing about any password is stored by Philview. Any failure --
 * a wrong password, a network error, too many tries -- answers false: the check never blocks a
 * legitimate change, it only refuses keeping the same password.
 */
export async function isCurrentPassword(email: string, password: string): Promise<boolean> {
  const apiKey = auth.app.options.apiKey;
  if (!apiKey || !email || !password) return false;
  try {
    const res = await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=${encodeURIComponent(apiKey)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password, returnSecureToken: false }),
    });
    return res.ok;
  } catch {
    return false;
  }
}
