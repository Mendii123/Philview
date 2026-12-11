/**
 * Who is asking (Philip Grounded Core Plan, request-flow step 1): one copy, moved out of both routes.
 *
 * `verifyIdToken` then `users/{uid}`, raced against IDENTITY_TIMEOUT_MS. The verified uid is the ONLY
 * uid any account read ever uses. `body.user` is still used by the routes, as before, for the display
 * name and role line in the prompt when there is no verified user (pinned by chat-route.test.ts), but
 * it never selects data.
 *
 * `users/{uid}` is read before any other `doc().get()` in a turn, which keeps the route tests'
 * mockResolvedValueOnce ordering valid.
 */
import { getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';
import { IDENTITY_TIMEOUT_MS } from './config';
import { raceWithTimeout } from './time';

export function getAdminApp() {
  if (getApps().length > 0) return getApps()[0]!;
  return initializeApp();
}

export interface VerifiedUser {
  uid: string;
  role: string;
  name: string;
  email: string;
  archived: boolean;
}

export type IdentityResult =
  | { status: 'none' }
  | { status: 'verified'; user: VerifiedUser }
  /** A token was sent but did not verify (expired, invalid) or users/{uid} could not be read. */
  | { status: 'failed' }
  /** A token was sent and verification did not finish in time (a cold instance fetching certs). */
  | { status: 'timeout' };

async function verify(idToken: string): Promise<VerifiedUser> {
  const app = getAdminApp();
  const decoded = await getAuth(app).verifyIdToken(idToken);
  const snap = await getFirestore(app).collection('users').doc(decoded.uid).get();
  const data = (snap.data() ?? {}) as Record<string, unknown>;
  return {
    uid: decoded.uid,
    role: typeof data.role === 'string' ? data.role : 'client',
    name: typeof data.name === 'string' ? data.name : (decoded.name ?? ''),
    email: typeof data.email === 'string' ? data.email : (decoded.email ?? ''),
    archived: data.archived === true,
  };
}

export async function resolveUserFromToken(
  idToken: string,
  timeoutMs: number = IDENTITY_TIMEOUT_MS
): Promise<IdentityResult> {
  if (!idToken) return { status: 'none' };
  const result = await raceWithTimeout(verify(idToken), timeoutMs);
  if (result.ok) return { status: 'verified', user: result.value };
  // ADC not configured locally, expired token, Firestore unreachable, or simply slow.
  return { status: result.reason === 'timeout' ? 'timeout' : 'failed' };
}
