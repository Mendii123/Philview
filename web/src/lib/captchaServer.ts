import { verifyRecaptchaToken, type RecaptchaVerification } from './recaptchaServer';

const SITEVERIFY = 'https://challenges.cloudflare.com/turnstile/v0/siteverify';

type TurnstileResult = { success?: boolean; action?: string; hostname?: string; 'error-codes'?: string[] };

/**
 * Cloudflare Turnstile takes over from reCAPTCHA the moment TURNSTILE_SECRET exists (team QA
 * 2026-11-01), so the code can ship before the secret does. Tokens are single-use. Anything that is
 * not a clean pass from Cloudflare fails closed.
 */
export async function verifyCaptchaToken(token: string | undefined, action: string, remoteIp?: string): Promise<RecaptchaVerification> {
  if (!process.env.TURNSTILE_SECRET) return verifyRecaptchaToken(token, action);
  return verifyTurnstileToken(token, action, remoteIp);
}

/** Authentication requires Turnstile even if its server configuration is unavailable. */
export async function verifyTurnstileToken(token: string | undefined, action: string, remoteIp?: string): Promise<RecaptchaVerification> {
  const secret = process.env.TURNSTILE_SECRET;
  if (!secret) return { success: false, error: ['captcha-not-configured'] };

  const hostnames = new Set((process.env.TURNSTILE_HOSTNAMES ?? '').split(',').map((h) => h.trim()).filter(Boolean));
  if (typeof token !== 'string' || token.length === 0 || token.length > 2048 || hostnames.size === 0) {
    return { success: false, error: ['missing-token'] };
  }
  try {
    const res = await fetch(SITEVERIFY, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      signal: AbortSignal.timeout(10_000),
      body: new URLSearchParams({ secret, response: token, ...(remoteIp ? { remoteip: remoteIp } : {}) }),
    });
    if (!res.ok) return { success: false, error: [`siteverify-${res.status}`] };
    const result = (await res.json()) as TurnstileResult;
    if (result.success !== true) return { success: false, error: result['error-codes'] ?? ['unknown'] };
    if (result.action !== action) return { success: false, error: ['action-mismatch'] };
    if (!result.hostname || !hostnames.has(result.hostname)) return { success: false, error: ['hostname-mismatch'] };
    return { success: true };
  } catch {
    return { success: false, error: ['siteverify-failed'] };
  }
}
