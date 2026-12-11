/**
 * Telling a sign-in that is happening NOW apart from a session the page restored on load
 * (Bench, 2026-10-01). It matters for staff 2FA: a fresh sign-in goes on to the code screen, but a
 * REFRESH of the code screen must not -- it signs that half-finished sign-in out and returns to the
 * login page, instead of landing on the code screen again and emailing another code.
 *
 * A sign-in counts as fresh when this tab started it (`markFreshSignIn`, called on every sign-in
 * path before the credential lands; a reload clears module state), or when the token was issued in
 * the last FRESH_SIGN_IN_WINDOW_MS -- which covers Google's redirect sign-in, whose credential lands
 * on a brand-new page load. A refresh inside that window keeps the code screen, and the server
 * answers "already sent" instead of emailing again.
 */

export const FRESH_SIGN_IN_WINDOW_MS = 2 * 60 * 1000;

let startedHere = false;

export function markFreshSignIn(): void {
  startedHere = true;
}

export function clearFreshSignIn(): void {
  startedHere = false;
}

/** `authTimeSeconds` is the ID token's `auth_time` claim. */
export function isFreshSignIn(authTimeSeconds: unknown, now: number = Date.now()): boolean {
  if (startedHere) return true;
  return typeof authTimeSeconds === 'number' && now - authTimeSeconds * 1000 < FRESH_SIGN_IN_WINDOW_MS;
}
