'use client';
import React from 'react';
import { applyActionCode } from 'firebase/auth';
import { auth } from '@/lib/firebaseClient';
import { Button } from './ui/button';
import { Card, CardContent } from './ui/card';
import { Notice } from './Notice';
import { TitleBlock } from './TitleBlock';

type VerifyState = 'checking' | 'done' | 'invalid';

/**
 * Philview's own "verify your email" page (team QA 2026-10-25), replacing Firebase's bare handler on
 * philview-f38b8.firebaseapp.com. The one-time `oobCode` arrives in the URL fragment (never sent to a
 * server) and is dropped from the address bar before it is used.
 */
export function VerifyEmailPage({ onNavigate }: { onNavigate: (page: string) => void }) {
  const [state, setState] = React.useState<VerifyState>('checking');

  React.useEffect(() => {
    const params = new URLSearchParams(window.location.hash.replace(/^#/, ''));
    const oobCode = params.get('oobCode') ?? '';
    if (window.location.hash) window.history.replaceState(null, '', window.location.pathname);
    if (!oobCode) {
      setState('invalid');
      return;
    }
    applyActionCode(auth, oobCode)
      .then(async () => {
        // The same browser may hold the signed-in session that is waiting on this.
        await auth.currentUser?.reload().catch(() => undefined);
        setState('done');
      })
      .catch(() => setState('invalid'));
  }, []);

  return (
    <div className="flex-1 bg-surface-marketing">
      <section className="container mx-auto max-w-xl px-4 py-16">
        <TitleBlock eyebrow="Philview account" heading="Verify your email" />
        <Card className="mt-6">
          <CardContent className="space-y-4 p-6">
            {state === 'checking' ? <p className="text-sm text-muted-foreground">Verifying your email...</p> : null}
            {state === 'done' ? (
              <>
                <Notice tone="success" title="Your email is verified">
                  Go back to Philview, on the website or the Android app, and select &quot;I&apos;ve verified my email&quot;.
                  You can also sign in now.
                </Notice>
                <Button onClick={() => onNavigate('login')}>Go to sign in</Button>
              </>
            ) : null}
            {state === 'invalid' ? (
              <>
                <Notice tone="error" title="This link cannot be used">
                  It has expired, was already used, or is incomplete. Sign in and select &quot;Didn&apos;t get the email?
                  Resend&quot; for a new one. If you already verified, just sign in.
                </Notice>
                <Button onClick={() => onNavigate('login')}>Go to sign in</Button>
              </>
            ) : null}
          </CardContent>
        </Card>
      </section>
    </div>
  );
}
