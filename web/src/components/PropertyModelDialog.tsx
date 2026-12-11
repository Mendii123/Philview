'use client';

/**
 * The 3D model of a property, in a dialog, for the public marketing pages.
 *
 * **Why this exists separately from `PropertyDetailPage`'s viewer.** That one is a tab on a page a
 * visitor has already chosen to open; this one is a teaser hanging off a card in a grid. The
 * detail page can afford the full-fidelity path (an authenticated fetch into a blob for a
 * signed-in viewer); a homepage card cannot, and should not try.
 *
 * **THE HOMEPAGE ALWAYS SERVES THE REDUCED PREVIEW, signed in or not**, which is why
 * `selectPropertyModelUrl` is called with `isSignedIn: false` rather than being handed the real
 * session. Two reasons, and neither is laziness:
 *
 * 1. **Cost.** The full models run 1.5-15.3 MB; the previews are 0.69-6.89 MB. A grid of three cards
 *    is an invitation to open several, and the homepage is the one surface every visitor lands on.
 * 2. **It is a teaser, not the article.** Full fidelity lives on the detail page, which is where a
 *    visitor goes when they actually care. Showing the same bytes in both places would make the
 *    detail page pointless rather than making the homepage better.
 *
 * The fallback when a property has no preview is the full model, inherited from
 * `selectPropertyModelUrl` -- so a half-migrated catalogue shows a heavier model rather than a
 * broken button.
 *
 * **Load this with `next/dynamic`.** `LandingPage` is one of the four components `AppShell` keeps
 * STATIC on purpose (it is `/`), so anything it imports statically ships to every anonymous
 * visitor whether or not they ever press the button.
 *
 * **No AR attributes.** `src/types/model-viewer.d.ts` deliberately does not declare `ar`,
 * `ar-modes` or `ar-scale`, because scope §14 puts AR-on-web out of scope and `tsc` is the only
 * mechanical check that constraint has. If one ever fails to typecheck here, that is the
 * constraint working.
 */

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from './ui/dialog';
import { FullscreenFrame } from './FullscreenFrame';
import { selectPropertyModelUrl } from '@/lib/modelPreview';
import { normalizeStorageUrl } from '@/lib/properties';
import type { PropertyRecord } from '@/lib/properties';

interface PropertyModelDialogProps {
  property: PropertyRecord | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

/**
 * Whether this property has anything to show, so a caller can decide whether to render the control
 * at all. Exported because the ANSWER must be identical on both sides -- a button that opens an
 * empty dialog is worse than no button.
 */
export function hasViewableModel(property: Pick<PropertyRecord, 'previewModelUrl' | 'modelUrl' | 'glbUrl' | 'arModelUrl'>): boolean {
  return resolveTeaserModelUrl(property) !== '';
}

function resolveTeaserModelUrl(
  property: Pick<PropertyRecord, 'previewModelUrl' | 'modelUrl' | 'glbUrl' | 'arModelUrl'>
): string {
  const selected = selectPropertyModelUrl({
    previewModelUrl: normalizeStorageUrl(property.previewModelUrl ?? ''),
    fullModelUrl: normalizeStorageUrl(property.modelUrl ?? property.glbUrl ?? property.arModelUrl ?? ''),
    isSignedIn: false,
  });
  return selected?.url ?? '';
}

export function PropertyModelDialog({ property, open, onOpenChange }: PropertyModelDialogProps) {
  const [modelError, setModelError] = useState(false);
  const [lastPropertyId, setLastPropertyId] = useState<string | null>(null);
  const viewerRef = useRef<HTMLElement | null>(null);

  // A fresh dialog must not inherit the previous property's failure.
  //
  // Done as a RENDER-TIME comparison rather than in a `useEffect`, which is the React-documented
  // "adjusting state when a prop changes" pattern and the one `FaqsPage.tsx` already uses for its
  // search auto-expand. The effect version costs an extra render pass -- long enough to paint the
  // previous property's error under the new property's name -- and `react-hooks/set-state-in-effect`
  // fails the lint for exactly that reason. Do not "fix" this back into an effect.
  // **Normalise BOTH sides before comparing.** `property?.id` is `undefined` when no property is
  // selected while the stored value is `null`, and `undefined !== null` is true forever -- which
  // is an infinite re-render (React error #301), not a one-off. Found in a browser with tsc,
  // eslint, 933 unit tests and the production build all green.
  const currentPropertyId = property?.id ?? null;
  if (currentPropertyId !== lastPropertyId) {
    setLastPropertyId(currentPropertyId);
    setModelError(false);
  }

  const src = useMemo(() => {
    if (!property) return '';
    const raw = resolveTeaserModelUrl(property);
    if (!raw) return '';
    // Anything fetching a Storage GLB from the browser goes through the proxy -- a direct fetch is
    // CORS-blocked, which is the defect that kept the interior preview broken for weeks.
    const isFirebaseStorage =
      raw.includes('firebasestorage.googleapis.com') || raw.includes('storage.googleapis.com');
    return isFirebaseStorage ? `/api/glb-proxy?url=${encodeURIComponent(raw)}` : raw;
  }, [property]);

  useEffect(() => {
    const node = viewerRef.current;
    if (!node) return;
    const onError = () => setModelError(true);
    node.addEventListener('error', onError);
    return () => node.removeEventListener('error', onError);
  }, [src, open]);

  if (!property) return null;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-3xl bg-card">
        <DialogHeader>
          <DialogTitle className="font-display text-xl">{property.name}</DialogTitle>
          <DialogDescription>
            {property.location || 'Malolos Heights Estate'}
          </DialogDescription>
        </DialogHeader>

        {!src || modelError ? (
          <p className="text-sm text-muted-foreground py-8 text-center">
            The 3D model for this property could not be loaded.
          </p>
        ) : (
          <>
            <FullscreenFrame
              label={`the 3D model of ${property.name}`}
              className="w-full aspect-[4/3] sm:aspect-[16/9] rounded-surface overflow-hidden border border-border bg-muted"
            >
              <model-viewer
                ref={(node: HTMLElement | null) => {
                  viewerRef.current = node;
                }}
                src={src}
                alt={`3D model of ${property.name}`}
                camera-controls=""
                auto-rotate=""
                shadow-intensity="1"
                style={{ width: '100%', height: '100%', background: 'transparent' }}
              />
            </FullscreenFrame>
            <p className="text-xs text-muted-foreground">
              A reduced preview of the design. Drag to rotate, scroll to zoom. Open the property for
              the full-detail model.
            </p>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
