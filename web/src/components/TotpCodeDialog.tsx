'use client';

import React, { useState } from 'react';
import { Button } from './ui/button';
import { Input } from './ui/input';
import { Label } from './ui/label';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from './ui/dialog';

/**
 * The sign-in's second step for an account with an authenticator app turned on (`totp.ts`). It only
 * collects the code; `completeTotpSignIn` checks it with Firebase and asks again on a wrong one.
 */
export function TotpCodeDialog({
  message,
  onSubmit,
  onCancel,
}: {
  /** Shown after a wrong or malformed code. */
  message?: string;
  onSubmit: (code: string) => void;
  onCancel: () => void;
}) {
  const [code, setCode] = useState('');
  return (
    <Dialog open onOpenChange={(open) => (open ? undefined : onCancel())}>
      <DialogContent className="max-w-sm">
        <DialogHeader>
          <DialogTitle>Enter your authenticator code</DialogTitle>
          <DialogDescription>Open your authenticator app and enter the 6-digit code shown for PHILVIEW.</DialogDescription>
        </DialogHeader>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            onSubmit(code);
            setCode('');
          }}
          className="space-y-3"
        >
          <div>
            <Label htmlFor="totp-code">Code</Label>
            <Input
              id="totp-code"
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={7}
              value={code}
              onChange={(e) => setCode(e.target.value)}
              className="figure mt-1 tracking-[0.3em]"
              autoFocus
            />
          </div>
          {message ? <p className="text-sm text-destructive" role="alert">{message}</p> : null}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onCancel}>Cancel</Button>
            <Button type="submit" disabled={code.replace(/\s+/g, '').length < 6}>Verify</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
