'use client';
import { resolvePropertyImage } from '@/lib/propertyImages';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { GoogleMap } from '@react-google-maps/api';
import type { Property } from './data/mockData';
import { Card, CardContent } from './ui/card';
import { Button } from './ui/button';
import { Badge } from './ui/badge';
import { AdvancedMarker } from './ui/advanced-marker';
import { propertyStatusHue, STATUS_LEGEND } from '@/lib/statusColors';
import { PropertyStatus } from '@/components/PropertyStatus';
import { SitePlanOverlay } from './SitePlanOverlay';
import { AmenityMarkers } from './AmenityMarkers';
import { LotDetailPanel } from './LotDetailPanel';
import { LotMapView } from './LotMapView';
import { AMENITIES, type Amenity } from '@/lib/amenities';
import { LOT_PLAN_BOUNDS, LOT_PLAN_ESTATE_BOUNDS } from '@/lib/lotPlanGeoref';
import { centroid, toLatLng } from '@/lib/lotGeometry';
import type { Lot } from '@/lib/lots';
import { MapPin, Building2, Eye, ZoomIn, ZoomOut, Maximize2, Layers, Crosshair } from 'lucide-react';
import { ImageWithFallback } from './figma/ImageWithFallback';
import {
  GOOGLE_MAPS_API_KEY,
  GOOGLE_MAPS_MAP_ID,
  MALOLOS_HEIGHTS_CENTER,
  MALOLOS_HEIGHTS_ZOOM,
  usePhilviewGoogleMapsLoader,
} from '@/lib/googleMapsLoader';
import { formatPropertyPrice } from '@/lib/propertyPricing';
import { TAKEN_LISTING_NOTICE } from '@/lib/listingAccess';
import { isStatusShown, MAP_STATUS_FILTERS, type MapStatus } from '@/lib/mapStatusFilter';
import { FullscreenFrame } from './FullscreenFrame';
import { sanitizePropertyFeaturesAndTags } from '@/lib/propertyDetails';

interface PropertyMapViewProps {
  properties: Property[];
  onPropertySelect?: (property: Property) => void;
  selectedPropertyId?: string;
  /** Q87 N2: the parcel to open on (an Available Lots card's "Open site plan"). Read once, at mount. */
  initialLot?: Lot | null;
  /** One buyer per house: a house this returns true for shows its name and status only. Staff omit it. */
  isRestricted?: (property: Property) => boolean;
  /** Staff controls rendered inside the selected parcel's panel (QF-5, the accountant's map). */
  lotExtra?: (lot: Lot) => React.ReactNode;
  /** Team QA 2026-10-30, the accountant's map: a house on a lot shows as that lot's outline, not a pin. */
  hideLinkedPins?: boolean;
}

// Every Philview map opens on Malolos Heights Estate — the one subdivision this deployment
// covers. Definition, provenance and the Android mirror live in `googleMapsLoader.ts`.
const DEFAULT_CENTER = MALOLOS_HEIGHTS_CENTER;
/**
 * The zoom the estate view opens at.
 *
 * Fitting the estate bounds alone picks 17, which frames the subdivision beautifully and shows none
 * of its surroundings. 16 keeps the plan fully legible and the estate dominant while the nearest
 * establishments (0.38-0.8 km) are on screen rather than just past the edge.
 */
const ESTATE_FRAMING_ZOOM = 16;
const DEFAULT_ZOOM = MALOLOS_HEIGHTS_ZOOM;
const MAP_CONTAINER_STYLE: React.CSSProperties = { width: '100%', height: '100%' };

const hasValidCoordinates = (property: Property) =>
  Number.isFinite(property.coordinates?.lat) &&
  Number.isFinite(property.coordinates?.lng) &&
  !(Math.abs(property.coordinates.lat) < 0.0001 && Math.abs(property.coordinates.lng) < 0.0001);

export function PropertyMapView({ properties, onPropertySelect, selectedPropertyId, initialLot = null, isRestricted, lotExtra, hideLinkedPins = false }: PropertyMapViewProps) {
  const [selectedProperty, setSelectedProperty] = useState<Property | null>(null);
  const [linkedPropertyIds, setLinkedPropertyIds] = useState<ReadonlySet<string>>(new Set());
  const mapRef = useRef<google.maps.Map | null>(null);

  const { isLoaded, loadError } = usePhilviewGoogleMapsLoader();
  // The subdivision plan drawn on the map (C34 / Approach C). Satellite is the default base map
  // here rather than roadmap: the plan's whole point is showing a buyer which parcel is which on
  // the actual ground, and a road map underneath shows almost nothing of a subdivision this size.
  const [selectedLot, setSelectedLot] = useState<Lot | null>(initialLot);
  const [showSitePlan, setShowSitePlan] = useState(true);
  // PMDI's nearby establishments (see `src/lib/amenities.ts`). On by default: "what is around it"
  // is one of the first questions a buyer asks, and before this the map answered it only with
  // whatever Google happened to label.
  const [showAmenities, setShowAmenities] = useState(true);
  const [selectedAmenity, setSelectedAmenity] = useState<Amenity | null>(null);
  // Zoom has to live in React state, not just on the map: the site plan collapses to a badge below
  // `ESTATE_DETAIL_MIN_ZOOM` and the amenity pills hide below `AMENITY_MIN_ZOOM`, and neither can
  // react to a value that only exists inside the Google Maps instance.
  const [zoom, setZoom] = useState<number>(DEFAULT_ZOOM);
  // Team QA 2026-10-26: filter pins and parcels by status, and switch to the flat 2D plan.
  const [shownStatuses, setShownStatuses] = useState<ReadonlySet<MapStatus>>(() => new Set(MAP_STATUS_FILTERS));
  const [flatPlan, setFlatPlan] = useState(false);
  const toggleStatus = (status: MapStatus) =>
    setShownStatuses((current) => {
      const next = new Set(current);
      if (next.has(status)) next.delete(status);
      else next.add(status);
      return next;
    });

  const mapProperties = useMemo(
    () => properties.filter((property) => hasValidCoordinates(property) && isStatusShown(property.status, shownStatuses)),
    [properties, shownStatuses]
  );

  // Q54: these three hues used to be the BRAND palette (navy / gold / grey), which carries no
  // meaning about availability -- so blue pins sat on top of green "available" parcels on this very
  // map, each with its own legend. Now shared with the lot layer via `statusColors.ts`.
  const statusColor = propertyStatusHue;

  const formatPrice = formatPropertyPrice;

  /**
   * Frame the estate. **Deliberately independent of `showSitePlan`.**
   *
   * `showSitePlan` used to be in this callback's dependency array, which made pressing
   * "Hide site plan" re-run the fit — and with the plan off it fell through to fitting the property
   * pins, which carry placeholder coordinates in Makati, Pasay and Pasig, so the map jumped out to
   * a regional view of half of Luzon. The button's whole purpose is letting a buyer lift the drawing
   * to compare it against what is actually built, and teleporting them off the estate defeats it.
   * **Hiding the plan now hides the plan and moves nothing** (Bench, 2026-09-13).
   *
   * The property-pin fit was removed rather than kept behind a condition: this deployment covers one
   * subdivision, so the estate is always the right subject, and a "fit" that could land on Makati was
   * only ever a leftover from the generic browse map. It is also why this function silently overrode
   * `DEFAULT_CENTER`/`DEFAULT_ZOOM` from commit 56e88b5 ("open every map on Malolos Heights Estate,
   * not Manila") — the constants were right, but `onMapLoad` called this straight afterwards.
   */
  const fitMapToEstate = useCallback(() => {
    const map = mapRef.current;
    if (!map) return;
    if (typeof window === 'undefined' || !window.google?.maps) {
      map.setCenter(DEFAULT_CENTER);
      map.setZoom(DEFAULT_ZOOM);
      return;
    }
    // **Deterministic centre + zoom, deliberately NOT `fitBounds`.**
    //
    // `fitBounds` is asynchronous: it settles on a zoom some time after it returns, so reading
    // `getZoom()` straight afterwards to clamp the result silently does nothing — which is exactly
    // what happened when this first tried to cap the framing. It also picks an integer zoom of its
    // own, landing on 17, where the viewport is barely wider than the estate and EVERY nearby
    // establishment (the closest is 380 m out) sits just off screen. The pins were rendering
    // correctly the whole time and were simply never in frame, which reads as "the amenities are
    // broken". The estate is a fixed 360 m and never changes size, so a fixed zoom is both simpler
    // and exactly reproducible.
    map.setCenter({
      lat: (LOT_PLAN_ESTATE_BOUNDS.north + LOT_PLAN_ESTATE_BOUNDS.south) / 2,
      lng: (LOT_PLAN_ESTATE_BOUNDS.east + LOT_PLAN_ESTATE_BOUNDS.west) / 2,
    });
    map.setZoom(ESTATE_FRAMING_ZOOM);
  }, []);

  useEffect(() => {
    if (!isLoaded || !mapRef.current) return;
    fitMapToEstate();
  }, [fitMapToEstate, isLoaded]);

  useEffect(() => {
    if (!isLoaded || !mapRef.current || !selectedPropertyId) return;
    const target = mapProperties.find((property) => property.id === selectedPropertyId);
    if (!target) return;
    mapRef.current.panTo(target.coordinates);
    const currentZoom = mapRef.current.getZoom() ?? DEFAULT_ZOOM;
    if (currentZoom < 14) {
      mapRef.current.setZoom(14);
    }
  }, [isLoaded, mapProperties, selectedPropertyId]);

  const onMapLoad = useCallback(
    (map: google.maps.Map) => {
      mapRef.current = map;
      fitMapToEstate();
      // Q87 N2: opened from a lot card, so centre on that parcel, closer than the estate framing.
      if (initialLot && initialLot.shape.points.length >= 3) {
        map.setCenter(toLatLng(centroid(initialLot.shape), LOT_PLAN_BOUNDS));
        map.setZoom(ESTATE_FRAMING_ZOOM + 2);
      }
    },
    [fitMapToEstate, initialLot]
  );

  // Q87 N11: the listing popup is a modal over the map, so Escape closes it.
  useEffect(() => {
    if (!selectedProperty) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setSelectedProperty(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectedProperty]);

  const handleZoomIn = () => {
    const map = mapRef.current;
    if (!map) return;
    const currentZoom = map.getZoom() ?? DEFAULT_ZOOM;
    map.setZoom(Math.min(currentZoom + 1, 20));
  };

  const handleZoomOut = () => {
    const map = mapRef.current;
    if (!map) return;
    const currentZoom = map.getZoom() ?? DEFAULT_ZOOM;
    map.setZoom(Math.max(currentZoom - 1, 4));
  };

  const handleReset = () => {
    fitMapToEstate();
  };

  const buildMarkerContent = (property: Property, isSelected: boolean): HTMLElement => {
    const el = document.createElement('div');
    const size = isSelected ? 20 : 16;
    el.style.width = `${size}px`;
    el.style.height = `${size}px`;
    el.style.borderRadius = '9999px';
    el.style.background = statusColor(property.status);
    el.style.border = `${isSelected ? 3 : 2}px solid #ffffff`;
    el.style.boxShadow = '0 1px 4px rgba(0,0,0,0.4)';
    el.style.cursor = 'pointer';
    el.title = `${property.name} (${property.status})`;
    return el;
  };

  // **The flat site plan is this view's fallback, not a separate tab.** It used to be the third
  // view mode on `/properties`; the spec's step 7 merged the two so a buyer has one place to look.
  // Keeping `LotMapView` mounted here rather than deleting it is the deliberate half of that
  // decision: the georeferenced plan needs a Maps API key, a Map ID and network tiles (production ran
  // on the `DEMO_MAP_ID` fallback until 2026-09-30, when a real Map ID went into apphosting.yaml).
  // The flat plan needs none of the three. Deleting it outright would have made a key
  // or quota problem take the entire lot map down with it — every parcel, every status, on the one
  // surface a prospective buyer uses before they ever sign up.
  //
  // Both failure paths land here, because both are "the map cannot draw": no key configured at
  // all, and the Maps JS failing to load with a key present.
  if (!GOOGLE_MAPS_API_KEY || loadError) {
    return (
      <div className="w-full space-y-3">
        <p
          role="status"
          className="rounded-surface border border-border bg-muted px-4 py-3 text-sm text-muted-foreground"
        >
          The interactive map is unavailable right now, so the estate site plan is shown instead.
          Parcel availability below is live.
        </p>
        <LotMapView hideTakenDetails={!!isRestricted} lotExtra={lotExtra} />
      </div>
    );
  }

  return (
    // Team QA 2026-10-26: the whole view (filter bar + map or flat plan) can go full screen.
    <FullscreenFrame label="the estate map" className="w-full space-y-2 data-[full=true]:overflow-auto data-[full=true]:p-3">
      <div className="flex flex-wrap items-center gap-2 pr-12" role="group" aria-label="Map filters">
        {STATUS_LEGEND.filter(({ status }) => (MAP_STATUS_FILTERS as readonly string[]).includes(status)).map(({ status, hue }) => {
          const shown = shownStatuses.has(status as MapStatus);
          return (
            <Button
              key={status}
              size="sm"
              variant={shown ? 'inverse' : 'secondary'}
              aria-pressed={shown}
              onClick={() => toggleStatus(status as MapStatus)}
            >
              <span className="mr-2 inline-block h-3 w-3 rounded-full border border-white" style={{ background: hue }} aria-hidden="true" />
              {status}
            </Button>
          );
        })}
        <Button size="sm" variant={flatPlan ? 'inverse' : 'secondary'} aria-pressed={flatPlan} onClick={() => setFlatPlan((flat) => !flat)}>
          <Layers className="mr-2 h-4 w-4" />
          2D plan
        </Button>
      </div>
      {flatPlan ? (
        <LotMapView hideTakenDetails={!!isRestricted} visibleStatuses={shownStatuses} lotExtra={lotExtra} />
      ) : (
    // `border-[#D9D9D9]` -> `border-border`: the estate map's own frame, hardcoded so the
    // one-token rules-go-navy change could not reach it. Matches `LotMapView`, which this
    // falls back to when Maps cannot draw.
    <div data-property-map="" className="relative isolate h-[min(70vh,600px)] min-h-[360px] w-full overflow-hidden rounded-surface border-2 border-border bg-muted shadow-lg sm:min-h-[420px] group-data-[full=true]:h-[calc(100dvh-5rem)]">
      {!isLoaded ? (
        <div className="absolute inset-0 flex items-center justify-center bg-card/80 text-sm text-foreground z-20">
          Loading map...
        </div>
      ) : null}

      {isLoaded ? (
        <GoogleMap
          mapContainerStyle={MAP_CONTAINER_STYLE}
          center={DEFAULT_CENTER}
          zoom={DEFAULT_ZOOM}
          onLoad={onMapLoad}
          onUnmount={() => {
            mapRef.current = null;
          }}
          onZoomChanged={() => {
            const next = mapRef.current?.getZoom();
            if (typeof next === 'number') setZoom(next);
          }}
          onClick={() => {
            setSelectedProperty(null);
            setSelectedLot(null);
            setSelectedAmenity(null);
          }}
          options={{
            mapId: GOOGLE_MAPS_MAP_ID,
            fullscreenControl: false,
            mapTypeControl: false,
            streetViewControl: false,
            clickableIcons: false,
            gestureHandling: 'greedy',
            mapTypeId: 'hybrid',
          }}
        >
          <SitePlanOverlay
            showPlan={showSitePlan}
            visibleStatuses={shownStatuses}
            zoom={zoom}
            onZoomToEstate={fitMapToEstate}
            selectedLotId={selectedLot?.id ?? null}
            onLotsLoaded={(lots) => setLinkedPropertyIds(new Set(lots.flatMap((lot) => (lot.propertyId ? [lot.propertyId] : []))))}
            onSelectLot={(lot) => {
              setSelectedLot(lot);
              // A lot and a property cannot both be selected: they open the same panel area and
              // one would hide the other.
              if (lot) setSelectedProperty(null);
            }}
          />
          {showAmenities ? (
            <AmenityMarkers
              zoom={zoom}
              selectedName={selectedAmenity?.name ?? null}
              onSelect={setSelectedAmenity}
            />
          ) : null}
          {mapProperties.filter((property) => !hideLinkedPins || !linkedPropertyIds.has(property.id)).map((property) => {
            const isSelected =
              property.id === selectedPropertyId || property.id === selectedProperty?.id;
            return (
              <AdvancedMarker
                key={property.id}
                position={property.coordinates}
                title={`${property.name} (${property.status})`}
                zIndex={isSelected ? 200 : 100}
                content={buildMarkerContent(property, isSelected)}
                onClick={() => setSelectedProperty(property)}
              />
            );
          })}
        </GoogleMap>
      ) : null}

      {/* `shadow` -> `shadow-sm` below: the bare utility is a deprecated v3 alias that reads
          NO theme key, so the shadow-scale override in globals.css cannot reach it. This was
          its only site, and left alone it would have kept a blur while every other floating
          control over the map got a rule. Confirmed in the generated stylesheet, not assumed. */}
      {isLoaded && mapProperties.length === 0 ? (
        <div className="absolute top-4 left-1/2 z-30 -translate-x-1/2 rounded-control border bg-card/95 px-4 py-2 text-xs text-foreground">
          No properties with map coordinates yet.
        </div>
      ) : null}

      {/* Site-plan toggle. The plan is on by default -- it is the reason this view exists -- but a
          buyer comparing the drawing against what is actually built needs to be able to lift it. */}
      {isLoaded ? (
        <div className="absolute top-3 left-3 sm:top-4 sm:left-4 z-[1000] flex flex-col items-start gap-2">
          {/* **Both toggles state their own on/off in the styling, not just in the label.**
              Bench, 2026-09-14: "when site plan button is untoggled it cannot be seen. so all
              untoggled buttons in the map view seems invisible." That was literally true on
              Android, where an unselected `FilterChip` is a transparent container with a hairline
              outline and simply disappears over satellite imagery. Here the button was always
              white, so it was legible — but nothing except the verb in the label said whether the
              layer was on, which is the same complaint one step milder. On = filled navy; off =
              solid white with a defined border, never transparent. */}
          <Button
            size="sm"
            variant={showSitePlan ? 'inverse' : 'secondary'}
            onClick={() => setShowSitePlan((shown) => !shown)}
            aria-pressed={showSitePlan}
          >
            <Layers className="mr-2 h-4 w-4" />
            {showSitePlan ? 'Hide site plan' : 'Show site plan'}
          </Button>
          <Button
            size="sm"
            variant={showAmenities ? 'inverse' : 'secondary'}
            onClick={() => {
              setShowAmenities((shown) => !shown);
              setSelectedAmenity(null);
            }}
            aria-pressed={showAmenities}
          >
            <MapPin className="mr-2 h-4 w-4" />
            {showAmenities ? `Hide nearby (${AMENITIES.length})` : `Show nearby (${AMENITIES.length})`}
          </Button>
        </div>
      ) : null}

      {selectedAmenity ? (
        <div className="absolute bottom-3 right-3 z-[1000] max-w-[min(280px,70vw)] rounded-surface border border-border bg-card p-3 text-card-foreground shadow-lg sm:bottom-4 sm:right-4">
          <p className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
            {selectedAmenity.category}
          </p>
          <h4 className="mt-0.5 text-sm font-semibold">{selectedAmenity.name}</h4>
          <p className="mt-1 text-xs text-muted-foreground">
            {selectedAmenity.distanceKm} km from Malolos Heights Estate
          </p>
        </div>
      ) : null}

      {/* Zoom Controls — with Centre sitting directly on top of them.

          Bench, 2026-09-14: "the center button cannot be seen so much. So make it visible and put
          it on top of plus and minus buttons in the map UI." It used to be the middle item in the
          top-LEFT layer stack, wedged between two toggles that both change what is drawn — so the
          one control that moves the *camera* was filed with the ones that change the *content*,
          and it read as a third layer switch. It belongs with zoom, which is the other camera
          control, and it is styled as the primary action of that group because it is the one a lost
          buyer needs. */}
      <div className="absolute top-3 right-3 sm:top-4 sm:right-4 flex flex-col gap-2 z-[1000]">
        <Button
          size="sm"
          variant="inverse"
          onClick={fitMapToEstate}
          disabled={!isLoaded}
          title="Centre on Malolos Heights"
        >
          <Crosshair className="mr-2 h-4 w-4" />
          Centre
        </Button>
        <Button
          size="sm"
          variant="secondary"
          onClick={handleZoomIn}
          disabled={!isLoaded}
          aria-label="Zoom in"
        >
          <ZoomIn className="h-4 w-4" aria-hidden="true" />
        </Button>
        <Button
          size="sm"
          variant="secondary"
          onClick={handleZoomOut}
          disabled={!isLoaded}
          aria-label="Zoom out"
        >
          <ZoomOut className="h-4 w-4" aria-hidden="true" />
        </Button>
        <Button
          size="sm"
          variant="secondary"
          onClick={handleReset}
          disabled={!isLoaded}
          aria-label="Reset view"
        >
          <Maximize2 className="h-4 w-4" aria-hidden="true" />
        </Button>
      </div>

      {/* Selected parcel. **The map tracked `selectedLot` and never rendered it** -- tapping a
          parcel on the georeferenced plan selected it and showed nothing at all, while the flat
          `LotMapView` and Android both showed a panel. Same component as the flat plan uses, so
          the wording, the rate fallback and the enquire rule cannot drift between the two. */}
      {selectedLot && !selectedProperty ? (
        <div className="absolute bottom-3 left-3 right-3 z-[1500] sm:left-auto sm:right-4 sm:w-96">
          <LotDetailPanel
            lot={selectedLot}
            onClose={() => setSelectedLot(null)}
            hideTakenDetails={!!isRestricted}
            linkedProperty={
              selectedLot.propertyId
                ? properties
                    .filter((property) => property.id === selectedLot.propertyId)
                    .map((property) => ({ id: property.id, name: property.name }))[0] ?? null
                : null
            }
            onOpenProperty={(propertyId) => {
              const target = properties.find((property) => property.id === propertyId);
              if (target) {
                setSelectedLot(null);
                setSelectedProperty(target);
                onPropertySelect?.(target);
              }
            }}
         >
            {lotExtra?.(selectedLot)}
          </LotDetailPanel>
        </div>
      ) : null}

      {/* Property Details Popup */}
      {selectedProperty && (
        <div className="absolute inset-0 bg-black/50 flex items-center justify-center z-[2000] p-4">
          <Card className="max-w-md w-full max-h-[80vh] overflow-y-auto">
            <CardContent className="p-0">
              <button
                onClick={() => {
            setSelectedProperty(null);
            setSelectedLot(null);
          }}
                type="button"
                aria-label="Close property details"
                className="absolute top-2 right-2 z-10 rounded-pill bg-card p-2 text-card-foreground shadow-lg hover:bg-accent"
              >
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2}
                    d="M6 18L18 6M6 6l12 12"
                  />
                </svg>
              </button>

              <div className="relative h-48">
                <ImageWithFallback
                  src={resolvePropertyImage(selectedProperty.type, selectedProperty.image, selectedProperty.images)}
                  alt={selectedProperty.name}
                  className="h-full w-full rounded-t-[var(--radius-surface)] object-cover"
                />
                {/* Was `variant={getStatusBadgeVariant(...)}` -- a shadcn variant switch giving
                    Available the BRAND NAVY, Reserved gold and Sold a bare outline, i.e. a
                    decorative palette where a semantic one was needed, three lines from the
                    `propertyStatusHue` import that fixed exactly that mistake for the pins.
                    A buyer could click a green pin and read a navy badge for the same property. */}
                <PropertyStatus
                  status={selectedProperty.status}
                  plaque
                  className="absolute top-2 left-2"
                />
              </div>

              <div className="p-6 space-y-4">
                <h3 className="font-bold text-2xl text-card-foreground">{selectedProperty.name}</h3>

                {isRestricted?.(selectedProperty) ? (
                  <p className="text-muted-foreground">{TAKEN_LISTING_NOTICE}</p>
                ) : (<>
                <div className="flex items-center text-muted-foreground">
                  <MapPin className="h-4 w-4 mr-2" />
                  {selectedProperty.location}
                </div>

                <div className="flex items-center text-muted-foreground">
                  <Building2 className="h-4 w-4 mr-2" />
                  {selectedProperty.type}
                </div>

                <p className="text-muted-foreground">{selectedProperty.description}</p>

                <div className="figure flex items-center text-3xl font-bold text-primary-ink pt-2">
                  {formatPrice(selectedProperty)}
                </div>

                <div className="flex flex-wrap gap-2 pt-2">
                  {sanitizePropertyFeaturesAndTags(selectedProperty).features.map((feature, index) => (
                    <Badge key={index} variant="outline">
                      {feature}
                    </Badge>
                  ))}
                </div>

                {onPropertySelect && (
                  <Button
                    onClick={() => {
                      onPropertySelect(selectedProperty);
                      setSelectedProperty(null);
                    }}
                  >
                    <Eye className="h-4 w-4 mr-2" />
                    {selectedProperty.modelUrl ?? selectedProperty.glbUrl ?? selectedProperty.arModelUrl ? 'Details & 3D' : 'View Details'}
                  </Button>
                )}
                </>)}
              </div>
            </CardContent>
          </Card>
        </div>
      )}
    </div>
      )}
    </FullscreenFrame>
  );
}
