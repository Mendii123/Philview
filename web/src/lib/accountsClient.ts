'use client';

import { auth } from '@/lib/firebaseClient';

/** POST to /api/accounts as the signed-in staff member; throws the server's message on failure. */
export async function accountsRequest<T extends object>(body: Record<string, unknown>): Promise<T & { ok: true }> {
  const idToken = await auth.currentUser?.getIdToken();
  const res = await fetch('/api/accounts', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${idToken}` },
    body: JSON.stringify(body),
  });
  const data = (await res.json().catch(() => ({}))) as T & { ok?: boolean; error?: unknown };
  if (!res.ok || !data.ok) {
    throw new Error(typeof data.error === 'string' && data.error ? data.error : 'The request failed. Please try again.');
  }
  return data as T & { ok: true };
}

/**
 * Makes Firebase Auth match a record just archived or restored, so an archived account cannot sign
 * in on ANY client (the Android app never read `archived`). Never throws: the archive itself has
 * already been saved, so the caller only learns whether sign-in was blocked too.
 */
export async function syncArchivedSignIn(uid: string): Promise<boolean> {
  try {
    await accountsRequest({ action: 'sync-archived', targetUid: uid });
    return true;
  } catch (error) {
    console.warn(`Sign-in for ${uid} was not updated to match its archive status`, error);
    return false;
  }
}
