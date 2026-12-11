import { describe, it, expect } from 'vitest';
import { accountLabelForRole, philviewResetLink } from '@/lib/passwordResetLink';

describe('philviewResetLink', () => {
  it("moves Firebase's one-time code onto Philview's own page, with the account label", () => {
    const firebase = 'https://philview-f38b8.firebaseapp.com/__/auth/action?mode=resetPassword&oobCode=ABC123&apiKey=k&lang=en';
    expect(philviewResetLink(firebase, 'Owner')).toBe('https://philview.org/reset-password#oobCode=ABC123&account=Owner');
    expect(philviewResetLink(firebase)).toBe('https://philview.org/reset-password#oobCode=ABC123');
  });

  it("keeps Firebase's link when it carries no code or is not a URL", () => {
    expect(philviewResetLink('https://example.com/x')).toBe('https://example.com/x');
    expect(philviewResetLink('not a url')).toBe('not a url');
  });

  it('labels each role and nothing else', () => {
    expect(accountLabelForRole('marketing')).toBe('Marketing Coordinator');
    expect(accountLabelForRole('client')).toBe('Customer');
    expect(accountLabelForRole('admin')).toBe('');
  });
});
