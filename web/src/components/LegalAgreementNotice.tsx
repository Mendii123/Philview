/**
 * Clickwrap notice under the account-creating buttons. Shown in BOTH sign-in and sign-up modes,
 * because a first "Continue with Google" creates an account from sign-in mode too. The links open
 * in a new tab so reading the Terms does not wipe a half-filled sign-up form. No acceptance record
 * is stored — a deliberate decision (spec 2026-09-11, decision 2).
 */
export function LegalAgreementNotice() {
  return (
    <p className="text-center text-xs text-muted-foreground">
      By continuing, you agree to our{' '}
      <a href="/terms" target="_blank" rel="noopener noreferrer" className="underline hover:text-foreground">
        Terms and Conditions
      </a>{' '}
      and{' '}
      <a href="/privacy" target="_blank" rel="noopener noreferrer" className="underline hover:text-foreground">
        Privacy Policy
      </a>
      .
    </p>
  );
}
