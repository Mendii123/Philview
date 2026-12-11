import { initializeApp, getApps, getApp } from "firebase/app";
import { getAuth, GoogleAuthProvider } from "firebase/auth";
import { getFirestore } from "firebase/firestore";
import type { Analytics } from "firebase/analytics";
import type { FirebaseStorage } from "firebase/storage";

const firebaseConfig = {
  apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY,
  authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN,
  projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
  storageBucket: process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID,
  appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID,
  measurementId: process.env.NEXT_PUBLIC_FIREBASE_MEASUREMENT_ID,
};

// Avoid reinitializing in hot-reload.
const app = getApps().length ? getApp() : initializeApp(firebaseConfig);

export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();
export const db = getFirestore(app);

/**
 * Storage is resolved on first use, not at import.
 *
 * `firebase/storage` is only ever needed by the accountant's upload flow (property photos and GLB
 * models), and this module is imported by `useAuthSession`, i.e. by every page including the public
 * marketing site. Exporting an eager `getStorage(app)` put the whole Storage SDK in the first load
 * for anonymous visitors who can never upload anything. The dynamic `import()` keeps it out of that
 * chunk; the promise is memoised so repeated uploads don't re-import.
 *
 * It is a promise rather than a value, so callers `await getStorageClient()`. There is deliberately
 * no synchronous `storage` export any more -- one would have to be eager to be honest.
 */
let storagePromise: Promise<FirebaseStorage> | null = null;
export function getStorageClient(): Promise<FirebaseStorage> {
  storagePromise ??= import("firebase/storage").then((m) => m.getStorage(app));
  return storagePromise;
}

// Google Analytics sets cookies, so it starts ONLY after the visitor accepts them on the cookie
// banner (CookieConsentBanner is the sole caller of startAnalytics). It used to start here at
// import time, on every page for every visitor, while nothing in the app read it. Do not bring an
// eager start back: src/__tests__/analyticsGating.test.ts fails if you do.
let analyticsInstance: Analytics | null = null;
let analyticsStart: Promise<Analytics | null> | null = null;
let analyticsWanted = false;

export function startAnalytics(): Promise<Analytics | null> {
  analyticsWanted = true;
  if (typeof window === "undefined") return Promise.resolve(null);
  if (analyticsInstance) {
    return import("firebase/analytics").then(({ setAnalyticsCollectionEnabled }) => {
      if (analyticsInstance) setAnalyticsCollectionEnabled(analyticsInstance, true);
      return analyticsInstance;
    });
  }
  analyticsStart ??= (async () => {
    try {
      // Imported here rather than at module scope for the same reason as Storage above: this file
      // loads on every page, and a visitor who never accepts cookies must never pay for the
      // Analytics SDK. The consent gate and the bundle split are the same decision.
      const { getAnalytics, isSupported: analyticsSupported, setAnalyticsCollectionEnabled } =
        await import("firebase/analytics");
      if (!(await analyticsSupported())) return null;
      analyticsInstance = getAnalytics(app);
      // A Reject that landed while isSupported() was still resolving must still win.
      if (!analyticsWanted) setAnalyticsCollectionEnabled(analyticsInstance, false);
      return analyticsInstance;
    } catch {
      return null;
    }
  })();
  return analyticsStart;
}

/** Stops collection at once. The gtag script cannot be unloaded mid-session; it is gone on the next page load. */
export function stopAnalytics(): void {
  analyticsWanted = false;
  if (!analyticsInstance) return;
  void import("firebase/analytics").then(({ setAnalyticsCollectionEnabled }) => {
    if (analyticsInstance) setAnalyticsCollectionEnabled(analyticsInstance, false);
  });
}

export { app };
