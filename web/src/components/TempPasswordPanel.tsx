'use client';
import React from 'react';
import { EmailAuthProvider, reauthenticateWithCredential, updatePassword } from 'firebase/auth';
import { requestPasswordReset } from '@/lib/passwordReset';
import { auth } from '@/lib/firebaseClient';
import { checkChosenPassword, describePasswordChangeError } from '@/lib/tempPassword';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Notice } from '@/components/Notice';
import { PasswordRequirements } from '@/components/PasswordRequirements';
import { Eye, EyeOff } from 'lucide-react';

interface TempPasswordPanelProps {
  /** The account's sign-in email, for re-authentication and the reset link. */
  email: string;
  /** Called once the server confirms this account no longer has a temporary password. */
  onDone: () => void;
  onSignOut: () => void;
}

type Status = { required: boolean; expired?: boolean; expiresAt?: string; secondFactorCarried?: boolean };

/** `codeIdToken`: this session's token from before the password change, so the server can carry the completed sign-in code over. */
async function checkStatus(codeIdToken?: string): Promise<Status> {
  const idToken = await auth.currentUser?.getIdToken();
  const res = await fetch('/api/temp-password', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(idToken ? { Authorization: `Bearer ${idToken}` } : {}) },
    body: JSON.stringify({ action: 'status', ...(codeIdToken ? { codeIdToken } : {}) }),
  });
  if (!res.ok) throw new Error(`status ${res.status}`);
  const status = (await res.json()) as Status;
  // The new claim is only in a refreshed token.
  if (status.secondFactorCarried) await auth.currentUser?.getIdToken(true);
  return status;
}

/**
 * A new staff account's first sign-in (see `src/lib/tempPassword.ts`): the temporary password the
 * Owner saw and the email carried must be replaced before any dashboard opens. The server decides
 * whether that is still owed, so this screen can never trap someone who owes nothing.
 */
export function TempPasswordPanel({ email, onDone, onSignOut }: TempPasswordPanelProps) {
  const [status, setStatus] = React.useState<Status | null>(null);
  const [current, setCurrent] = React.useState('');
  const [next, setNext] = React.useState('');
  const [confirm, setConfirm] = React.useState('');
  const [error, setError] = React.useState<string | null>(null);
  const [isSaving, setIsSaving] = React.useState(false);
  const [resetSent, setResetSent] = React.useState(false);
  // Mock defense 2026-10-21 (M16): show/hide on the new-password step, like the reset page.
  const [show, setShow] = React.useState(false);
  const revealButton = (
    <button
      type="button"
      onClick={() => setShow((v) => !v)}
      className="absolute inset-y-0 right-0 flex w-10 items-center justify-center text-muted-foreground"
      aria-label={show ? 'Hide passwords' : 'Show passwords'}
    >
      {show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
    </button>
  );
  // Kept for "Check again" too: the token the session had before the password change re-authenticated it.
  const codeIdTokenRef = React.useRef<string | undefined>(undefined);

  const refresh = React.useCallback(async () => {
    setError(null);
    try {
      const result = await checkStatus(codeIdTokenRef.current);
      if (!result.required) {
        onDone();
        return;
      }
      setStatus(result);
    } catch {
      setError('Could not check your account. Check your connection and try again.');
    }
  }, [onDone]);

  React.useEffect(() => {
    void refresh();
  }, [refresh]);

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    const problem = checkChosenPassword({ current, next, confirm });
    if (problem) {
      setError(problem);
      return;
    }
    const user = auth.currentUser;
    if (!user) {
      setError(describePasswordChangeError('auth/user-token-expired'));
      return;
    }
    setIsSaving(true);
    setError(null);
    try {
      codeIdTokenRef.current ??= await user.getIdToken();
      await reauthenticateWithCredential(user, EmailAuthProvider.credential(email, current));
      await updatePassword(user, next);
    } catch (changeError) {
      setError(describePasswordChangeError((changeError as { code?: unknown })?.code));
      setIsSaving(false);
      return;
    }
    // The server reads Auth's own record, so this clears the flag only if the change really landed.
    try {
      const result = await checkStatus(codeIdTokenRef.current);
      if (!result.required) {
        onDone();
        return;
      }
      setError('Your new password was saved, but the check did not see it yet. Select "Check again".');
      setStatus(result);
    } catch {
      setError('Your new password was saved. Select "Check again" to continue.');
    } finally {
      setIsSaving(false);
    }
  };

  const sendReset = async () => {
    setError(null);
    try {
      await requestPasswordReset(email);
      setResetSent(true);
    } catch {
      setError('The reset email could not be sent. Try again, or ask your director.');
    }
  };

  if (status?.expired) {
    return (
      <div className="space-y-4">
        <Notice tone="warning" title="Your temporary password has expired">
          It was not changed within 7 days, so it no longer works. Send yourself a reset link to choose a new password.
        </Notice>
        {resetSent ? (
          <p className="text-sm text-muted-foreground">
            We emailed a reset link to your personal inbox. Set a new password there, then sign in with it.
          </p>
        ) : null}
        {error ? <Notice tone="error" title="Reset link">{error}</Notice> : null}
        <Button type="button" className="w-full bg-primary hover:bg-primary/85" onClick={() => void sendReset()} disabled={resetSent}>
          {resetSent ? 'Reset link sent' : 'Email me a reset link'}
        </Button>
        <button
          type="button"
          className="w-full text-sm text-muted-foreground hover:text-foreground transition-colors"
          onClick={onSignOut}
        >
          Back to sign in (sign out)
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">
        {status
          ? `You signed in with a temporary password. Choose your own to continue${
              status.expiresAt ? ` (the temporary one stops working on ${new Date(status.expiresAt).toLocaleDateString('en-PH', { dateStyle: 'medium' })})` : ''
            }.`
          : 'Checking your account...'}
      </p>
      {error ? (
        <Notice tone="error" title="New password">
          {error}
        </Notice>
      ) : null}
      <form onSubmit={save} className="space-y-3">
        <div className="space-y-2">
          <Label htmlFor="tempPasswordCurrent">Temporary password</Label>
          <div className="relative">
            <Input
              id="tempPasswordCurrent"
              type={show ? 'text' : 'password'}
              autoComplete="current-password"
              value={current}
              onChange={(e) => setCurrent(e.target.value)}
              className="pr-10"
            />
            {revealButton}
          </div>
        </div>
        <div className="space-y-2">
          <Label htmlFor="tempPasswordNew">New password</Label>
          <div className="relative">
            <Input
              id="tempPasswordNew"
              type={show ? 'text' : 'password'}
              autoComplete="new-password"
              value={next}
              onChange={(e) => setNext(e.target.value)}
              className="pr-10"
            />
            {revealButton}
          </div>
          <PasswordRequirements password={next} />
        </div>
        <div className="space-y-2">
          <Label htmlFor="tempPasswordConfirm">Confirm new password</Label>
          <Input
            id="tempPasswordConfirm"
            type={show ? 'text' : 'password'}
            autoComplete="new-password"
            value={confirm}
            onChange={(e) => setConfirm(e.target.value)}
          />
        </div>
        <Button type="submit" className="w-full bg-primary hover:bg-primary/85" disabled={isSaving || !status}>
          {isSaving ? 'Saving...' : 'Save password and continue'}
        </Button>
      </form>
      {error ? (
        <button
          type="button"
          className="w-full text-sm text-muted-foreground hover:text-foreground transition-colors"
          onClick={() => void refresh()}
        >
          Check again
        </button>
      ) : null}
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
