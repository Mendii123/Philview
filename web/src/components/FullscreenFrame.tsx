'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Maximize2, Minimize2 } from 'lucide-react';
import { cn } from './ui/utils';

/**
 * A box whose content (a `<model-viewer>`) can be shown full screen (Bench, 2026-10-21). Uses the
 * Fullscreen API where the browser has it; where it does not (iPhone Safari only fullscreens video),
 * the box covers the window instead, and Escape or the button leaves either way.
 *
 * shortcut: the window-cover fallback is `position: fixed`, which a transformed ancestor (a Radix
 * dialog) re-anchors to itself, so on iPhone it fills the dialog rather than the screen. Fine for a
 * quick-look dialog; move the viewer into a portal if that ever matters.
 */
export function FullscreenFrame({
  className,
  label,
  children,
}: {
  className?: string;
  /** What is being viewed, for the button's accessible name ("View … full screen"). */
  label: string;
  children: ReactNode;
}) {
  const frameRef = useRef<HTMLDivElement | null>(null);
  const [nativeFull, setNativeFull] = useState(false);
  const [coverFull, setCoverFull] = useState(false);
  const isFull = nativeFull || coverFull;

  useEffect(() => {
    const onChange = () => setNativeFull(document.fullscreenElement === frameRef.current);
    document.addEventListener('fullscreenchange', onChange);
    return () => document.removeEventListener('fullscreenchange', onChange);
  }, []);

  useEffect(() => {
    if (!coverFull) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setCoverFull(false);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [coverFull]);

  const toggle = async () => {
    if (nativeFull) {
      await document.exitFullscreen().catch(() => undefined);
      return;
    }
    if (coverFull) {
      setCoverFull(false);
      return;
    }
    const frame = frameRef.current;
    if (frame && document.fullscreenEnabled && typeof frame.requestFullscreen === 'function') {
      try {
        await frame.requestFullscreen();
        return;
      } catch {
        // Refused (an embedded frame, a browser setting): cover the window instead.
      }
    }
    setCoverFull(true);
  };

  return (
    <div
      ref={frameRef}
      // Children may size themselves for full screen with `group-data-[full=true]:` (the estate map).
      data-full={isFull}
      className={cn(
        'group relative',
        className,
        isFull && 'rounded-none border-0 bg-background',
        coverFull && 'fixed inset-0 z-[60] aspect-auto h-dvh w-screen rounded-none border-0'
      )}
    >
      {children}
      <button
        type="button"
        onClick={toggle}
        aria-pressed={isFull}
        aria-label={isFull ? 'Exit full screen' : `View ${label} full screen`}
        title={isFull ? 'Exit full screen (Esc)' : 'Full screen'}
        className="absolute right-2 top-2 z-20 inline-flex h-10 w-10 items-center justify-center rounded-control border border-border bg-card/95 text-foreground hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        {isFull ? <Minimize2 className="h-4 w-4" aria-hidden="true" /> : <Maximize2 className="h-4 w-4" aria-hidden="true" />}
      </button>
    </div>
  );
}
