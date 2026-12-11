import type { Firestore } from 'firebase-admin/firestore';
import { STAFF_MAIL_FORWARD_COLLECTION } from './staffMailForward';

/**
 * Server-only: where a staff account's codes and reset links go (mock defense 2026-10-21: "otp only
 * works on jgacis10000"). The personal inbox used to be kept ONLY in the `staffMailForwards` record,
 * which is written only when Cloudflare forwarding is set up successfully; when that failed (every
 * account the Director created that day), codes went to the @philview.org address and bounced.
 * So account creation also keeps the inbox here, Admin-only (no rules block, so clients are denied).
 */
export const STAFF_PERSONAL_INBOX_COLLECTION = 'staffPersonalInboxes';

export async function savePersonalInbox(db: Firestore, uid: string, email: string, now = new Date().toISOString()): Promise<void> {
  await db.collection(STAFF_PERSONAL_INBOX_COLLECTION).doc(uid).set({ email, updatedAt: now });
}

/** The forward's inbox, else the saved personal inbox, else the account email itself (older Gmail-based accounts). */
export async function staffMailRecipient(db: Firestore, uid: string, accountEmail: string): Promise<string> {
  const [forward, personal] = await Promise.all([
    db.collection(STAFF_MAIL_FORWARD_COLLECTION).doc(uid).get(),
    db.collection(STAFF_PERSONAL_INBOX_COLLECTION).doc(uid).get(),
  ]);
  const forwardTo = forward.data()?.forwardTo;
  if (typeof forwardTo === 'string' && forwardTo) return forwardTo;
  const saved = personal.data()?.email;
  if (typeof saved === 'string' && saved) return saved;
  return accountEmail;
}
