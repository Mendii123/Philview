'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Pause, Play, Smartphone } from 'lucide-react';
import { ShowcaseVideo } from './ShowcaseVideo';
import { ANDROID_APP_DOWNLOAD_URL, ANDROID_APP_QR_SRC, ANDROID_APP_DOWNLOAD_IS_PRIVATE } from '@/lib/appDownload';
import { slideOffset, swipeStep, wrapIndex } from '@/lib/carousel';
import { cn } from '../ui/utils';
import { SHOWCASE_MEDIA } from './showcaseMedia';

/**
 * The homepage's pedestal: augmented reality and the Unity furniture editor, shown with footage
 * captured from the real Android app (2026-09-26 overhaul, spec §8 -- Bench: "put the AR more in the
 * pedestal").
 *
 * **Every claim here is scoped to thesis §14**: AR is Android-only (it needs the phone camera), and
 * it is interior/furniture only -- the house's structure and exterior are shown, never edited. The
 * scope line under the steps says so in plain words; it is part of the section, not a footnote.
 */
const STEPS = [
  {
    key: 'place',
    title: 'Place the house in your space',
    body: 'Point your phone at the floor. See the house as a model or at life size.',
  },
  {
    key: 'furnish',
    title: 'Step inside and furnish it',
    body: 'Open a floor and arrange real furniture models. Your layout saves.',
  },
  {
    key: 'review',
    title: 'Send it to PMDI for review',
    body: 'A PMDI Director reviews your exact layout in 3D.',
  },
] as const;

/** How long each step stays on screen before the next slides in from the right. */
const ROTATE_MS = 6000;

/**
 * The steps as a cover-flow carousel that loops right to left on its own (Bench, 2026-09-28:
 * "constantly rotating between those features", then a sketch: the active card large in the
 * middle, its neighbours smaller on either side, arrows outside, bars below). Previous/next
 * buttons, a swipe, a click on a neighbour and the bars all move it; the offsets are pure and
 * tested in `lib/carousel.ts`. With three steps every card is always on stage, so the one wrapping
 * from the far left to the far right slides BEHIND the centre card rather than vanishing.
 *
 * Rotation stops while the pointer is over it or focus is inside it, while the tab is hidden, when
 * the visitor presses Pause (WCAG 2.2.2: moving content lasting over 5 s needs a way to stop it),
 * and never starts under `prefers-reduced-motion`, where cards also change without sliding.
 */
function StepCarousel() {
  const count = STEPS.length;
  const [active, setActive] = useState(0);
  const [userPaused, setUserPaused] = useState(false);
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const [pageHidden, setPageHidden] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(false);
  const dragStart = useRef<{ x: number; y: number } | null>(null);

  const goTo = useCallback((next: number) => setActive(wrapIndex(next, count)), [count]);

  useEffect(() => {
    const media = window.matchMedia?.('(prefers-reduced-motion: reduce)');
    if (!media) return;
    const sync = () => setReducedMotion(media.matches);
    sync();
    media.addEventListener('change', sync);
    return () => media.removeEventListener('change', sync);
  }, []);

  useEffect(() => {
    const sync = () => setPageHidden(document.visibilityState === 'hidden');
    sync();
    document.addEventListener('visibilitychange', sync);
    return () => document.removeEventListener('visibilitychange', sync);
  }, []);

  const rotating = !userPaused && !hovered && !focused && !pageHidden && !reducedMotion;

  // Keyed on `active`, so any manual move also restarts the countdown for the new step.
  useEffect(() => {
    if (!rotating) return;
    const id = window.setTimeout(() => goTo(active + 1), ROTATE_MS);
    return () => window.clearTimeout(id);
  }, [rotating, active, goTo]);

  return (
    <div
      // Keep card/arrow ordering local so these layers cannot cover the floating app dock or Philip.
      className="isolate mt-14"
      aria-roledescription="carousel"
      aria-label="How the Android app works"
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      onFocus={() => setFocused(true)}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setFocused(false);
      }}
    >
      <div className="relative mx-auto max-w-3xl">
        {/* The stage: every card sits in the same grid cell and is moved by its offset from the
            active one -- centre full size, neighbours smaller and dimmed on either side, peeking. */}
        <div
          className="grid touch-pan-y select-none justify-items-center overflow-hidden py-2"
          // Announce slide changes only once rotation has stopped -- a live region that talks every
          // six seconds on its own is noise.
          aria-live={rotating ? 'off' : 'polite'}
          onPointerDown={(e) => {
            dragStart.current = { x: e.clientX, y: e.clientY };
          }}
          onPointerUp={(e) => {
            const start = dragStart.current;
            dragStart.current = null;
            if (!start) return;
            const step = swipeStep(e.clientX - start.x, e.clientY - start.y);
            if (step !== 0) goTo(active + step);
          }}
          onPointerCancel={() => {
            dragStart.current = null;
          }}
        >
          {STEPS.map((step, index) => {
            const media = SHOWCASE_MEDIA[step.key];
            const offset = slideOffset(index, active, count);
            const current = offset === 0;
            const far = Math.abs(offset) > 1;
            return (
              <div
                key={step.key}
                role="group"
                aria-roledescription="slide"
                aria-label={`${index + 1} of ${count}: ${step.title}`}
                aria-hidden={!current}
                // A neighbour is a shortcut to itself. It holds no focusable control, so hiding it
                // from assistive tech costs nothing; the buttons below reach every step.
                onClick={current ? undefined : () => goTo(index)}
                className={cn(
                  'flex w-[min(20rem,64vw)] flex-col border bg-card [grid-area:1/1]',
                  current ? 'shadow-lg' : 'cursor-pointer',
                  reducedMotion ? 'transition-none' : 'transition-[transform,opacity] duration-700 ease-out',
                )}
                style={{
                  transform: `translateX(${offset * 70}%) scale(${current ? 1 : 0.8})`,
                  opacity: far ? 0 : 1,
                  zIndex: current ? 30 : far ? 0 : 20,
                }}
              >
                {/* Mounted once and only ever moved, so a playing recording keeps playing as it slides. */}
                <ShowcaseVideo
                  mp4={media.mp4}
                  webm={media.webm}
                  poster={media.poster}
                  alt={media.alt}
                  className={cn(
                    'aspect-[3/4] border-0 border-b transition-opacity duration-700',
                    current ? 'opacity-100' : 'opacity-50',
                  )}
                />
                {/* A neighbour's caption is hidden, not dimmed: half-opacity text fails contrast
                    (axe, ui-audit.spec.ts), and the sketch shows the side cards as bare frames. */}
                <div className={cn('p-5 transition-opacity duration-700', current ? 'opacity-100' : 'opacity-0')}>
                  <span className="figure text-sm text-annotation-ink">{String(index + 1).padStart(2, '0')}</span>
                  <h3 className="mt-1 font-display text-xl font-semibold text-foreground">{step.title}</h3>
                  <p className="mt-2 text-sm text-muted-foreground">{step.body}</p>
                </div>
              </div>
            );
          })}
        </div>

        <button
          type="button"
          onClick={() => goTo(active - 1)}
          aria-label="Previous feature"
          className="absolute left-0 top-1/2 z-40 inline-flex h-11 w-11 -translate-y-1/2 items-center justify-center border bg-card text-foreground hover:bg-accent"
        >
          <ChevronLeft className="h-5 w-5" aria-hidden="true" />
        </button>
        <button
          type="button"
          onClick={() => goTo(active + 1)}
          aria-label="Next feature"
          className="absolute right-0 top-1/2 z-40 inline-flex h-11 w-11 -translate-y-1/2 items-center justify-center border bg-card text-foreground hover:bg-accent"
        >
          <ChevronRight className="h-5 w-5" aria-hidden="true" />
        </button>
      </div>

      <div className="mt-6 flex items-center justify-center gap-2">
        <ol className="flex items-center gap-1">
          {STEPS.map((step, index) => (
            <li key={step.key}>
              <button
                type="button"
                onClick={() => goTo(index)}
                aria-label={`Show step ${index + 1}: ${step.title}`}
                aria-current={index === active ? 'step' : undefined}
                className="group inline-flex h-11 w-12 items-center justify-center"
              >
                <span
                  className={cn(
                    'h-1 w-10 transition-colors',
                    index === active ? 'bg-annotation' : 'bg-border group-hover:bg-muted-foreground',
                  )}
                  aria-hidden="true"
                />
              </button>
            </li>
          ))}
        </ol>
        {reducedMotion ? null : (
          <button
            type="button"
            onClick={() => setUserPaused((p) => !p)}
            aria-label={userPaused ? 'Resume the rotation' : 'Pause the rotation'}
            className="inline-flex h-11 w-11 items-center justify-center text-muted-foreground hover:text-foreground"
          >
            {userPaused ? <Play className="h-4 w-4" aria-hidden="true" /> : <Pause className="h-4 w-4" aria-hidden="true" />}
          </button>
        )}
      </div>
    </div>
  );
}

export function ArShowcase() {
  return (
    <section id="ar" className="border-b bg-card py-24" aria-labelledby="ar-showcase-title">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="max-w-3xl">
          <p className="text-sm uppercase tracking-[0.3em] text-annotation-ink">Augmented reality · Android app</p>
          <h2 id="ar-showcase-title" className="mt-3 font-display text-3xl font-semibold text-foreground md:text-5xl">
            Place it. Walk it. Furnish it.
          </h2>
          <div className="mt-4 h-[3px] w-10 bg-annotation" aria-hidden="true" />
          <p className="mt-6 text-lg text-muted-foreground">See a PMDI house in your own space before it is built.</p>
        </div>

        <StepCarousel />

        <div className="mt-14 grid gap-8 border-t pt-10 lg:grid-cols-[1fr_auto] lg:items-center">
          <div>
            <p className="border-l-2 border-annotation pl-3 text-sm text-muted-foreground">
              Android app · interior furniture only — the house structure and exterior are shown, not edited.
            </p>
          </div>
          <div className="flex items-center gap-5 border bg-surface-marketing p-5">
            {/* White on purpose: a QR code needs its quiet zone to scan, in either theme. */}
            <div className="shrink-0 border bg-logo-plate p-2">
              {/* eslint-disable-next-line @next/next/no-img-element -- committed SVG, images are unoptimized by design */}
              <img src={ANDROID_APP_QR_SRC} alt={`QR code linking to ${ANDROID_APP_DOWNLOAD_URL}`} className="h-28 w-28" loading="lazy" />
            </div>
            <div className="min-w-0">
              <p className="font-display text-lg font-semibold text-foreground">Get the Android app</p>
              <p className="mt-1 text-sm text-muted-foreground">Scan the code, or open the link on your phone.</p>
              {/* v1.11.10 is the first APK signed with the release key, so Android refuses it over an older install. */}
              <p className="mt-1 text-sm text-muted-foreground">Have an older Philview installed? Uninstall it first, then install this one.</p>
              <a
                href={ANDROID_APP_DOWNLOAD_URL}
                className="mt-3 inline-flex items-center gap-2 border bg-primary px-4 py-2 text-sm text-primary-foreground hover:bg-primary/90"
                rel="noreferrer noopener"
                target="_blank"
              >
                <Smartphone className="h-4 w-4" aria-hidden="true" />
                Download the app
              </a>
              {ANDROID_APP_DOWNLOAD_IS_PRIVATE ? (
                <p className="mt-2 text-xs text-muted-foreground">The download is not public yet — ask PMDI for the build.</p>
              ) : null}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
