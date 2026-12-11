'use client';
import React from 'react';
import { auth } from '@/lib/firebaseClient';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Notice } from '@/components/Notice';

interface StaffSecondFactorPanelProps {
  /** Called once this sign-in's code is accepted (or the server says none is needed). */
  onVerified: () => void;
  onSignOut: () => void;
}

const RESEND_COOLDOWN_MS = 30_000;

async function postWithToken(path: string, body?: unknown): Promise<{ status: number; data: Record<string, unknown> }> {
  const idToken = await auth.currentUser?.getIdToken();
  const res = await fetch(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(idToken ? { Authorization: `Bearer ${idToken}` } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  return { status: res.status, data };
}

/**
 * The staff sign-in's second step (see `src/lib/staffSecondFactor.ts`): emails a six-digit code on
 * mount, then checks it. The server decides whether a code is needed at all — an account with no
 * requirement goes straight through — so this screen can never trap someone the rules would let in.
 */
export function StaffSecondFactorPanel({ onVerified, onSignOut }: StaffSecondFactorPanelProps) {
  const [sentTo, setSentTo] = React.useState<string | null>(null);
  const [code, setCode] = React.useState('');
  const [error, setError] = React.useState<string | null>(null);
  const [isSending, setIsSending] = React.useState(false);
  const [isVerifying, setIsVerifying] = React.useState(false);
  const [resendAt, setResendAt] = React.useState(0);
  const [now, setNow] = React.useState(() => Date.now());
  const [resent, setResent] = React.useState(false);

  const finish = React.useCallback(async () => {
    await auth.currentUser?.getIdToken(true);
    onVerified();
  }, [onVerified]);

  // `onVerified` is a new function on every render of the sign-in page. The first send used to
  // depend on it, so every re-render emailed another code (2026-10-01). Read it through a ref.
  const finishRef = React.useRef(finish);
  React.useEffect(() => {
    finishRef.current = finish;
  }, [finish]);

  /** `resend` only from the button; the server answers "already sent" to anything else. */
  const sendCode = React.useCallback(async (resend: boolean) => {
    setIsSending(true);
    setError(null);
    try {
      const { status, data } = await postWithToken('/api/staff-2fa/send', resend ? { resend: true } : undefined);
      if (status === 200 && (data.required === false || data.satisfied === true)) {
        await finishRef.current();
        return;
      }
      if (status === 200 && typeof data.sentTo === 'string') {
        setSentTo(data.sentTo);
        setResent(resend);
        setResendAt(Date.now() + RESEND_COOLDOWN_MS);
        return;
      }
      if (status === 429 && typeof data.retryAfterSeconds === 'number') {
        setResendAt(Date.now() + data.retryAfterSeconds * 1000);
      }
      setError(typeof data.error === 'string' ? data.error : 'The code could not be sent. Try again.');
    } catch {
      setError('The code could not be sent. Check your connection and try again.');
    } finally {
      setIsSending(false);
    }
  }, []);

  // Exactly once per screen. A refresh signs the half-finished sign-in out (useAuthSession), so
  // there is no way back to this screen that would send again by itself.
  const sentOnce = React.useRef(false);
  React.useEffect(() => {
    if (sentOnce.current) return;
    sentOnce.current = true;
    void sendCode(false);
  }, [sendCode]);

  React.useEffect(() => {
    if (resendAt <= Date.now()) return;
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [resendAt]);

  const verify = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!/^\d{6}$/.test(code)) {
      setError('Enter the 6-digit code from the email.');
      return;
    }
    setIsVerifying(true);
    setError(null);
    try {
      const { status, data } = await postWithToken('/api/staff-2fa/verify', { code });
      if (status === 200 && data.ok === true) {
        await finish();
        return;
      }
      const left = typeof data.attemptsLeft === 'number' ? ` ${data.attemptsLeft} tries left.` : '';
      setError(`${typeof data.error === 'string' ? data.error : 'That code did not work.'}${left}`);
      setCode('');
    } catch {
      setError('The code could not be checked. Check your connection and try again.');
    } finally {
      setIsVerifying(false);
    }
  };

  const secondsLeft = Math.max(0, Math.ceil((resendAt - now) / 1000));

  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">
        {sentTo
          ? `${resent ? 'We emailed a new 6-digit code' : 'We emailed a 6-digit code'} to ${sentTo}. It expires in 10 minutes. Check your spam folder if it is not in your inbox.`
          : isSending
            ? 'Sending your sign-in code...'
            : 'Staff accounts confirm each sign-in with a code sent to your email.'}
      </p>
      {error ? (
        <Notice tone="error" title="Sign-in code">
          {error}
        </Notice>
      ) : null}
      <form onSubmit={verify} className="space-y-3">
        <div className="space-y-2">
          <Label htmlFor="staffSignInCode">Sign-in code</Label>
          <Input
            id="staffSignInCode"
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={6}
            value={code}
            onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
            className="figure text-lg tracking-[0.4em]"
            aria-describedby="staffSignInCodeHelp"
          />
          <p id="staffSignInCodeHelp" className="text-xs text-muted-foreground">
            Six digits, from the email we just sent.
          </p>
        </div>
        <Button type="submit" className="w-full bg-primary hover:bg-primary/85" disabled={isVerifying || code.length !== 6}>
          {isVerifying ? 'Checking...' : 'Verify and continue'}
        </Button>
      </form>
      <button
        type="button"
        className="w-full text-sm text-muted-foreground hover:text-foreground transition-colors disabled:opacity-60"
        disabled={isSending || secondsLeft > 0}
        onClick={() => void sendCode(true)}
      >
        {isSending ? 'Sending...' : secondsLeft > 0 ? `Resend code in ${secondsLeft}s` : "Didn't get it? Resend code"}
      </button>
      <button
        type="button"
        className="w-full text-sm text-muted-foreground hover:text-foreground transition-colors"
        onClick={onSignOut}
      >
        Use a different account (sign out)
      </button>
    </div>
  );
}
