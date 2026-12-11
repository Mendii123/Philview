import { COOKIE_POLICY_VERSION } from '@/lib/legal';

/**
 * The visitor's cookie choice (web only). Pure storage logic, so it is unit-testable in the node
 * test environment. CookieConsentBanner is the only UI that writes it, and the only place that
 * starts Google Analytics (see firebaseClient.ts).
 */
export const COOKIE_CONSENT_STORAGE_KEY = 'philview-cookie-consent';
/** Dispatched by the footer's "Cookie settings" button to reopen the banner. */
export const COOKIE_SETTINGS_EVENT = 'philview:open-cookie-settings';
/** Dispatched after every write so useSyncExternalStore subscribers re-read. */
export const COOKIE_CONSENT_CHANGED_EVENT = 'philview:cookie-consent-changed';

export type ConsentChoice = 'accepted' | 'rejected';
export type ConsentState = ConsentChoice | 'unset';
export type StoredConsent = { choice: ConsentChoice; policyVersion: string; decidedAt: string };
export type ConsentStorage = Pick<Storage, 'getItem' | 'setItem'>;

// Used only when localStorage is unavailable or throws (private windows, blocked site data), so a
// choice still holds for the rest of the session instead of the banner reappearing forever.
let sessionFallback: StoredConsent | null = null;

function browserStorage(): ConsentStorage | null {
  try {
    return typeof window === 'undefined' ? null : window.localStorage;
  } catch {
    return null;
  }
}

export function parseStoredConsent(raw: string | null, currentVersion: string): StoredConsent | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<StoredConsent>;
    if (parsed.choice !== 'accepted' && parsed.choice !== 'rejected') return null;
    if (parsed.policyVersion !== currentVersion) return null;
    return {
      choice: parsed.choice,
      policyVersion: currentVersion,
      decidedAt: typeof parsed.decidedAt === 'string' ? parsed.decidedAt : '',
    };
  } catch {
    return null;
  }
}

function fallbackState(currentVersion: string): ConsentState {
  return sessionFallback && sessionFallback.policyVersion === currentVersion ? sessionFallback.choice : 'unset';
}

export function readConsentState(
  storage: ConsentStorage | null = browserStorage(),
  currentVersion: string = COOKIE_POLICY_VERSION,
): ConsentState {
  if (!storage) return fallbackState(currentVersion);
  try {
    return parseStoredConsent(storage.getItem(COOKIE_CONSENT_STORAGE_KEY), currentVersion)?.choice ?? 'unset';
  } catch {
    return fallbackState(currentVersion);
  }
}

export function writeConsent(
  choice: ConsentChoice,
  storage: ConsentStorage | null = browserStorage(),
  currentVersion: string = COOKIE_POLICY_VERSION,
  now: Date = new Date(),
): StoredConsent {
  const saved: StoredConsent = { choice, policyVersion: currentVersion, decidedAt: now.toISOString() };
  sessionFallback = saved;
  try {
    storage?.setItem(COOKIE_CONSENT_STORAGE_KEY, JSON.stringify(saved));
  } catch {
    // Blocked storage: sessionFallback above keeps the choice for this session.
  }
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(COOKIE_CONSENT_CHANGED_EVENT));
  return saved;
}

/** For useSyncExternalStore: re-read on our own writes and on writes from another tab. */
export function subscribeToConsent(onChange: () => void): () => void {
  if (typeof window === 'undefined') return () => {};
  window.addEventListener(COOKIE_CONSENT_CHANGED_EVENT, onChange);
  window.addEventListener('storage', onChange);
  return () => {
    window.removeEventListener(COOKIE_CONSENT_CHANGED_EVENT, onChange);
    window.removeEventListener('storage', onChange);
  };
}

export function openCookieSettings(): void {
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(COOKIE_SETTINGS_EVENT));
}
