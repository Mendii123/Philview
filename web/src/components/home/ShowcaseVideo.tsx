'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { cn } from '../ui/utils';

/**
 * A captured product clip on the homepage, poster-first.
 *
 * - The poster `<img>` is all a visitor downloads until the clip is within ~200 px of the viewport
 *   AND the poster itself has loaded AND the page is idle, so footage never competes with first load
 *   (the landing page is `AppShell`'s static import -- see DEVELOPER_GUIDE.md on the 1,136 KiB budget). This
 *   matters for the hero: it is in view on first paint, so the observer alone swapped its
 *   high-priority poster for the clip ~50 ms after requesting it (final review #10).
 * - Under `prefers-reduced-motion: reduce` it never swaps: the poster alone tells the story, which is
 *   also what a phone in low-power mode (autoplay refused) shows. Nothing depends on playback.
 * - Muted, inline, looping, no controls: it is an illustration, not media to watch with sound.
 * - `frame="phone"` draws a square hairline device outline -- the survey direction's frame, not a
 *   rounded bezel mock-up.
 */
export function ShowcaseVideo({
  mp4,
  webm,
  poster,
  alt,
  frame = 'none',
  eager = false,
  className = '',
}: {
  mp4?: string;
  webm?: string;
  poster: string;
  alt: string;
  frame?: 'phone' | 'none';
  eager?: boolean;
  className?: string;
}) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const [inView, setInView] = useState(false);
  const [posterReady, setPosterReady] = useState(false);
  const [play, setPlay] = useState(false);
  // Public pages are server-rendered (Q74), so the poster usually finishes loading BEFORE React
  // hydrates and attaches onLoad -- which then never fires, posterReady stays false, and the clip
  // never swaps in (measured 2026-10-03: no video element on / or /features, every poster
  // complete). The ref callback runs at attach time, so an already-complete poster counts as ready.
  const posterRef = useCallback((img: HTMLImageElement | null) => {
    if (img?.complete) setPosterReady(true);
  }, []);

  // Step 1: near the viewport. Never under reduced motion -- the poster alone tells the story.
  useEffect(() => {
    if (!mp4 && !webm) return;
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (reduced) return;
    const node = hostRef.current;
    if (!node || typeof IntersectionObserver === 'undefined') return;
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setInView(true);
          io.disconnect();
        }
      },
      { rootMargin: '200px' },
    );
    io.observe(node);
    return () => io.disconnect();
  }, [mp4, webm]);

  // Step 2: only once the poster has painted and the page is idle does the clip swap in. The
  // window's load event is useless here: it fires while AppShell shows only its auth card.
  useEffect(() => {
    if (!inView || !posterReady) return;
    // Same idle pattern as AppShell's chunk warming; Safari has no requestIdleCallback.
    if (typeof window.requestIdleCallback === 'function') {
      const id = window.requestIdleCallback(() => setPlay(true), { timeout: 3000 });
      return () => window.cancelIdleCallback(id);
    }
    const id = setTimeout(() => setPlay(true), 1500);
    return () => clearTimeout(id);
  }, [inView, posterReady]);

  const media = play ? (
    <video
      className="h-full w-full object-cover"
      poster={poster}
      muted
      playsInline
      loop
      autoPlay
      preload="none"
      aria-label={alt}
    >
      {webm ? <source src={webm} type="video/webm" /> : null}
      {mp4 ? <source src={mp4} type="video/mp4" /> : null}
    </video>
  ) : (
    // eslint-disable-next-line @next/next/no-img-element -- images are unoptimized by design (DEVELOPER_GUIDE.md)
    <img
      ref={posterRef}
      src={poster}
      alt={alt}
      className="h-full w-full object-cover"
      loading={eager ? 'eager' : 'lazy'}
      decoding="async"
      fetchPriority={eager ? 'high' : undefined}
      onLoad={() => setPosterReady(true)}
      onError={() => setPosterReady(true)}
    />
  );

  if (frame === 'phone') {
    return (
      <div ref={hostRef} className={cn('mx-auto w-full max-w-[18rem] border-2 border-white/30 bg-black p-2', className)}>
        <div className="aspect-[9/19.5] w-full overflow-hidden border border-white/10">{media}</div>
      </div>
    );
  }
  return (
    <div ref={hostRef} className={cn('w-full overflow-hidden border bg-muted', className)}>
      {media}
    </div>
  );
}
