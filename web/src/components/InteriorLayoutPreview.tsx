'use client';

import { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { FullscreenFrame } from '@/components/FullscreenFrame';
import { Loader2, Box } from 'lucide-react';
import {
  fetchPropertyLayoutDocument,
  fetchPropertyFloorModelUrl,
  fetchFurnitureModelUrlMap,
} from '@/lib/interiorLayoutData';
import {
  selectPreviewFloor,
  defaultPreviewFloorId,
  floorLabel,
} from '@/lib/interiorLayoutPreview';
import type { PropertyLayoutDocument } from '@/lib/interiorLayoutPreview';

type Status = 'idle' | 'loading' | 'ready' | 'no_layout' | 'no_model' | 'error';

/**
 * C32 -- lets a Director see a customer's actual furniture layout instead of approving
 * blind. Merges the property's floor model with every placed item into one GLB in the
 * browser (`buildInteriorLayoutPreviewGlb`) and renders it in the same `<model-viewer>`
 * already used on `PropertyDetailPage` -- `<model-viewer>` can only display one GLB, it
 * cannot compose a scene from several, which is why the merge happens first.
 *
 * Loads on an explicit button press, not on mount: the merge fetches every placed
 * item's model and the full furniture catalog, which is real network and CPU cost a
 * Director should not pay just for opening the review dialog.
 */
export function InteriorLayoutPreview({
  userId,
  propertyId,
}: {
  userId: string;
  propertyId: string;
}) {
  const [status, setStatus] = useState<Status>('idle');
  const [glbUrl, setGlbUrl] = useState<string | null>(null);
  const [counts, setCounts] = useState<{ resolved: number; unresolved: number } | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  // The whole layout is kept so the floor selector can switch without re-reading Firestore --
  // only the GLB merge is redone, which is where the real cost is.
  const [layoutDoc, setLayoutDoc] = useState<PropertyLayoutDocument | null>(null);
  const [activeFloorId, setActiveFloorId] = useState<string | null>(null);
  // Tracks the object URL across renders so it can be revoked without depending on
  // `glbUrl` in the cleanup effect closing over a stale value.
  const objectUrlRef = useRef<string | null>(null);

  useEffect(() => {
    return () => {
      if (objectUrlRef.current) URL.revokeObjectURL(objectUrlRef.current);
    };
  }, []);

  // A new interior request selected while a previous preview is showing must not keep
  // showing the previous property's model under the new one's label.
  useEffect(() => {
    if (objectUrlRef.current) {
      URL.revokeObjectURL(objectUrlRef.current);
      objectUrlRef.current = null;
    }
    setGlbUrl(null);
    setCounts(null);
    setErrorMessage(null);
    setLayoutDoc(null);
    setActiveFloorId(null);
    setStatus('idle');
  }, [userId, propertyId]);

  const load = async (requestedFloorId?: string) => {
    setStatus('loading');
    setErrorMessage(null);
    try {
      // Re-use the layout we already hold when the Director is only switching floors.
      const layout = layoutDoc ?? (await fetchPropertyLayoutDocument(userId, propertyId));
      if (!layout) {
        setStatus('no_layout');
        return;
      }
      setLayoutDoc(layout);
      const floorId = requestedFloorId ?? activeFloorId ?? defaultPreviewFloorId(layout);
      const floor = selectPreviewFloor(layout, floorId);
      if (!floor) {
        setStatus('no_layout');
        return;
      }
      setActiveFloorId(floor.floorId);
      const [baseModelUrl, furnitureUrlById] = await Promise.all([
        fetchPropertyFloorModelUrl(propertyId, floor.floorId),
        fetchFurnitureModelUrlMap(),
      ]);
      if (!baseModelUrl) {
        setStatus('no_model');
        return;
      }

      // `@gltf-transform` loads dynamically inside this call, never at module top
      // level -- see buildInteriorLayoutPreviewGlb's own doc comment for why that is
      // load-bearing rather than a style choice.
      const { buildInteriorLayoutPreviewGlb } = await import(
        '@/lib/buildInteriorLayoutPreviewGlb'
      );
      // B82: the layout's own frame marker and property id ride along so a legacy layout's
      // B75-frame placements are converted before they are drawn.
      const result = await buildInteriorLayoutPreviewGlb(
        baseModelUrl,
        {
          propertyId,
          floorId: floor.floorId,
          placementFrame: layout.placementFrame,
          placements: floor.placements,
        },
        furnitureUrlById
      );

      if (objectUrlRef.current) URL.revokeObjectURL(objectUrlRef.current);
      const url = URL.createObjectURL(new Blob([result.glb.buffer as ArrayBuffer], { type: 'model/gltf-binary' }));
      objectUrlRef.current = url;
      setGlbUrl(url);
      setCounts({ resolved: result.resolvedCount, unresolved: result.unresolvedCount });
      setStatus('ready');
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : String(error));
      setStatus('error');
    }
  };

  if (status === 'idle') {
    return (
      <Button variant="outline" onClick={() => load()}>
        <Box className="h-4 w-4 mr-2" /> Load 3D Preview
      </Button>
    );
  }

  // Rendered by both the loading and ready states on purpose: if the chips disappeared while a
  // floor was being merged, the control a Director just clicked would vanish under their cursor.
  const floorChips = (busy: boolean) =>
    layoutDoc && layoutDoc.floors.length > 1 ? (
      // A Director must be able to reach every floor. Defaulting to one and offering no way off it
      // is how a furnished floor goes unreviewed -- see `defaultPreviewFloorId`. The item count
      // sits on each chip so an empty floor is obvious BEFORE it is opened.
      <div className="flex flex-wrap gap-2" role="group" aria-label="Choose a floor to preview">
        {layoutDoc.floors.map((f) => {
          const active = f.floorId === activeFloorId;
          return (
            <Button
              key={f.floorId}
              variant={active ? 'default' : 'outline'}
              size="sm"
              aria-pressed={active}
              // The visible label and the count are separate elements with only a margin between
              // them, so a screen reader concatenates them into "Floor 1empty". Spell it out.
              aria-label={`${floorLabel(f.floorId)}, ${
                f.placements.length === 0
                  ? 'no items'
                  : `${f.placements.length} item${f.placements.length === 1 ? '' : 's'}`
              }`}
              disabled={busy}
              onClick={() => load(f.floorId)}
            >
              {floorLabel(f.floorId)}
              <span className="ml-2 text-xs opacity-70">
                {/* A bare number here read as "Floor 3 3" -- ambiguous on screen and worse to a
                    screen reader, which concatenates it into "Floor 33". Say what it counts. */}
                {f.placements.length === 0 ? (
                  'empty'
                ) : (
                  <>
                    <span className="figure">{f.placements.length}</span>
                    {f.placements.length === 1 ? ' item' : ' items'}
                  </>
                )}
              </span>
            </Button>
          );
        })}
      </div>
    ) : null;

  if (status === 'loading') {
    return (
      <div className="space-y-2">
        {floorChips(true)}
        <div className="flex items-center gap-2 text-muted-foreground text-sm py-4">
          <Loader2 className="h-4 w-4 animate-spin" /> Building preview...
        </div>
      </div>
    );
  }

  if (status === 'no_layout') {
    return <p className="text-muted-foreground text-sm py-4">This customer has not saved a furniture layout for this property.</p>;
  }

  if (status === 'no_model') {
    // B82: a floor with no model of its own no longer borrows whole.glb (a different frame), so
    // this can now be one floor of several -- keep the chips so the Director can move on.
    return (
      <div className="space-y-2">
        {floorChips(false)}
        <p className="text-muted-foreground text-sm py-4">
          This property has no 3D model for this floor to preview against.
        </p>
      </div>
    );
  }

  if (status === 'error') {
    return (
      <div className="space-y-2 py-2">
        <p className="text-destructive text-sm">Could not build the preview: {errorMessage}</p>
        <Button variant="outline" size="sm" onClick={() => load()}>
          Try again
        </Button>
      </div>
    );
  }

  return (
    <div className="space-y-2">
      {floorChips(false)}
      <FullscreenFrame
        label="the customer's furniture layout"
        className="w-full aspect-[4/3] rounded-surface overflow-hidden border border-border bg-muted"
      >
        {glbUrl && (
          <model-viewer
            src={glbUrl}
            alt="Customer's furniture layout"
            camera-controls=""
            auto-rotate=""
            shadow-intensity="1"
            style={{ width: '100%', height: '100%' }}
          />
        )}
      </FullscreenFrame>
      {/*
        Q55, decided 2026-09-20. Mobile normalises each model against its catalog footprint before
        placing it; web CANNOT -- `interiorLayoutData.ts` reads only `modelUrl`/`glbUrl`, so the
        footprint dimensions that normalisation needs are not in the data this side ever sees.
        Whether that matters depends on something nobody has measured:
        if every furniture GLB happens to be authored at true metre scale the two views agree, and
        if any is not, this one renders that piece at a different size than the customer saw in AR.

        So the preview SAYS SO rather than implying an accuracy it cannot promise. That follows the
        same rule the lot panel already uses for a computed total it marks INDICATIVE, and it is the
        safe direction: a Director who knows the sizes are approximate approves the LAYOUT, which is
        what this view is actually evidence of. Removing this line means first proving every GLB in
        `furnitures/` is metre-scale -- and then the honest fix is to normalise, not to stay quiet.
      */}
      <p className="text-muted-foreground text-xs">
        Positions and orientation are the customer&apos;s own. <strong>Sizes are indicative</strong> —
        this preview cannot rescale models the way the AR view does, so judge the arrangement rather
        than the exact proportions.
      </p>
      {counts && counts.unresolved > 0 && (
        <p className="text-muted-foreground text-xs">
          {counts.unresolved} of {counts.resolved + counts.unresolved} placed item
          {counts.resolved + counts.unresolved === 1 ? '' : 's'} could not be shown (removed from the
          catalog, failed to load, or saved without the details needed to place it).
        </p>
      )}
    </div>
  );
}
