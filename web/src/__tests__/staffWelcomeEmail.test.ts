import { describe, it, expect } from 'vitest';
import {
  buildStaffWelcomeEmail,
  credentialsMailResult,
  describeCredentialsDelivery,
  readCredentialsMail,
  staffWelcomeRecipient,
} from '@/lib/staffWelcomeEmail';

/**
 * An approved staff account's sign-in details are emailed to the person's OWN inbox (Bench,
 * 2026-10-01): their new @philview.org address cannot receive anything until they confirm its
 * forwarding, so mail sent there at approval time is lost.
 */
describe('who the sign-in details are emailed to', () => {
  it('is the personal inbox when the request names one', () => {
    expect(staffWelcomeRecipient('ana.cruz@philview.org', 'ana@gmail.com')).toBe('ana@gmail.com');
  });

  it('falls back to the account address for a request from before forwarding existed', () => {
    expect(staffWelcomeRecipient('old.staff@gmail.com', null)).toBe('old.staff@gmail.com');
  });
});

describe('the email itself', () => {
  const mail = buildStaffWelcomeEmail({
    name: 'Ana Cruz',
    role: 'accountant',
    email: 'ana.cruz@philview.org',
    temporaryPassword: 'PhilviewAbC123xyz!',
    forwarded: true,
  });

  it('carries the work email, the password and where to sign in, in both bodies', () => {
    for (const body of [mail.text, mail.html]) {
      expect(body).toContain('ana.cruz@philview.org');
      expect(body).toContain('PhilviewAbC123xyz!');
      expect(body).toContain('https://philview.org/login');
    }
    expect(mail.subject).toBe('Your Philview account is ready');
  });

  it('tells them they choose their own password at first sign-in, and when the temporary one stops working', () => {
    expect(mail.text).toMatch(/choose your own password the first time you sign in/);
    expect(mail.text).toMatch(/stops working after 7 days/);
    expect(mail.text).toMatch(/Forgot password\?/);
  });

  it('tells them to confirm the forwarding link', () => {
    expect(mail.text).toMatch(/confirmation link/i);
  });

  it('does not mention forwarding for an account that has none', () => {
    const plain = buildStaffWelcomeEmail({ name: 'Old Staff', role: 'broker', email: 'old.staff@gmail.com', temporaryPassword: 'x', forwarded: false });
    expect(plain.text).not.toMatch(/confirmation link|forward/i);
    expect(plain.html).not.toMatch(/confirmation link|forward/i);
  });

  it('escapes a name that carries markup', () => {
    const hostile = buildStaffWelcomeEmail({ name: '<img src=x onerror=alert(1)>', role: 'broker', email: 'a@philview.org', temporaryPassword: 'p&<w>', forwarded: false });
    expect(hostile.html).not.toContain('<img');
    expect(hostile.html).toContain('&lt;img');
    expect(hostile.html).toContain('p&amp;&lt;w&gt;');
  });
});

describe('what the approving Owner is told', () => {
  it('masks the inbox in the result', () => {
    expect(credentialsMailResult('ana@gmail.com', false)).toEqual({ state: 'sent', to: 'a*a@gmail.com' });
    expect(credentialsMailResult('ana@gmail.com', true)).toEqual({ state: 'failed', to: 'a*a@gmail.com' });
  });

  it('reads only a well-formed result out of a response', () => {
    expect(readCredentialsMail({ state: 'sent', to: 'a*a@gmail.com' })).toEqual({ state: 'sent', to: 'a*a@gmail.com' });
    expect(readCredentialsMail({ state: 'delivered', to: 'a*a@gmail.com' })).toBeNull();
    expect(readCredentialsMail({ state: 'sent' })).toBeNull();
    expect(readCredentialsMail(undefined)).toBeNull();
  });

  it('says it was emailed, that it failed, or that nothing was sent -- never the wrong one', () => {
    const sent = describeCredentialsDelivery({ state: 'sent', to: 'a*a@gmail.com' });
    expect(sent).toContain('emailed to a*a@gmail.com');
    expect(sent).toContain('cannot be shown again');

    const failed = describeCredentialsDelivery({ state: 'failed', to: 'a*a@gmail.com' });
    expect(failed).toContain('could not be sent');
    expect(failed).toContain('yourself');

    const none = describeCredentialsDelivery(null);
    expect(none).toContain('not emailed');
    expect(none).toContain('yourself');
  });
});
