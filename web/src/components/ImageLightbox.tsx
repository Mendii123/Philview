'use client';

import * as React from 'react';
import * as DialogPrimitive from '@radix-ui/react-dialog';
import { ChevronLeft, ChevronRight, X } from 'lucide-react';
import { ImageWithFallback } from './figma/ImageWithFallback';
import { fitLightboxPhoto, stepLightboxIndex } from '@/lib/lightbox';

interface ImageLightboxProps {
  images: string[];
  /** The open photo, or null when closed. */
  index: number | null;
  onIndexChange: (index: number | null) => void;
  alt: string;
}

/**
 * A property photo, enlarged over a dark backdrop, with the close X on the photo's own top-right
 * corner. Esc, a backdrop click and the X close it; the arrows (and the arrow keys) step through the
 * gallery. Android mirrors it as `PhotoLightbox` in PropertyDetailScreen.kt.
 */
export function ImageLightbox({ images, index, onIndexChange, alt }: ImageLightboxProps) {
  const open = index !== null && images.length > 0;
  const current = index ?? 0;
  const many = images.length > 1;
  const step = (delta: number) => onIndexChange(stepLightboxIndex(current, delta, images.length));

  return (
    <DialogPrimitive.Root open={open} onOpenChange={(next) => !next && onIndexChange(null)}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-black/90 data-[state=open]:animate-in data-[state=open]:fade-in-0" />
        <DialogPrimitive.Content
          className="fixed inset-0 z-50 flex items-center justify-center p-4 outline-none sm:p-10"
          onKeyDown={(e) => {
            if (!many) return;
            if (e.key === 'ArrowRight') step(1);
            if (e.key === 'ArrowLeft') step(-1);
          }}
          onClick={(e) => {
            // A click on the empty area around the photo closes, like a click on the backdrop.
            if (e.target === e.currentTarget) onIndexChange(null);
          }}
        >
          <DialogPrimitive.Title className="sr-only">{`${alt}, photo ${current + 1} of ${images.length}`}</DialogPrimitive.Title>
          <DialogPrimitive.Description className="sr-only">
            {many ? 'Use the arrows to see the other photos. Press Escape to close.' : 'Press Escape to close.'}
          </DialogPrimitive.Description>

          <div className="relative inline-flex max-h-full max-w-full">
            <ImageWithFallback
              key={images[current]}
              src={images[current]}
              alt={`${alt} photo ${current + 1}`}
              loading="eager"
              // Enlarged, not just shown: the photo is scaled UP to the largest size that fits
              // (fitLightboxPhoto), so the X stays on the photo's own corner rather than on an
              // empty letterbox.
              onLoad={(e) => {
                const img = e.currentTarget;
                const size = fitLightboxPhoto(img.naturalWidth, img.naturalHeight, window.innerWidth * 0.92, window.innerHeight * 0.85);
                img.style.width = `${size.width}px`;
                img.style.height = `${size.height}px`;
              }}
              className="max-h-[85vh] max-w-[92vw] object-contain"
            />
            <DialogPrimitive.Close
              aria-label="Close photo"
              className="absolute right-2 top-2 rounded-control border bg-card/95 p-1.5 text-foreground transition hover:bg-card focus-visible:outline-2 focus-visible:outline-offset-2"
            >
              <X className="h-5 w-5" aria-hidden="true" />
            </DialogPrimitive.Close>
            {many && (
              <span className="figure absolute bottom-2 left-1/2 -translate-x-1/2 rounded-control border bg-card/95 px-2 py-0.5 text-xs text-foreground">
                {current + 1} / {images.length}
              </span>
            )}
          </div>

          {many && (
            <>
              <button
                type="button"
                aria-label="Previous photo"
                onClick={() => step(-1)}
                className="absolute left-2 top-1/2 -translate-y-1/2 rounded-control border bg-card/95 p-2 text-foreground transition hover:bg-card sm:left-4"
              >
                <ChevronLeft className="h-5 w-5" aria-hidden="true" />
              </button>
              <button
                type="button"
                aria-label="Next photo"
                onClick={() => step(1)}
                className="absolute right-2 top-1/2 -translate-y-1/2 rounded-control border bg-card/95 p-2 text-foreground transition hover:bg-card sm:right-4"
              >
                <ChevronRight className="h-5 w-5" aria-hidden="true" />
              </button>
            </>
          )}
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
