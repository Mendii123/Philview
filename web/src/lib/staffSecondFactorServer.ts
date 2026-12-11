import { createHash, randomInt, timingSafeEqual } from "node:crypto";
import { renderEmail } from "./emailLayout";

/**
 * Server half of staff 2FA (see `staffSecondFactor.ts`): code generation, hashing and the email.
 * Only a SHA-256 of the code is stored (in `staffSecondFactor/{uid}`, Admin-only — the collection has
 * no rules block, so the deny-all catch-all covers it), salted with the uid so the same six digits
 * hash differently per account.
 */

/** Sends from a verified philview.org address; Resend refuses an unverified domain. */
export const SECOND_FACTOR_FROM = "Philview <security@philview.org>";

export function newSecondFactorCode(): string {
  return String(randomInt(0, 1_000_000)).padStart(6, "0");
}

export function hashSecondFactorCode(uid: string, code: string): string {
  return createHash("sha256").update(`philview-2fa:${uid}:${code}`).digest("hex");
}

export function hashesMatch(a: string, b: string): boolean {
  const left = Buffer.from(a, "hex");
  const right = Buffer.from(b, "hex");
  return left.length > 0 && left.length === right.length && timingSafeEqual(left, right);
}

/**
 * The sign-in code email. The code is deliberately NOT in the subject: subjects show on lock
 * screens and in notification previews.
 */
export function secondFactorEmail(code: string, name?: string): { subject: string; text: string; html: string } {
  const { html, text } = renderEmail({
    preheader: 'Use this code to finish signing in to Philview. It expires in 10 minutes.',
    heading: 'Your sign-in code',
    greeting: name ? `Hi ${name},` : 'Hi,',
    paragraphs: ['Enter this code on the Philview sign-in page to finish signing in.'],
    highlight: { label: 'Sign-in code', value: code },
    notes: [
      'The code expires in 10 minutes and works only for the sign-in that requested it.',
      'Never share this code. Philview staff will never ask you for it.',
      'If you did not just try to sign in, someone may know your password. Change it under Profile, and tell your director.',
    ],
  });
  return { subject: 'Your Philview sign-in code', text, html };
}

/** The password reset email (`/api/password-reset`). `link` is Firebase's own one-time reset link. */
export function passwordResetEmail(link: string, name?: string, account?: string): { subject: string; text: string; html: string } {
  const { html, text } = renderEmail({
    preheader: 'Use the link inside to choose a new Philview password. It expires in 1 hour.',
    heading: 'Reset your password',
    greeting: name ? `Hi ${name},` : 'Hi,',
    paragraphs: [
      'We received a request to reset the password for your Philview account. Choose a new one with the button below.',
      // Several staff accounts can forward to one personal inbox (QA 2026-10-19): name the account.
      ...(account ? [`This link is for your ${account}.`] : []),
    ],
    button: { label: 'Choose a new password', href: link },
    notes: [
      'The link expires in 1 hour and can be used once.',
      'If you did not ask for this, you can ignore this email. Your password stays the same.',
    ],
  });
  return { subject: 'Reset your Philview password', text, html };
}

/** A new customer's "verify your email" (/api/verify-email, team QA 2026-10-25). */
export function verificationEmail(link: string, name?: string): { subject: string; text: string; html: string } {
  const { html, text } = renderEmail({
    preheader: 'Confirm your email address to finish creating your Philview account.',
    heading: 'Verify your email address',
    greeting: name ? `Hi ${name},` : 'Hi,',
    paragraphs: [
      'Thank you for creating a Philview account. Confirm that this email address is yours with the button below.',
      "Then go back to Philview, on the website or the Android app, and select \"I've verified my email\".",
    ],
    button: { label: 'Verify my email', href: link },
    notes: [
      'The link can be used once.',
      'If you did not create a Philview account, you can ignore this email.',
    ],
  });
  return { subject: 'Verify your Philview email address', text, html };
}

/** A customer account an accountant created (/api/accounts "create-customer"): choose a password. */
export function customerWelcomeEmail(link: string, name?: string): { subject: string; text: string; html: string } {
  const { html, text } = renderEmail({
    preheader: 'Philstar created your Philview account. Choose a password to sign in.',
    heading: 'Your Philview account is ready',
    greeting: name ? `Hi ${name},` : 'Hi,',
    paragraphs: [
      'Philstar Marketing & Development created a Philview account for you, where you can see your balance, appointments and property records on the website and the Android app.',
      'Choose your password with the button below, then sign in with this email address.',
    ],
    button: { label: 'Choose a password', href: link },
    notes: [
      'The link expires in 1 hour and can be used once. After that, use "Forgot password?" on the sign-in page.',
      'If you were not expecting this, you can ignore this email.',
    ],
  });
  return { subject: 'Your Philview account is ready', text, html };
}
