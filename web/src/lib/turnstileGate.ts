export type TurnstileStatus = 'loading' | 'ready' | 'failed';

/**
 * What stops a sign-in before Turnstile has passed, or null. Mirrored by Android's `turnstileBlock()`
 * in `util/CaptchaCheck.kt`. A failed or timed-out widget requires a retry.
 */
export function turnstileBlock(status: TurnstileStatus, token: string): string | null {
  if (status === 'ready' && token.trim()) return null;
  if (status === 'failed') return 'The security check could not load. Retry the security check to continue.';
  return status === 'ready'
    ? 'Please complete the security check.'
    : 'The security check is still loading. Please try again in a moment.';
}
