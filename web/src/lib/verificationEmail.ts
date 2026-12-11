import { sendEmailVerification } from 'firebase/auth';
import { auth } from '@/lib/firebaseClient';

/**
 * Send the signed-in user's "verify your email" (team QA 2026-10-25): Philview's own email and page
 * through `/api/verify-email`; Firebase's plain `sendEmailVerification` when the route is not
 * configured (503) or cannot be reached, so verification is never impossible. Throws on a real
 * refusal (429 and the like) with the server's message.
 */
export async function requestVerificationEmail(): Promise<void> {
  const user = auth.currentUser;
  if (!user) throw new Error('No authenticated user');
  let res: Response | null = null;
  try {
    res = await fetch('/api/verify-email', { method: 'POST', headers: { Authorization: `Bearer ${await user.getIdToken()}` } });
  } catch {
    res = null;
  }
  if (res?.ok) return;
  if (!res || res.status === 503 || res.status >= 500) {
    await sendEmailVerification(user);
    return;
  }
  const body = (await res.json().catch(() => ({}))) as { error?: string };
  throw new Error(body.error ?? 'The email could not be sent.');
}
