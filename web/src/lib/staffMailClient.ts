'use client';

import { useCallback, useEffect, useState } from 'react';
import { auth } from './firebaseClient';
import type { MailForwardState } from './staffMailForward';

/** Client half of `/api/staff-mail` (see src/lib/staffMailForward.ts). */

export interface StaffMailStatus {
  state: MailForwardState;
  forwardTo: string | null;
}

export class StaffMailRequestError extends Error {}

export async function staffMailRequest<T>(body: Record<string, unknown>): Promise<T> {
  const idToken = await auth.currentUser?.getIdToken();
  if (!idToken) throw new StaffMailRequestError('Sign in again to manage mail forwarding.');
  const res = await fetch('/api/staff-mail', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${idToken}` },
    body: JSON.stringify(body),
  });
  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) throw new StaffMailRequestError(data.error || 'Could not update mail forwarding. Please try again.');
  return data;
}

export function provisionStaffMail(uid: string, forwardTo: string) {
  return staffMailRequest<{ ok: true; status: StaffMailStatus }>({ action: 'provision', uid, forwardTo });
}

export function resendStaffMailConfirmation(uid: string) {
  return staffMailRequest<{ ok: true; result: 'sent' | 'already-confirmed' | 'not-set-up' }>({ action: 'resend', uid });
}

/**
 * Archive pauses a staff address's forwarding and restore resumes it. Fire-and-forget for the
 * caller's control flow, like the notification helpers: the archive write has already succeeded and
 * must not be rolled back because Cloudflare was unreachable. Failures are logged.
 */
export function setStaffMailEnabled(uid: string, enabled: boolean): void {
  void staffMailRequest({ action: 'setEnabled', uid, enabled }).catch((error: unknown) => {
    console.warn(`Mail forwarding for ${uid} was not ${enabled ? 'resumed' : 'paused'}`, error);
  });
}

/**
 * Forwarding states for the rows of one account list, in one request. Rows that are not on
 * @philview.org (older gmail-based accounts) are simply absent from the result.
 */
export function useStaffMailStatuses(uids: string[]) {
  const key = [...uids].sort().join(',');
  const [statuses, setStatuses] = useState<Record<string, StaffMailStatus>>({});
  const [version, setVersion] = useState(0);

  useEffect(() => {
    if (!key) return;
    let cancelled = false;
    staffMailRequest<{ statuses: Record<string, StaffMailStatus> }>({ action: 'status', uids: key.split(',') })
      .then((data) => {
        if (!cancelled) setStatuses(data.statuses ?? {});
      })
      .catch((error: unknown) => {
        // A status read is decoration on the list; the list itself must keep working.
        console.warn('Could not read mail forwarding status', error);
      });
    return () => {
      cancelled = true;
    };
  }, [key, version]);

  const refresh = useCallback(() => setVersion((v) => v + 1), []);
  // An empty list (another page of the dashboard) shows nothing, whatever an earlier page fetched.
  return { statuses: key ? statuses : {}, refresh };
}
