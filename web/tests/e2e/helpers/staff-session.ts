import { initializeApp, deleteApp } from 'firebase/app';
import { getAuth, signInWithEmailAndPassword } from 'firebase/auth';
import { getFirestore, doc, getDoc, terminate } from 'firebase/firestore';
import type { Page } from '@playwright/test';
import { CREDENTIALS } from './session';

/** Existing demo authentication for read-only authoring checks; not an auth-provider test. */
export async function openDemoAccountant(page: Page): Promise<() => Promise<void>> {
  const config = { apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY, projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
    authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN };
  const app = initializeApp(config, 'accountant-gallery-qa'); const db = getFirestore(app);
  const close = async () => { await terminate(db); await deleteApp(app); };
  try {
    const { user } = await signInWithEmailAndPassword(getAuth(app), CREDENTIALS.accountant.email, CREDENTIALS.accountant.password);
    const profile = (await getDoc(doc(db, 'users', user.uid))).data();
    if (!user.email?.startsWith('demo+') || profile?.role !== 'accountant') throw Error('Existing demo accountant required');
    await page.route('**/__qa-auth-bootstrap', route => route.fulfill({ contentType: 'text/html', body: '<!doctype html><title>QA bootstrap</title>' }));
    await page.goto('/__qa-auth-bootstrap');
    await page.evaluate(async ({ apiKey, value }) => {
      await new Promise<void>((resolve, reject) => {
        const request = indexedDB.open('firebaseLocalStorageDb', 1);
        request.onupgradeneeded = () => request.result.createObjectStore('firebaseLocalStorage', { keyPath: 'fbase_key' });
        request.onerror = () => reject(Error('Auth persistence unavailable'));
        request.onsuccess = () => {
          const database = request.result, tx = database.transaction('firebaseLocalStorage', 'readwrite');
          tx.objectStore('firebaseLocalStorage').put({ fbase_key: `firebase:authUser:${apiKey}:[DEFAULT]`, value });
          tx.oncomplete = () => { database.close(); resolve(); }; tx.onerror = () => reject(Error('Auth persistence unavailable'));
        };
      });
    }, { apiKey: config.apiKey!, value: { ...user.toJSON(), appName: '[DEFAULT]' } });
    return close;
  } catch (error) { await close(); throw error; }
}
