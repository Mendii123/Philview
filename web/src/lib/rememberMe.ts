/**
 * "Remember me for 7 days" on sign-in.
 *
 * **Firebase Auth has no 7-day option, and that is the whole reason this file exists.** Its
 * persistence modes are `browserLocalPersistence` (survives until explicit sign-out — effectively
 * forever) and `browserSessionPersistence` (dies with the tab). Neither matches what the checkbox
 * promises, so shipping either one alone would make the label a lie in one direction or the other.
 *
 * So: local persistence supplies the *survival*, and an expiry stamp written here supplies the
 * *limit*. `useAuthSession` checks it on every auth state change and signs the user out once it has
 * passed. **The stamp is the control, not the session** — a tampered or deleted stamp fails CLOSED
 * (treated as expired) rather than granting an unlimited session.
 *
 * This is a convenience, never a security boundary: the real controls are Firebase's own token
 * expiry and `firestore.rules`. It only decides how long a browser keeps *offering* the session.
 */

export const REMEMBER_ME_KEY = 'philview-remember-until';
export const REMEMBER_ME_DAYS = 7;

const DAY_MS = 24 * 60 * 60 * 1000;

/** Milliseconds a "remember me" session is good for. Exported so a test states the number once. */
export const REMEMBER_ME_MS = REMEMBER_ME_DAYS * DAY_MS;

/**
 * Stamps the expiry. Every read/write is wrapped, because `localStorage` throws rather than
 * returning null in a private window or with site data blocked — and a storage failure must not
 * stop someone signing in.
 */
export function setRememberExpiry(now: number = Date.now(), days: number = REMEMBER_ME_DAYS): void {
  try {
    localStorage.setItem(REMEMBER_ME_KEY, String(now + days * DAY_MS));
  } catch {
    /* storage unavailable — the session simply will not be remembered past this tab */
  }
}

/**
 * Applies the checkbox to a sign-in: local persistence plus the 7-day stamp, or session persistence
 * and no stamp. EVERY sign-in path calls this -- Google sign-in used to skip it, so the box did
 * nothing there (no 7-day limit when ticked, no end-of-tab when not). Firebase is injected so this
 * stays unit-testable under `environment: 'node'`.
 */
export async function applyRememberChoice<P>(
  remember: boolean,
  deps: { setPersistence: (persistence: P) => Promise<void>; local: P; session: P },
  now: number = Date.now(),
): Promise<void> {
  await deps.setPersistence(remember ? deps.local : deps.session);
  if (remember) setRememberExpiry(now);
  else clearRememberExpiry();
}

export function clearRememberExpiry(): void {
  try {
    localStorage.removeItem(REMEMBER_ME_KEY);
  } catch {
    /* nothing to do */
  }
}

export function readRememberExpiry(): number | null {
  try {
    const raw = localStorage.getItem(REMEMBER_ME_KEY);
    if (raw === null) return null;
    const value = Number(raw);
    return Number.isFinite(value) ? value : null;
  } catch {
    return null;
  }
}

/**
 * True when a remembered session has run out and the user should be signed out.
 *
 * **Returns `false` when no stamp exists at all.** That is deliberate: a session created *without*
 * "remember me" is not governed by this clock, and treating a missing stamp as expired would sign
 * out every ordinary sign-in the moment it was checked.
 *
 * A stamp that is unparseable, or one so far in the future it cannot be genuine, is treated as
 * EXPIRED — the conservative direction, and the one that cannot be exploited by editing the value.
 */
export function isRememberExpired(now: number = Date.now()): boolean {
  let raw: string | null;
  try {
    raw = localStorage.getItem(REMEMBER_ME_KEY);
  } catch {
    return false;
  }
  if (raw === null) return false;

  const expiry = Number(raw);
  if (!Number.isFinite(expiry)) return true;
  // Nothing legitimate can outrun the window this file grants, so a larger value was tampered with.
  if (expiry > now + REMEMBER_ME_MS) return true;
  return expiry <= now;
}
