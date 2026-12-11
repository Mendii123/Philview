import { afterEach, describe, it, expect, vi } from 'vitest';

const recaptcha = vi.hoisted(() => vi.fn().mockResolvedValue({ success: true }));
vi.mock('@/lib/recaptchaServer', () => ({ verifyRecaptchaToken: recaptcha }));

import { verifyCaptchaToken, verifyTurnstileToken } from '@/lib/captchaServer';

const cloudflare = (body: unknown, ok = true) =>
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok, status: ok ? 200 : 500, json: async () => body }));

describe('verifyCaptchaToken', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    recaptcha.mockClear();
  });

  const turnstileOn = () => {
    vi.stubEnv('TURNSTILE_SECRET', 'secret');
    vi.stubEnv('TURNSTILE_HOSTNAMES', 'philview.org');
  };

  it('stays on reCAPTCHA until the secret exists', async () => {
    vi.stubEnv('TURNSTILE_SECRET', '');
    await verifyCaptchaToken('t', 'login');
    expect(recaptcha).toHaveBeenCalledWith('t', 'login');
  });

  it('authentication never falls back when Turnstile is unconfigured', async () => {
    vi.stubEnv('TURNSTILE_SECRET', '');
    expect((await verifyTurnstileToken('token', 'signin')).success).toBe(false);
    expect(recaptcha).not.toHaveBeenCalled();
  });

  it('passes only a clean answer for this action and this site', async () => {
    turnstileOn();
    cloudflare({ success: true, action: 'login', hostname: 'philview.org' });
    expect((await verifyCaptchaToken('t', 'login')).success).toBe(true);
  });

  it('refuses another action, another site, a failure, and a missing token', async () => {
    turnstileOn();
    cloudflare({ success: true, action: 'signup', hostname: 'philview.org' });
    expect((await verifyCaptchaToken('t', 'login')).error).toEqual(['action-mismatch']);
    cloudflare({ success: true, action: 'login', hostname: 'evil.example' });
    expect((await verifyCaptchaToken('t', 'login')).error).toEqual(['hostname-mismatch']);
    cloudflare({ success: false, 'error-codes': ['timeout-or-duplicate'] });
    expect((await verifyCaptchaToken('t', 'login')).error).toEqual(['timeout-or-duplicate']);
    expect((await verifyCaptchaToken(undefined, 'login')).success).toBe(false);
  });

  it('fails closed when Cloudflare cannot be reached or no site is configured', async () => {
    turnstileOn();
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('down')));
    expect((await verifyCaptchaToken('t', 'login')).success).toBe(false);
    vi.stubEnv('TURNSTILE_HOSTNAMES', '');
    expect((await verifyCaptchaToken('t', 'login')).success).toBe(false);
  });
});
