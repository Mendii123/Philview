'use client';

import React, { useEffect, useState, useSyncExternalStore } from 'react';
import { Button } from './ui/button';
import {
  COOKIE_SETTINGS_EVENT,
  readConsentState,
  subscribeToConsent,
  writeConsent,
  type ConsentChoice,
  type ConsentState,
} from '@/lib/cookieConsent';
import { startAnalytics, stopAnalytics } from '@/lib/firebaseClient';

interface CookieConsentBannerProps {
  onNavigate: (page: string) => void;
}

// The server cannot see localStorage. 'pending' keeps the banner hidden through SSR and hydration,
// so a visitor who already chose never sees it flash; first-time visitors see it right after.
const getServerSnapshot = (): ConsentState | 'pending' => 'pending';
const getSnapshot = (): ConsentState | 'pending' => readConsentState();

/**
 * Cookie consent (web). Google Analytics is the only optional tracker, and this is the only place
 * that starts it (src/__tests__/analyticsGating.test.ts pins that). Accept and Reject are equal
 * buttons on purpose — a Reject hidden behind "More options" would make the choice fake.
 */
export function CookieConsentBanner({ onNavigate }: CookieConsentBannerProps) {
  const consent = useSyncExternalStore(subscribeToConsent, getSnapshot, getServerSnapshot);
  const [settingsOpen, setSettingsOpen] = useState(false);

  useEffect(() => {
    if (consent === 'accepted') void startAnalytics();
  }, [consent]);

  useEffect(() => {
    const reopen = () => setSettingsOpen(true);
    window.addEventListener(COOKIE_SETTINGS_EVENT, reopen);
    return () => window.removeEventListener(COOKIE_SETTINGS_EVENT, reopen);
  }, []);

  const decide = (choice: ConsentChoice) => {
    writeConsent(choice);
    if (choice === 'accepted') void startAnalytics();
    else stopAnalytics();
    setSettingsOpen(false);
  };

  if (consent !== 'unset' && !settingsOpen) return null;

  return (
    <div
      role="dialog"
      aria-modal="false"
      aria-label="Cookie consent"
      className="fixed inset-x-4 bottom-4 z-40 sm:right-auto sm:max-w-md"
    >
      <div className="rounded-surface border border-border bg-card p-5 text-card-foreground shadow-xl">
        <p className="text-sm font-semibold text-foreground">Cookies on Philview</p>
        <p className="mt-2 text-sm text-muted-foreground">
          We use essential storage to keep you signed in and to protect the site. With your permission,
          we&apos;d also like to use Google Analytics to understand how Philview is used.{' '}
          <button
            type="button"
            className="underline hover:text-foreground"
            onClick={() => onNavigate('cookies')}
          >
            Read the Cookie Policy
          </button>
        </p>
        {/* Q87 N10: reopened from "Cookie settings", say what was chosen before asking again. */}
        {consent === 'accepted' || consent === 'rejected' ? (
          <p className="mt-2 text-sm text-foreground" role="status">
            Your current choice: analytics {consent === 'accepted' ? 'allowed' : 'not allowed'}.
          </p>
        ) : null}
        <div className="mt-4 flex gap-3">
          {/* Team QA 2026-11-01 (QG-4): only the choice that would change something. */}
          {consent !== 'accepted' ? (
            <Button type="button" className="flex-1" onClick={() => decide('accepted')}>
              Accept
            </Button>
          ) : null}
          {consent !== 'rejected' ? (
            <Button type="button" className="flex-1" onClick={() => decide('rejected')}>
              Reject
            </Button>
          ) : null}
        </div>
      </div>
    </div>
  );
}
