'use client';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Polygon, useGoogleMap } from '@react-google-maps/api';
import { isStatusShown, type MapStatus } from '@/lib/mapStatusFilter';
import { AdvancedMarker } from '@/components/ui/advanced-marker';
import { subscribeToLots, type Lot, type LotStatus } from '@/lib/lots';
import { shapeToLatLngPath } from '@/lib/lotGeometry';
import { showsEstateLabel } from '@/lib/sitePlanZoom';
import {
  LOT_PLAN_ANCHOR,
  LOT_PLAN_BOUNDS,
  LOT_PLAN_ESTATE_BOUNDS,
} from '@/lib/lotPlanGeoref';

/**
 * The subdivision plan drawn on the live map, with every for-sale parcel tappable on it.
 *
 * Renders **inside** a `<GoogleMap>` — it needs the map instance from context and has no standalone
 * layout of its own. Design: the "georeferenced site plan" design note (2026-09-13).
 *
 * **The ground overlay is imperative, not a component.** `@react-google-maps/api` ships no
 * `GroundOverlay` wrapper, so it is created directly against the `google.maps` API in an effect and
 * removed on unmount. `google.maps.GroundOverlay` takes `LatLngBounds` and **cannot rotate** — which
 * is exactly why the plan being drawn north-up was verified before any of this was built, rather
 * than assumed. Android's equivalent takes a bearing; a rotated plan would have rendered there and
 * not here.
 *
 * **The polygons are NOT drawn from the image.** They are the same normalised `lots/` shapes the
 * flat Site Plan used, projected with `toLatLng()`. So the clickable geometry and the picture are
 * independent representations of the same data: if the overlay is nudged, the polygons move with it
 * because both derive from `LOT_PLAN_BOUNDS`, and a lot the user taps is always the lot they see.
 */

/**
 * Green available / Yellow reserved / Red sold / Grey unavailable — matching
 * `LotMapView.tsx`'s `STATUS_STYLE` and Android's `LOT_STYLES` value for value, so the three
 * surfaces cannot drift into a fourth palette (Gap Register Q54 already tracks enough of those).
 *
 * **Opacity and stroke weight were raised on 2026-09-13 on Bench's instruction** — "make the
 * outlines more visible, make the opacity much higher so the user can see the plots more visibly".
 * They were originally kept low so the satellite imagery showed through, but the parcel is the
 * thing being sold and it was losing the contrast fight against a busy aerial photo. The plan
 * drawing underneath stays legible because the `GroundOverlay` sits below these.
 */
/**
 * The far-zoom stand-in for the whole estate.
 *
 * Styled like [AmenityMarkers]' pills rather than like a Google pin, for the same reason: the buyer
 * must be able to tell Philview's own map furniture from Google's. It reports the live lot count so
 * the badge is informative rather than decorative.
 */
function buildEstateBadge(lotCount: number, pulsing: boolean): HTMLElement {
  const wrap = document.createElement('div');
  wrap.style.cssText = [
    'position:relative',
    'display:flex',
    'align-items:center',
    'gap:7px',
    'padding:5px 11px 5px 5px',
    'border-radius:7px',
    'background:#1B2C48',
    'color:#ffffff',
    'border:2px solid #F4C542',
    'box-shadow:0 3px 10px rgba(0,0,0,0.45)',
    // The app's own display face, not system-ui (Bench: "the same theme of texts"). It must be
    // `--font-plex-condensed`, the variable next/font defines on <body>: the `--font-display` alias
    // is empty outside Tailwind utilities, and a font list after a failed `var()` does not rescue
    // it -- the whole declaration is void and the label inherits Google's Roboto (B93). The
    // fallback therefore goes INSIDE the `var()`, where it actually applies.
    'font-family:var(--font-plex-condensed, var(--font-plex-sans, system-ui)),sans-serif',
    'white-space:nowrap',
    'cursor:pointer',
  ].join(';');

  // The pulse. Only while zoomed out, where the estate is otherwise a speck that the eye slides
  // straight past -- at zoom 13 a 360 m estate is roughly 19 px across. It is a separate absolutely
  // positioned ring rather than an animation on `wrap` itself, so the label never moves or scales:
  // a pulsing text box is unreadable, and this has to stay legible while it draws attention.
  if (pulsing) {
    const halo = document.createElement('span');
    halo.className = 'philview-estate-pulse';
    halo.setAttribute('aria-hidden', 'true');
    wrap.appendChild(halo);
  }

  const mark = document.createElement('span');
  mark.textContent = 'PV';
  mark.style.cssText = [
    'position:relative',
    'background:#F4C542',
    'color:#1B2C48',
    'font-size:11px',
    'font-weight:800',
    'letter-spacing:0.05em',
    'padding:4px 6px',
    'border-radius:5px',
  ].join(';');

  const text = document.createElement('span');
  text.style.cssText = 'position:relative;display:flex;flex-direction:column';
  const title = document.createElement('strong');
  title.textContent = 'Malolos Heights';
  title.style.cssText = 'font-size:13px;font-weight:600;letter-spacing:0.01em';
  const sub = document.createElement('span');
  sub.textContent = lotCount ? `${lotCount} lots — click to zoom in` : 'click to zoom in';
  sub.style.cssText =
    'font-size:9.5px;opacity:0.85;font-family:var(--font-plex-sans, system-ui),sans-serif';
  text.appendChild(title);
  text.appendChild(sub);

  wrap.appendChild(mark);
  wrap.appendChild(text);
  return wrap;
}

/**
 * The estate caption over the detailed plan. Since 2026-10-03 it is drawn only until you zoom in on
 * the estate (`showsEstateLabel`, src/lib/sitePlanZoom.ts), where it would cover the parcels.
 *
 * Separate from [buildEstateBadge] on purpose: that one is a stand-in that replaces the plan when
 * you are too far out to read it, and it invites a click. This one sits over a plan you can already
 * see and must not compete with it, so it is a quiet caption — no pulse, no call to action, no lot
 * count.
 */
function buildEstateLabel(): HTMLElement {
  const wrap = document.createElement('div');
  wrap.style.cssText = [
    'padding:3px 10px',
    'border-radius:999px',
    'background:rgba(27,44,72,0.88)',
    'color:#ffffff',
    'border:1.5px solid rgba(244,197,66,0.9)',
    'box-shadow:0 2px 8px rgba(0,0,0,0.35)',
    'font-family:var(--font-plex-condensed, var(--font-plex-sans, system-ui)),sans-serif',
    'font-size:12px',
    'font-weight:600',
    'letter-spacing:0.02em',
    'white-space:nowrap',
    'pointer-events:none',
  ].join(';');
  wrap.textContent = 'Malolos Heights';
  return wrap;
}

const STATUS_STYLE: Record<LotStatus, { fill: string; stroke: string }> = {
  available: { fill: '#16a34a', stroke: '#15803d' },
  reserved: { fill: '#eab308', stroke: '#a16207' },
  sold: { fill: '#dc2626', stroke: '#b91c1c' },
  'not-available': { fill: '#64748b', stroke: '#475569' },
};

/**
 * Below this zoom the plan image and the parcels stop being drawn; the locator frame, the label and
 * the pulsing badge carry the estate instead.
 *
 * **Lowered 15 → 14 on 2026-09-14 on Bench's instruction** — "keep parcel colours visible further
 * out". The arithmetic behind the choice, at this latitude: a ~360 m estate is about 78 px across at
 * zoom 15, 39 px at 14 and 19 px at 13. At 14 the coloured parcels still read as a cluster of
 * availability even though the line work is no longer legible, which is the thing worth keeping. At
 * 13 they would be sub-pixel, so that is where it stops rather than going lower.
 *
 * The earlier note here said 15 was where the estate "becomes a smudge at 14". That was the call at
 * the time; the parcels turned out to be worth more than the drawing when the two disagree.
 */
export const ESTATE_DETAIL_MIN_ZOOM = 14;

/**
 * The estate's own footprint, always drawn, at every zoom.
 *
 * **This is the rectangle the `GroundOverlay` image occupies — not a surveyed boundary**, and the
 * distinction matters because a rectangle is not the estate's real shape (the plan's own outline is
 * irregular). It is a *locator*: "the estate is here". Styled as a highlight frame rather than a
 * property line so it cannot be misread as a legal edge.
 *
 * Bench asked for the plan to stay findable when zoomed out. Below [ESTATE_DETAIL_MIN_ZOOM] the
 * plan image and the parcels stop being drawn — at zoom 13 a ~360 m estate is about 19 px across,
 * so the polygons would be sub-pixel and the drawing a smudge. This frame plus the label and the
 * pulse are what remain, and unlike the old lone badge they show the estate's *extent*, not just a
 * point.
 */
const ESTATE_LOCATOR_PATH = [
  { lat: LOT_PLAN_ESTATE_BOUNDS.north, lng: LOT_PLAN_ESTATE_BOUNDS.west },
  { lat: LOT_PLAN_ESTATE_BOUNDS.north, lng: LOT_PLAN_ESTATE_BOUNDS.east },
  { lat: LOT_PLAN_ESTATE_BOUNDS.south, lng: LOT_PLAN_ESTATE_BOUNDS.east },
  { lat: LOT_PLAN_ESTATE_BOUNDS.south, lng: LOT_PLAN_ESTATE_BOUNDS.west },
];

/** Centre of the estate crop — where the always-on label sits. */
const ESTATE_LOCATOR_CENTRE = {
  lat: (LOT_PLAN_ESTATE_BOUNDS.north + LOT_PLAN_ESTATE_BOUNDS.south) / 2,
  lng: (LOT_PLAN_ESTATE_BOUNDS.east + LOT_PLAN_ESTATE_BOUNDS.west) / 2,
};

export type SitePlanOverlayProps = {
  /** Whether to draw the plan artwork. The polygons stay either way — they are the interaction. */
  showPlan?: boolean;
  /** Current map zoom. Below [ESTATE_DETAIL_MIN_ZOOM] the plan collapses to a badge. */
  zoom?: number;
  /** Clicking the far-zoom badge asks the parent to frame the estate again. */
  onZoomToEstate?: () => void;
  selectedLotId?: string | null;
  onSelectLot?: (lot: Lot | null) => void;
  onLotsLoaded?: (lots: Lot[]) => void;
  onError?: (message: string) => void;
  /** Team QA 2026-10-26: the statuses the map's filter shows. Omitted = all. */
  visibleStatuses?: ReadonlySet<MapStatus>;
};

export function SitePlanOverlay({
  showPlan = true,
  zoom = ESTATE_DETAIL_MIN_ZOOM,
  onZoomToEstate,
  selectedLotId = null,
  onSelectLot,
  onLotsLoaded,
  onError,
  visibleStatuses,
}: SitePlanOverlayProps) {
  const detailed = zoom >= ESTATE_DETAIL_MIN_ZOOM;
  const map = useGoogleMap();
  const [lots, setLots] = useState<Lot[]>([]);
  const overlayRef = useRef<google.maps.GroundOverlay | null>(null);

  useEffect(() => {
    const unsubscribe = subscribeToLots(
      (next) => {
        setLots(next);
        onLotsLoaded?.(next);
      },
      (error) => onError?.(error.message)
    );
    return unsubscribe;
    // `onLotsLoaded`/`onError` are intentionally not dependencies: re-subscribing to Firestore
    // every time a parent re-creates an inline callback would tear down and rebuild the listener
    // on every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // The ground overlay. Created once the map exists and torn down with it — the bounds are
  // constant, and `GroundOverlay` has no setter for its image or bounds, so changing either would
  // mean a new object anyway.
  useEffect(() => {
    if (!map || !showPlan || !detailed) return undefined;

    const overlay = new google.maps.GroundOverlay(
      '/lot-plan-estate.png',
      new google.maps.LatLngBounds(
        new google.maps.LatLng(LOT_PLAN_ESTATE_BOUNDS.south, LOT_PLAN_ESTATE_BOUNDS.west),
        new google.maps.LatLng(LOT_PLAN_ESTATE_BOUNDS.north, LOT_PLAN_ESTATE_BOUNDS.east)
      ),
      // Clicks must reach the polygons above it, not stop at the picture.
      { clickable: false, opacity: 0.97 }
    );
    overlay.setMap(map);
    overlayRef.current = overlay;
    return () => {
      overlay.setMap(null);
      overlayRef.current = null;
    };
  }, [map, showPlan, detailed]);

  const renderable = useMemo(
    () => lots.filter((lot) => lot.shape.points.length >= 3 && (!visibleStatuses || isStatusShown(lot.status, visibleStatuses))),
    [lots, visibleStatuses],
  );

  // **The locator frame is drawn at every zoom, and it is the piece that makes the estate findable.**
  // Its styling flips with `detailed`: over a legible plan it is a thin frame that must not compete
  // with the drawing, and zoomed out it becomes the drawing — heavier stroke and a real fill, since
  // by then there is nothing else on screen to say where the estate is.
  const locator = (
    <Polygon
      key="estate-locator"
      path={ESTATE_LOCATOR_PATH}
      options={{
        fillColor: '#F4C542',
        fillOpacity: detailed ? 0 : 0.18,
        strokeColor: '#F4C542',
        strokeOpacity: detailed ? 0.85 : 1,
        strokeWeight: detailed ? 2 : 4,
        // Never steals a click: at detailed zoom the parcels underneath are the interaction, and
        // zoomed out the badge is.
        clickable: false,
        zIndex: 1,
      }}
    />
  );

  // Zoomed far out: the frame, a pulsing badge and nothing else. The plan image and 16 sub-pixel
  // polygons are not drawn, because at this scale they are a smudge rather than information.
  if (!detailed) {
    return (
      <>
        {locator}
        <AdvancedMarker
          position={{ lat: LOT_PLAN_ANCHOR.lat, lng: LOT_PLAN_ANCHOR.lng }}
          title="Malolos Heights Estate — click to zoom in"
          zIndex={500}
          content={buildEstateBadge(renderable.length, true)}
          onClick={() => onZoomToEstate?.()}
        />
      </>
    );
  }

  return (
    <>
      {locator}
      {/* The estate's name, only until you have zoomed in on it (src/lib/sitePlanZoom.ts): close in,
          the caption covers the parcels it is naming. Non-interactive and deliberately understated. */}
      {showsEstateLabel(zoom) && (
        <AdvancedMarker
          position={ESTATE_LOCATOR_CENTRE}
          title="Malolos Heights Estate"
          zIndex={400}
          content={buildEstateLabel()}
        />
      )}
      {renderable.map((lot) => {
        const style = STATUS_STYLE[lot.status] ?? STATUS_STYLE['not-available'];
        const isSelected = lot.id === selectedLotId;
        return (
          <Polygon
            key={lot.id}
            path={shapeToLatLngPath(lot.shape, LOT_PLAN_BOUNDS)}
            options={{
              fillColor: style.fill,
              fillOpacity: isSelected ? 0.92 : 0.8,
              strokeColor: style.stroke,
              strokeOpacity: 1,
              strokeWeight: isSelected ? 6 : 4,
              clickable: true,
              zIndex: isSelected ? 20 : 10,
            }}
            onClick={() => onSelectLot?.(isSelected ? null : lot)}
          />
        );
      })}
    </>
  );
}
