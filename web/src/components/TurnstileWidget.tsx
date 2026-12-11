'use client';

import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';
import type { TurnstileStatus } from '@/lib/turnstileGate';
import { Button } from '@/components/ui/button';

/** Inlined at build time. Authentication is unavailable when this key is unset. */
export const TURNSTILE_SITE_KEY = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY;

const SCRIPT_URL = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
const LOAD_TIMEOUT_MS = 10_000;

type TurnstileApi = {
  render: (container: HTMLElement, options: Record<string, unknown>) => string;
  reset: (widgetId: string) => void;
  remove: (widgetId: string) => void;
};

declare global {
  interface Window {
    turnstile?: TurnstileApi;
  }
}

let scriptLoad: Promise<void> | null = null;

function loadScript(): Promise<void> {
  if (window.turnstile) return Promise.resolve();
  scriptLoad ??= new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = SCRIPT_URL;
    script.async = true;
    script.onload = () => resolve();
    script.onerror = () => {
      scriptLoad = null;
      reject(new Error('Turnstile did not load'));
    };
    document.head.appendChild(script);
  });
  return scriptLoad;
}

export type TurnstileHandle = { reset: () => void };

/** Tokens are single-use, so a form that stays open calls `reset()` after every attempt. */
export const TurnstileWidget = forwardRef<
  TurnstileHandle,
  { action: string; onToken: (token: string) => void; onStatus?: (status: TurnstileStatus) => void }
>(
  function TurnstileWidget({ action, onToken, onStatus }, ref) {
    const container = useRef<HTMLDivElement>(null);
    const widgetId = useRef<string | null>(null);
    const latestOnToken = useRef(onToken);
    const latestOnStatus = useRef(onStatus);
    const [attempt, setAttempt] = useState(0);
    const [retryNeeded, setRetryNeeded] = useState(false);
    useEffect(() => {
      latestOnToken.current = onToken;
      latestOnStatus.current = onStatus;
    }, [onToken, onStatus]);

    useImperativeHandle(ref, () => ({
      reset: () => {
        latestOnToken.current('');
        if (widgetId.current) window.turnstile?.reset(widgetId.current);
      },
    }));

    useEffect(() => {
      if (!TURNSTILE_SITE_KEY) return;
      let cancelled = false;
      // A token belongs to its action, so a new action starts over.
      latestOnToken.current('');
      latestOnStatus.current?.('loading');
      const giveUp = setTimeout(() => {
        if (cancelled) return;
        latestOnToken.current('');
        latestOnStatus.current?.('failed');
        setRetryNeeded(true);
      }, LOAD_TIMEOUT_MS);
      loadScript()
        .then(() => {
          if (cancelled || !container.current || !window.turnstile) return;
          widgetId.current = window.turnstile.render(container.current, {
            sitekey: TURNSTILE_SITE_KEY,
            action,
            callback: (token: string) => {
              if (cancelled) return;
              latestOnToken.current(token);
              latestOnStatus.current?.('ready');
              setRetryNeeded(false);
            },
            'expired-callback': () => { if (!cancelled) latestOnToken.current(''); },
            'error-callback': () => {
              if (cancelled) return;
              latestOnToken.current('');
              latestOnStatus.current?.('failed');
              setRetryNeeded(true);
            },
          });
          clearTimeout(giveUp);
          latestOnStatus.current?.('ready');
          setRetryNeeded(false);
        })
        .catch((error: unknown) => {
          console.warn('[turnstile]', error);
          clearTimeout(giveUp);
          if (!cancelled) {
            latestOnToken.current('');
            latestOnStatus.current?.('failed');
            setRetryNeeded(true);
          }
        });
      return () => {
        cancelled = true;
        clearTimeout(giveUp);
        if (widgetId.current) window.turnstile?.remove(widgetId.current);
        widgetId.current = null;
      };
    }, [action, attempt]);

    return TURNSTILE_SITE_KEY ? (
      <div className="space-y-2">
        <div ref={container} />
        {retryNeeded ? (
          <div className="space-y-2">
            <p className="text-sm text-destructive">The security check could not load. Retry to continue.</p>
            <Button type="button" variant="outline" onClick={() => {
              latestOnToken.current('');
              latestOnStatus.current?.('loading');
              setRetryNeeded(false);
              if (!window.turnstile) {
                document.querySelectorAll<HTMLScriptElement>('script').forEach(script => {
                  if (script.src === SCRIPT_URL) script.remove();
                });
                scriptLoad = null;
              }
              setAttempt(value => value + 1);
            }}>Retry security check</Button>
          </div>
        ) : null}
      </div>
    ) : null;
  },
);
