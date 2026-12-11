import { describe, it, expect } from 'vitest';
import { renderEmail, EMAIL_COMPANY } from '@/lib/emailLayout';
import { passwordResetEmail, secondFactorEmail } from '@/lib/staffSecondFactorServer';
import { buildStaffWelcomeEmail } from '@/lib/staffWelcomeEmail';

/**
 * Philview's own emails (2026-10-01, Bench: "add some professionalism to the email of code and new
 * password link"): one branded layout, the same words in the HTML and the plain-text part.
 */
describe('the shared layout', () => {
  const mail = renderEmail({
    preheader: 'Preview line',
    heading: 'A heading',
    greeting: 'Hi Ana,',
    paragraphs: ['First paragraph.'],
    highlight: { label: 'Sign-in code', value: '123456' },
    details: [{ label: 'Work email', value: 'ana@philview.org' }],
    button: { label: 'Open', href: 'https://philview.org/login' },
    notes: ['A note.'],
  });

  it('says the same things in HTML and plain text', () => {
    for (const piece of ['A heading', 'Hi Ana,', 'First paragraph.', '123456', 'ana@philview.org', 'https://philview.org/login', 'A note.', EMAIL_COMPANY]) {
      expect(mail.html, piece).toContain(piece.replace('&', '&amp;'));
      expect(mail.text, piece).toContain(piece);
    }
  });

  it('is a complete document: a hidden preview line, the wordmark, a do-not-reply footer', () => {
    expect(mail.html).toMatch(/^<!doctype html>/);
    expect(mail.html).toContain('Preview line');
    expect(mail.html).toContain('PhilView');
    expect(mail.html).toContain('Please do not reply to this email.');
  });

  it('uses no images and no stylesheets: email clients block them', () => {
    expect(mail.html).not.toMatch(/<img|<link|<style|var\(--/);
  });

  it('escapes everything it is given', () => {
    const hostile = renderEmail({ preheader: '<b>', heading: '<script>x</script>', paragraphs: ['a & b'], button: { label: 'Go', href: 'https://x.test/?a=1&b="2"' } });
    expect(hostile.html).not.toContain('<script>');
    expect(hostile.html).toContain('&lt;script&gt;');
    expect(hostile.html).toContain('a &amp; b');
    expect(hostile.html).toContain('href="https://x.test/?a=1&amp;b=&quot;2&quot;"');
  });
});

describe('the three emails', () => {
  it('sign-in code: the code in the body, never the subject; expiry and do-not-share', () => {
    const mail = secondFactorEmail('482913', 'Ana');
    expect(mail.subject).toBe('Your Philview sign-in code');
    expect(mail.subject).not.toMatch(/\d{6}/);
    expect(mail.html).toContain('482913');
    expect(mail.text).toContain('Sign-in code: 482913');
    expect(mail.text).toMatch(/expires in 10 minutes/);
    expect(mail.text).toMatch(/Never share this code/);
  });

  it('password reset: a button to the link, its expiry, and what to do if you did not ask', () => {
    const link = 'https://philview-f38b8.firebaseapp.com/__/auth/action?mode=resetPassword&oobCode=abc';
    const mail = passwordResetEmail(link, 'Ana');
    expect(mail.subject).toBe('Reset your Philview password');
    expect(mail.html).toContain(link.replace(/&/g, '&amp;'));
    expect(mail.text).toContain(`Choose a new password: ${link}`);
    expect(mail.text).toMatch(/expires in 1 hour/);
    expect(mail.text).toMatch(/did not ask for this/);
  });

  it('new account: role in words, the details, and a sign-in button', () => {
    const mail = buildStaffWelcomeEmail({ name: 'Ana', role: 'marketing', email: 'ana@philview.org', temporaryPassword: 'PhilviewTemp1!', forwarded: true });
    expect(mail.text).toContain('Marketing Coordinator account');
    expect(mail.text).toContain('Temporary password: PhilviewTemp1!');
    expect(mail.text).toContain('Sign in to Philview: https://philview.org/login');
  });
});
