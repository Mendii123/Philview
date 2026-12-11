'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ImageWithFallback } from './figma/ImageWithFallback';
import { LotDetailPanel } from './LotDetailPanel';
import { centroid, lotLabel, pointsToSvg } from '@/lib/lotGeometry';
import { subscribeToLots, type Lot, type LotStatus } from '@/lib/lots';
import { isStatusShown, type MapStatus } from '@/lib/mapStatusFilter';

/**
 * Top-view site plan of Malolos Heights Estate with per-parcel availability.
 *
 * **A sibling of `PropertyMapView`, never a replacement.** The Google map answers "where in
 * Bulacan is this?"; this answers "which parcel inside the estate?". Both stay.
 *
 * **Status is rendered from Firestore and never from the image.** The plan PMDI supplied bakes
 * availability in as a yellow fill, so the day a parcel sells the drawing is wrong and nothing
 * in the system can tell. `scripts/extract-lot-shapes.js` therefore ships `public/lot-plan.png`
 * with every yellow fill repainted white — the background carries no status of its own, and
 * everything coloured below comes from live data.
 *
 * **Anything without a `lots/` document is plain plan artwork: drawn, never interactive.** The
 * three parks, the community clubhouse, the road lots and every parcel not currently for sale
 * fall into that case by absence rather than by a rule.
 */

const PLAN_SRC = '/lot-plan.png';
/** The plan's own aspect ratio (3573 x 2526 at render scale 3), so the box reserves the right
 *  height before the image loads and the overlay never lands on a shifting layout. */
const PLAN_ASPECT = '3573 / 2526';

/**
 * Green available / Yellow reserved / Red unavailable — the convention written down in the
 * thesis backlog. Adopting it here resolves Q54 toward the documented intent instead of adding
 * a fifth palette (web property markers are blue/yellow/grey, Android's map markers
 * azure/yellow/red, Android's own cards success/pending/neutral).
 *
 * **Colour is never the only signal.** Every parcel also carries its block/lot label, an
 * `aria-label` spelling the status out in words, and — for available parcels — a hatch pattern.
 * That last one is not decoration: this palette otherwise asks the reader to distinguish red
 * from green, which is precisely the deficiency it has to survive.
 */
/** Exported so `LotThumbnail` draws a parcel in the SAME colours the map does. Copying these four
 *  entries into a second component is how a fifth status palette gets born -- the exact defect Q54
 *  removed for properties. Note `statusColors.test.ts` parses the ENTRY LINES of this object out of
 *  this file as TEXT, so each entry must keep its one-line shape; the const may be renamed, the
 *  lines may not be reflowed. */
export const LOT_STATUS_STYLE: Record<LotStatus, { fill: string; stroke: string; label: string }> = {
  available: { fill: 'rgba(22,163,74,0.55)', stroke: '#15803d', label: 'Available' },
  reserved: { fill: 'rgba(234,179,8,0.55)', stroke: '#a16207', label: 'Reserved' },
  sold: { fill: 'rgba(220,38,38,0.55)', stroke: '#b91c1c', label: 'Sold' },
  'not-available': { fill: 'rgba(100,116,139,0.45)', stroke: '#475569', label: 'Not available' },
};

const LEGEND_ORDER: LotStatus[] = ['available', 'reserved', 'sold', 'not-available'];

export function LotMapView({
  hideTakenDetails = true,
  visibleStatuses,
  lotExtra,
}: {
  hideTakenDetails?: boolean;
  visibleStatuses?: ReadonlySet<MapStatus>;
  /** Staff controls inside the selected parcel's panel (QF-5, the accountant's map). */
  lotExtra?: (lot: Lot) => React.ReactNode;
} = {}) {
  const [lots, setLots] = useState<Lot[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [imageFailed, setImageFailed] = useState(false);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    const unsubscribe = subscribeToLots(
      (next) => {
        setLots(next);
        // Cleared in BOTH callbacks. A failed listener that only clears on success becomes a
        // spinner that never stops (Q25).
        setIsLoading(false);
      },
      (error) => {
        setLoadError(error.message);
        setIsLoading(false);
      }
    );
    return unsubscribe;
  }, []);

  const selected = useMemo(
    () => lots.find((lot) => lot.id === selectedId) ?? null,
    [lots, selectedId]
  );

  const counts = useMemo(() => {
    const acc: Partial<Record<LotStatus, number>> = {};
    for (const lot of lots) acc[lot.status] = (acc[lot.status] ?? 0) + 1;
    return acc;
  }, [lots]);

  /** Counted and reported, never silently dropped — the rule `planArReplay()` (B35) and
   *  `InteriorLayoutPreview` already established for unresolvable items. */
  const unrenderable = useMemo(
    () => lots.filter((lot) => lot.shape.points.length < 3).length,
    [lots]
  );

  const handleSelect = useCallback((lotId: string) => {
    setSelectedId((current) => (current === lotId ? null : lotId));
  }, []);

  return (
    <div className="space-y-3">
      {/* `border-[#D9D9D9]` -> `border-border`. This is the frame around the subdivision plan
          itself, so of everything in the app it is the rule that most needs to be navy line work
          rather than a neutral grey -- and hardcoding the hex meant the one-token colour change
          could not reach it. Same edit in `PropertyMapView`, the other half of this view. */}
      <div className="relative w-full overflow-hidden rounded-surface border-2 border-border bg-card shadow-lg">
        <div className="relative w-full" style={{ aspectRatio: PLAN_ASPECT }}>
          <ImageWithFallback
            src={PLAN_SRC}
            alt="Subdivision plan of Malolos Heights Estate, Malolos, Bulacan"
            className="absolute inset-0 h-full w-full object-contain"
            onError={() => setImageFailed(true)}
          />

          {/* The overlay is hidden when the background fails, rather than left floating over
              blank space — the single-flag pattern `PropertyDetailPage`'s `modelError` uses. */}
          {!imageFailed ? (
            <svg
              viewBox="0 0 100 100"
              preserveAspectRatio="none"
              className="absolute inset-0 h-full w-full"
              role="group"
              aria-label="Estate lots"
            >
              <defs>
                <pattern
                  id="lot-available-hatch"
                  width="2.2"
                  height="2.2"
                  patternUnits="userSpaceOnUse"
                  patternTransform="rotate(45)"
                >
                  <line x1="0" y1="0" x2="0" y2="2.2" stroke="#14532d" strokeWidth="0.7" opacity="0.55" />
                </pattern>
              </defs>

              {lots.filter((lot) => !visibleStatuses || isStatusShown(lot.status, visibleStatuses)).map((lot) => {
                const pts = pointsToSvg(lot.shape);
                if (!pts) return null;
                const style = LOT_STATUS_STYLE[lot.status];
                const isSelected = lot.id === selectedId;
                const [cx, cy] = centroid(lot.shape);
                const name = lotLabel(lot);

                return (
                  <g key={lot.id}>
                    <polygon
                      points={pts}
                      fill={style.fill}
                      stroke={style.stroke}
                      strokeWidth={isSelected ? 0.55 : 0.22}
                      tabIndex={0}
                      role="button"
                      aria-label={`${name} — ${lot.areaSqm ?? 'unknown'} square metres, ${style.label}`}
                      aria-pressed={isSelected}
                      className="cursor-pointer outline-none focus-visible:stroke-[0.6]"
                      onClick={() => handleSelect(lot.id)}
                      onKeyDown={(event) => {
                        if (event.key === 'Enter' || event.key === ' ') {
                          event.preventDefault();
                          handleSelect(lot.id);
                        }
                      }}
                    />
                    {lot.status === 'available' ? (
                      <polygon points={pts} fill="url(#lot-available-hatch)" pointerEvents="none" />
                    ) : null}
                    <text
                      x={+(cx * 100).toFixed(3)}
                      y={+(cy * 100).toFixed(3)}
                      textAnchor="middle"
                      dominantBaseline="middle"
                      fontSize="1.05"
                      fontWeight="700"
                      fill="#ffffff"
                      stroke="#0f172a"
                      strokeWidth="0.08"
                      pointerEvents="none"
                    >
                      {lot.number}
                    </text>
                  </g>
                );
              })}
            </svg>
          ) : null}

          {imageFailed ? (
            <div className="absolute inset-0 z-20 flex items-center justify-center bg-card/90 p-6 text-center text-sm text-foreground">
              The site plan image could not be loaded.
            </div>
          ) : null}

          {isLoading && !loadError ? (
            <div className="absolute inset-0 z-20 flex items-center justify-center bg-card/80 text-sm text-foreground">
              Loading lots...
            </div>
          ) : null}
        </div>

        {/* Legend pairs every swatch with its word — colour is a shortcut, never the message. */}
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-border bg-card px-4 py-3">
          {LEGEND_ORDER.map((status) => (
            <span key={status} className="flex items-center gap-2 text-xs text-foreground">
              <span
                className="inline-block h-3.5 w-3.5 rounded-sm border"
                style={{ background: LOT_STATUS_STYLE[status].fill, borderColor: LOT_STATUS_STYLE[status].stroke }}
              />
              {LOT_STATUS_STYLE[status].label}
              {counts[status] ? <span className="text-muted-foreground">({counts[status]})</span> : null}
            </span>
          ))}
        </div>
      </div>

      {/* An error banner sits ABOVE the content and never replaces it (Q27) — a failed lot
          listener must still leave the plan itself readable. */}
      {loadError ? (
        <p className="rounded-surface border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-foreground">
          Lot availability could not be loaded, so the plan is shown without it.
        </p>
      ) : null}

      {!isLoading && !loadError && lots.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          No lots have been published for this estate yet.
        </p>
      ) : null}

      {unrenderable > 0 ? (
        <p className="text-sm text-muted-foreground">
          {unrenderable} lot{unrenderable === 1 ? '' : 's'} could not be drawn on the plan and
          {unrenderable === 1 ? ' is' : ' are'} not shown.
        </p>
      ) : null}

      {selected ? (
        <LotDetailPanel lot={selected} onClose={() => setSelectedId(null)} hideTakenDetails={hideTakenDetails}>
          {lotExtra?.(selected)}
        </LotDetailPanel>
      ) : null}
    </div>
  );
}
