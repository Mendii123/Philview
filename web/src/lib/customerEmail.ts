import type { Firestore } from 'firebase-admin/firestore';
import { Resend } from 'resend';
import { COMPANY_EMAIL } from './companyInfo';
import { renderEmail } from './emailLayout';
import { SECOND_FACTOR_FROM } from './staffSecondFactorServer';

/**
 * Server-only: the email twin of a customer's notice (team QA 2026-11-01, QG-9). A staff response to
 * a balance, inquiry, appointment, document or interior request reaches the customer's inbox as well
 * as the bell, and so do the appointment and payment reminders. Best-effort like the push: the record
 * is already saved, so a failed email is logged and never fails the caller.
 *
 * Replies go to the company inbox (Bench, 2026-11-01). Nothing reads replies back into Philview.
 */
export const EMAILED_NOTICE_TYPES = new Set([
  'inquiry',
  'appointment',
  'document_request',
  'interior_request',
  'financial',
  'payment_reminder',
]);

const SIGN_IN_URL = 'https://philview.org/login';

/** `.local` is the demo accounts': one bounce makes Resend suppress an address for good. */
export const canReceiveEmail = (email: unknown): email is string =>
  typeof email === 'string' && email.includes('@') && !email.toLowerCase().endsWith('.local');

export async function sendCustomerEmail(
  to: string,
  mail: { subject: string; paragraphs: string[]; button?: { label: string; href: string }; notes?: string[] },
): Promise<boolean> {
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey || !canReceiveEmail(to)) return false;
  try {
    const { html, text } = renderEmail({
      preheader: mail.subject,
      heading: mail.subject,
      paragraphs: mail.paragraphs,
      button: mail.button,
      notes: mail.notes,
    });
    const { error } = await new Resend(apiKey).emails.send({
      from: SECOND_FACTOR_FROM,
      to,
      replyTo: COMPANY_EMAIL,
      subject: mail.subject,
      html,
      text,
    });
    if (error) console.error('[customer-email] not sent', error);
    return !error;
  } catch (err) {
    console.error('[customer-email] not sent', err);
    return false;
  }
}

/** Customers only, and never an archived account. `detail` is the staff member's own words. */
export async function emailCustomerNotice(
  db: Firestore,
  uid: string,
  notice: { title: string; message: string },
  detail?: string,
): Promise<void> {
  try {
    const profile = (await db.collection('users').doc(uid).get()).data();
    if (profile?.role !== 'client' || profile.archived === true || !canReceiveEmail(profile.email)) return;
    await sendCustomerEmail(profile.email, {
      subject: notice.title,
      paragraphs: [notice.message, ...(detail?.trim() ? [detail.trim().slice(0, 2000)] : [])],
      button: { label: 'Open Philview', href: SIGN_IN_URL },
    });
  } catch (err) {
    console.error('[customer-email] lookup failed', err);
  }
}
