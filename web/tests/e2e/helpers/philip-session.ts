import { initializeApp, deleteApp, type FirebaseApp } from 'firebase/app';
import { getAuth, signInWithEmailAndPassword, type User } from 'firebase/auth';
import { doc, getDoc, getFirestore, runTransaction, terminate, type Firestore } from 'firebase/firestore';
import type { Page } from '@playwright/test';
import { CREDENTIALS } from './session';

type Message = { id?: unknown; timestamp?: unknown; text?: unknown };
const messageKey = (message: Message) => JSON.stringify([message.id, message.timestamp, message.text]);
const messagesIn = (data: Record<string, unknown> | undefined): Message[] => Array.isArray(data?.messages) ? data.messages : [];

/** Genuine demo authentication for navigation tests; credentials/tokens remain in memory. */
export class PhilipDemoSession {
  private constructor(private app: FirebaseApp, private db: Firestore, private user: User, private apiKey: string) {}

  static async create(): Promise<PhilipDemoSession> {
    const config = {
      apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY,
      authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN,
      projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
    };
    if (!config.apiKey || !config.projectId) throw Error('Firebase web configuration unavailable');
    const app = initializeApp(config, 'philip-navigation-e2e');
    try {
      const { user } = await signInWithEmailAndPassword(getAuth(app), CREDENTIALS.client.email, CREDENTIALS.client.password);
      const db = getFirestore(app);
      const profile = await getDoc(doc(db, 'users', user.uid));
      if (!user.email?.startsWith('demo+') || profile.data()?.role !== 'client') throw Error('Navigation QA requires the existing demo customer');
      return new PhilipDemoSession(app, db, user, config.apiKey);
    } catch (error) {
      await deleteApp(app);
      throw error;
    }
  }

  private current() { return doc(this.db, 'users', this.user.uid, 'chat_sessions', 'current'); }

  async open(page: Page): Promise<{ original: Set<string>; started: number }> {
    const original = new Set(messagesIn((await getDoc(this.current())).data()).map(messageKey));
    const started = Date.now();
    await page.route('**/__qa-auth-bootstrap', route => route.fulfill({ contentType: 'text/html', body: '<!doctype html><title>QA session bootstrap</title>' }));
    await page.goto('/__qa-auth-bootstrap');
    await page.evaluate(async ({ apiKey, value }) => {
      await new Promise<void>((resolve, reject) => {
        const request = indexedDB.open('firebaseLocalStorageDb', 1);
        request.onupgradeneeded = () => { request.result.createObjectStore('firebaseLocalStorage', { keyPath: 'fbase_key' }); };
        request.onerror = () => reject(Error('Cannot initialize auth persistence'));
        request.onsuccess = () => {
          const database = request.result;
          const transaction = database.transaction('firebaseLocalStorage', 'readwrite');
          transaction.objectStore('firebaseLocalStorage').put({ fbase_key: `firebase:authUser:${apiKey}:[DEFAULT]`, value });
          transaction.oncomplete = () => { database.close(); resolve(); };
          transaction.onerror = () => reject(Error('Cannot initialize auth persistence'));
        };
      });
    }, { apiKey: this.apiKey, value: { ...this.user.toJSON(), appName: '[DEFAULT]' } });
    return { original, started };
  }

  async hasReply(reply: string, original: Set<string>): Promise<boolean> {
    return messagesIn((await getDoc(this.current())).data()).some(message => !original.has(messageKey(message)) && message.text === reply);
  }

  async cleanup(original: Set<string>, started: number, allowed: ReadonlySet<string>): Promise<number> {
    const ended = Date.now() + 5000;
    return runTransaction(this.db, async transaction => {
      const reference = this.current();
      const snapshot = await transaction.get(reference);
      if (!snapshot.exists()) return 0;
      const messages = messagesIn(snapshot.data());
      const owned = (message: Message) => !original.has(messageKey(message)) && typeof message.text === 'string' && allowed.has(message.text)
        && Date.parse(String(message.timestamp)) >= started && Date.parse(String(message.timestamp)) <= ended;
      const removed = messages.filter(owned).length;
      if (removed) transaction.update(reference, { messages: messages.filter(message => !owned(message)) });
      return removed;
    });
  }

  async close(): Promise<void> {
    await terminate(this.db);
    await deleteApp(this.app);
  }
}
