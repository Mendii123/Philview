'use client';

import React, { useState } from 'react';
import {
  EmailAuthProvider,
  GoogleAuthProvider,
  reauthenticateWithCredential,
  reauthenticateWithPopup,
} from 'firebase/auth';
import { Eye, EyeOff } from 'lucide-react';
import { auth } from '@/lib/firebaseClient';
import { isCurrentPassword } from '@/lib/passwordReuse';
import { Button } from './ui/button';
import { Input } from './ui/input';
import { Label } from './ui/label';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from './ui/dialog';

/**
 * "Confirm it's you" before a sensitive action (respondent feedback 2026-10-27, item 19: export only
 * after re-authentication). A password account re-enters its password; a Google account confirms in
 * Google's own popup. Firebase checks it server-side (`reauthenticateWith…`), so an unattended,
 * already-signed-in browser cannot export by clicking alone.
 */
export function ReauthDialog({
  open,
  onOpenChange,
  title = "Confirm it's you",
  description,
  onConfirmed,
  keepSession = false,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title?: string;
  description: string;
  onConfirmed: (password: string) => void;
  /**
   * Checks the password without re-authenticating. Staff need this: a re-authentication mints a new
   * `auth_time`, which voids the sign-in code (`secondFactorSatisfied()`) for the rest of the session.
   */
  keepSession?: boolean;
}) {
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const user = auth.currentUser;
  const usesPassword = !!user?.providerData.some((p) => p.providerId === 'password');

  const close = (next: boolean) => {
    if (!next) {
      setPassword('');
      setShowPassword(false);
      setError('');
    }
    onOpenChange(next);
  };

  const confirm = async () => {
    if (!user) {
      setError('Your session has ended. Please sign in again.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      if (usesPassword && keepSession) {
        if (!(await isCurrentPassword(user.email ?? '', password))) throw { code: 'auth/wrong-password' };
      } else if (usesPassword) {
        await reauthenticateWithCredential(user, EmailAuthProvider.credential(user.email ?? '', password));
      } else {
        await reauthenticateWithPopup(user, new GoogleAuthProvider());
      }
      close(false);
      onConfirmed(password);
    } catch (err) {
      const code = (err as { code?: string }).code ?? '';
      setError(
        code === 'auth/wrong-password' || code === 'auth/invalid-credential' || code === 'auth/invalid-login-credentials'
          ? 'That password is not right.'
          : code === 'auth/too-many-requests'
            ? 'Too many tries. Wait a few minutes and try again.'
            : code === 'auth/popup-closed-by-user'
              ? 'The Google window was closed before you confirmed.'
              : 'Could not confirm it is you. Please try again.',
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={close}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void confirm();
          }}
          className="space-y-3"
        >
          {usesPassword ? (
            <div>
              <Label htmlFor="reauth-password">Password</Label>
              <div className="relative mt-1">
                <Input
                  id="reauth-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="pr-12"
                  autoFocus
                />
                <button
                  type="button"
                  className="absolute inset-y-0 right-0 flex w-11 items-center justify-center text-muted-foreground"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  aria-pressed={showPassword}
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">You signed in with Google, so Google will ask you to confirm.</p>
          )}
          {error ? <p className="text-sm text-destructive" role="alert">{error}</p> : null}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => close(false)} disabled={busy}>Cancel</Button>
            <Button type="submit" disabled={busy || (usesPassword && password.length === 0)}>
              {busy ? 'Checking...' : 'Confirm'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
