'use client';
import React from 'react';
import { confirmPasswordReset, verifyPasswordResetCode } from 'firebase/auth';
import { Eye, EyeOff } from 'lucide-react';
import { auth } from '@/lib/firebaseClient';
import { validatePasswordStrength } from '@/lib/passwordPolicy';
import { PASSWORD_REUSE_MESSAGE, isCurrentPassword } from '@/lib/passwordReuse';
import { Button } from './ui/button';
import { Card, CardContent } from './ui/card';
import { Input } from './ui/input';
import { Label } from './ui/label';
import { Notice } from './Notice';
import { PasswordRequirements } from './PasswordRequirements';
import { TitleBlock } from './TitleBlock';

type LinkState = { kind: 'checking' } | { kind: 'ready'; email: string } | { kind: 'invalid' } | { kind: 'done'; email: string };

/**
 * Philview's own "choose a new password" page (team QA 2026-10-19). The reset email links here with
 * Firebase's one-time `oobCode` instead of to Firebase's plain page, which accepted any 6-character
 * password and did not say which Philview account it was for. Same rules as everywhere else
 * (`passwordPolicy`), shown as a live checklist, and the current password is refused.
 */
export function ResetPasswordPage({ onNavigate }: { onNavigate: (page: string) => void }) {
  const [code, setCode] = React.useState('');
  const [link, setLink] = React.useState<LinkState>({ kind: 'checking' });
  const [password, setPassword] = React.useState('');
  const [confirm, setConfirm] = React.useState('');
  const [show, setShow] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [isSaving, setIsSaving] = React.useState(false);
  const [accountLabel, setAccountLabel] = React.useState('');

  React.useEffect(() => {
    // The code arrives in the fragment (never sent to a server); read it, then drop it from the
    // address bar so it is not in history, a shared screenshot of the URL, or a later page view.
    const params = new URLSearchParams(window.location.hash.replace(/^#/, ''));
    const oobCode = params.get('oobCode') ?? '';
    if (window.location.hash) window.history.replaceState(null, '', window.location.pathname);
    setAccountLabel((params.get('account') ?? '').slice(0, 40));
    setCode(oobCode);
    if (!oobCode) {
      setLink({ kind: 'invalid' });
      return;
    }
    verifyPasswordResetCode(auth, oobCode)
      .then((email) => setLink({ kind: 'ready', email }))
      .catch(() => setLink({ kind: 'invalid' }));
  }, []);

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    if (link.kind !== 'ready') return;
    const strength = validatePasswordStrength(password);
    if (strength) return setError(strength);
    if (password !== confirm) return setError('The new passwords do not match.');
    setIsSaving(true);
    setError(null);
    try {
      if (await isCurrentPassword(link.email, password)) {
        setError(PASSWORD_REUSE_MESSAGE);
        return;
      }
      await confirmPasswordReset(auth, code, password);
      setLink({ kind: 'done', email: link.email });
    } catch (err) {
      const errorCode = (err as { code?: string }).code;
      setError(
        errorCode === 'auth/expired-action-code' || errorCode === 'auth/invalid-action-code'
          ? 'This link has expired or was already used. Ask for a new one from "Forgot password?".'
          : errorCode === 'auth/weak-password'
            ? 'That password is too weak. Follow every rule in the list.'
            : 'The password could not be saved. Try again.'
      );
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="flex-1 bg-surface-marketing">
      <section className="container mx-auto max-w-xl px-4 py-16">
        <TitleBlock eyebrow="Philview account" heading="Reset your password" />
        <Card className="mt-6">
          <CardContent className="space-y-4 p-6">
            {link.kind === 'checking' ? <p className="text-sm text-muted-foreground">Checking your link...</p> : null}
            {link.kind === 'invalid' ? (
              <>
                <Notice tone="error" title="This link cannot be used">
                  It has expired, was already used, or is incomplete. Ask for a new one from &quot;Forgot password?&quot; on the sign-in page.
                </Notice>
                <Button onClick={() => onNavigate('login')}>Go to sign in</Button>
              </>
            ) : null}
            {link.kind === 'done' ? (
              <>
                <Notice tone="success" title="Password saved">
                  Sign in to {link.email} with your new password.
                </Notice>
                <Button onClick={() => onNavigate('login')}>Go to sign in</Button>
              </>
            ) : null}
            {link.kind === 'ready' ? (
              <form onSubmit={save} className="space-y-4">
                <p className="text-sm text-muted-foreground">
                  For the {accountLabel ? `${accountLabel} ` : ''}account <span className="font-medium text-foreground break-all">{link.email}</span>
                </p>
                {error ? <Notice tone="error" title="Password not saved">{error}</Notice> : null}
                <div className="space-y-2">
                  <Label htmlFor="resetNewPassword">New password</Label>
                  <div className="relative">
                    <Input
                      id="resetNewPassword"
                      type={show ? 'text' : 'password'}
                      autoComplete="new-password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      className="pr-10"
                    />
                    <button
                      type="button"
                      onClick={() => setShow((v) => !v)}
                      className="absolute inset-y-0 right-0 flex w-10 items-center justify-center text-muted-foreground"
                      aria-label={show ? 'Hide password' : 'Show password'}
                    >
                      {show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                  <PasswordRequirements password={password} />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="resetConfirmPassword">Confirm new password</Label>
                  <Input
                    id="resetConfirmPassword"
                    type={show ? 'text' : 'password'}
                    autoComplete="new-password"
                    value={confirm}
                    onChange={(e) => setConfirm(e.target.value)}
                  />
                </div>
                <Button type="submit" className="w-full" disabled={isSaving}>
                  {isSaving ? 'Saving...' : 'Save new password'}
                </Button>
              </form>
            ) : null}
          </CardContent>
        </Card>
      </section>
    </div>
  );
}
