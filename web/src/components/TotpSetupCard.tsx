'use client';

import React, { useState } from 'react';
import qrcode from 'qrcode-generator';
import { ShieldCheck } from 'lucide-react';
import type { TotpSecret } from 'firebase/auth';
import { auth } from '@/lib/firebaseClient';
import { Card, CardContent, CardHeader, CardTitle } from './ui/card';
import { Button } from './ui/button';
import { Input } from './ui/input';
import { Label } from './ui/label';
import { ReauthDialog } from './ReauthDialog';
import {
  beginTotpEnrollment,
  finishTotpEnrollment,
  hasTotp,
  normaliseTotpCode,
  removeTotp,
  totpSetupError,
} from '@/lib/totp';

/** The otpauth:// link as a QR image. The data: URL is allowed by the CSP's img-src. */
function qrDataUrl(text: string): string {
  const qr = qrcode(0, 'M');
  qr.addData(text);
  qr.make();
  return qr.createDataURL(6, 2);
}

/**
 * "Authenticator app" on the customer's Profile page (respondent feedback 2026-10-27, item 22).
 * Rendered only while `CUSTOMER_TOTP_ENABLED` is on (see `totp.ts` for why it starts off).
 */
export function TotpSetupCard() {
  const user = auth.currentUser;
  const [enabled, setEnabled] = useState(() => (user ? hasTotp(user) : false));
  const [pending, setPending] = useState<{ secret: TotpSecret; uri: string; key: string } | null>(null);
  const [code, setCode] = useState('');
  const [message, setMessage] = useState<{ tone: 'error' | 'success'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [reauthFor, setReauthFor] = useState<'start' | 'remove' | null>(null);

  if (!user) return null;

  const run = async (step: 'start' | 'remove') => {
    setBusy(true);
    setMessage(null);
    try {
      if (step === 'start') {
        setPending(await beginTotpEnrollment(user));
      } else {
        await removeTotp(user);
        setEnabled(false);
        setMessage({ tone: 'success', text: 'Authenticator app turned off.' });
      }
    } catch (err) {
      if ((err as { code?: string }).code === 'auth/requires-recent-login') setReauthFor(step);
      else setMessage({ tone: 'error', text: totpSetupError(err) });
    } finally {
      setBusy(false);
    }
  };

  const finish = async () => {
    const typed = normaliseTotpCode(code);
    if (!pending || !typed) {
      setMessage({ tone: 'error', text: 'Enter the 6-digit code your app shows.' });
      return;
    }
    setBusy(true);
    try {
      await finishTotpEnrollment(user, pending.secret, typed);
      setEnabled(true);
      setPending(null);
      setCode('');
      setMessage({ tone: 'success', text: 'Authenticator app turned on. Sign-ins will now ask for its code.' });
    } catch (err) {
      setMessage({ tone: 'error', text: totpSetupError(err) });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card data-testid="totp-setup">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <ShieldCheck className="h-5 w-5" aria-hidden="true" />
          Authenticator app
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <p className="text-sm text-muted-foreground">
          {enabled
            ? 'On. Every sign-in asks for the 6-digit code from your authenticator app.'
            : 'Add a second step to sign-in: a 6-digit code from Google Authenticator or a similar app on your phone.'}
        </p>
        {pending ? (
          <div className="space-y-3">
            <p className="text-sm">1. Scan this code with your authenticator app, or type the key below.</p>
            {/* eslint-disable-next-line @next/next/no-img-element -- a generated data: QR code */}
            <img src={qrDataUrl(pending.uri)} alt="QR code for your authenticator app" className="h-44 w-44 border border-border" />
            <p className="figure break-all text-sm">{pending.key}</p>
            <div>
              <Label htmlFor="totp-enroll-code">2. Enter the code the app shows</Label>
              <Input
                id="totp-enroll-code"
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={7}
                value={code}
                onChange={(e) => setCode(e.target.value)}
                className="figure mt-1 max-w-40 tracking-[0.3em]"
              />
            </div>
            <div className="flex gap-2">
              <Button onClick={() => void finish()} disabled={busy}>Turn on</Button>
              <Button variant="outline" onClick={() => setPending(null)} disabled={busy}>Cancel</Button>
            </div>
          </div>
        ) : enabled ? (
          <Button variant="outline" onClick={() => void run('remove')} disabled={busy}>Turn off</Button>
        ) : (
          <Button onClick={() => void run('start')} disabled={busy}>Set up authenticator app</Button>
        )}
        {message ? (
          <p className={`text-sm ${message.tone === 'error' ? 'text-destructive' : 'text-muted-foreground'}`} role="status">
            {message.text}
          </p>
        ) : null}
      </CardContent>
      <ReauthDialog
        open={reauthFor !== null}
        onOpenChange={(open) => (open ? undefined : setReauthFor(null))}
        description="Changing how you sign in needs a fresh confirmation."
        onConfirmed={() => {
          const step = reauthFor;
          setReauthFor(null);
          if (step) void run(step);
        }}
      />
    </Card>
  );
}
