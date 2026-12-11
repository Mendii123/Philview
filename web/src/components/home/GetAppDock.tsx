'use client';

import { useEffect, useState, useSyncExternalStore } from 'react';
import { ChevronDown, ChevronUp, Smartphone } from 'lucide-react';
import { cn } from '../ui/utils';
import { ANDROID_APP_DOWNLOAD_URL, ANDROID_APP_QR_SRC } from '@/lib/appDownload';
import { readConsentState, subscribeToConsent, type ConsentState } from '@/lib/cookieConsent';

const MINIMIZED_KEY = 'philview-get-app-minimized';

/**
 * The app download, kept on screen while the homepage scrolls (Bench, 2026-09-28: "keep on screen
 * qr download and get app button ... much like a pop up"). Minimizable but never closed for good (team
 * QA 2026-10-19): minimized, it keeps a small "Get the app" button and a way back to the QR. The
 * choice is remembered in this browser only (a per-viewer convenience, plain localStorage, wrapped).
 *
 * - Desktop: the QR plus the download link. On a phone the QR is useless -- you cannot scan your
 *   own screen -- so a phone gets only the "Get the app" button.
 * - It waits for the cookie choice: the consent banner owns the bottom of the screen until then.
 * - `raised` lifts it above Philip's chat bubble, which sits bottom-right for a client or a visitor.
 */
export function GetAppDock({ raised = false, embedded = false }: { raised?: boolean; embedded?: boolean }) {
  const consent = useSyncExternalStore<ConsentState | 'pending'>(subscribeToConsent, readConsentState, () => 'pending');
  // Read once, lazily. Since Q74 the homepage IS server-rendered, and this still cannot mismatch:
  // on the server the read throws into the catch (no `window`), and the dock renders nothing while
  // `consent` is 'pending' -- which it is during hydration too (the server snapshot) -- so the
  // server HTML and the first client render are both empty whatever this reads.
  const [minimized, setMinimized] = useState(() => {
    try {
      return window.localStorage.getItem(MINIMIZED_KEY) === '1';
    } catch {
      return false;
    }
  });

  // QA sweep 2026-10-22: on a 390x844 phone the dock covered "Browse Homes & Lots". While the hero's
  // own buttons (which include "Get the Android app") are on screen, a phone does not need the dock.
  const [heroActionsVisible, setHeroActionsVisible] = useState(false);
  useEffect(() => {
    const hero = document.getElementById('hero-actions');
    if (!hero || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(([entry]) => setHeroActionsVisible(entry.isIntersecting));
    observer.observe(hero);
    return () => observer.disconnect();
  }, []);

  if (consent === 'pending' || consent === 'unset') return null;

  const setMinimizedRemembered = (next: boolean) => {
    setMinimized(next);
    try {
      window.localStorage.setItem(MINIMIZED_KEY, next ? '1' : '0');
    } catch {
      /* storage blocked: the choice lasts for this page view */
    }
  };

  return (
    <aside
      aria-label="Get the Philview Android app"
      className={cn(
        'pointer-events-auto flex shrink-0 items-center gap-3 border bg-card p-2 text-card-foreground shadow-md',
        !embedded && 'fixed right-4 z-40 sm:right-6',
        !embedded && (raised ? 'bottom-24 sm:bottom-28' : 'bottom-4 sm:bottom-6'),
        heroActionsVisible && 'max-md:hidden',
      )}
    >
      {minimized ? null : <div className="hidden md:flex items-center gap-3">
        {/* White on purpose: a QR code needs its quiet zone to scan, in either theme. */}
        <div className="shrink-0 border bg-logo-plate p-1.5">
          {/* eslint-disable-next-line @next/next/no-img-element -- committed SVG, images are unoptimized by design */}
          <img src={ANDROID_APP_QR_SRC} alt={`QR code linking to ${ANDROID_APP_DOWNLOAD_URL}`} className="h-20 w-20" />
        </div>
        <p className="max-w-[9rem] text-sm font-medium leading-snug">Scan to get the Android app</p>
      </div>}
      <a
        href={ANDROID_APP_DOWNLOAD_URL}
        target="_blank"
        rel="noreferrer noopener"
        className="inline-flex items-center gap-2 bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90"
      >
        <Smartphone className="h-4 w-4" aria-hidden="true" />
        Get the app
      </a>
      <button
        type="button"
        onClick={() => setMinimizedRemembered(!minimized)}
        aria-label={minimized ? 'Show the app download QR code' : 'Minimize the app download'}
        aria-expanded={!minimized}
        className="hidden md:inline-flex h-8 w-8 items-center justify-center text-muted-foreground hover:bg-accent hover:text-accent-foreground"
      >
        {minimized ? <ChevronUp className="h-4 w-4" aria-hidden="true" /> : <ChevronDown className="h-4 w-4" aria-hidden="true" />}
      </button>
    </aside>
  );
}
