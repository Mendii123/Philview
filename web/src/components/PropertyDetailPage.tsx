'use client';
import React, { useEffect, useState } from 'react';
import { Button } from './ui/button';
import { Badge } from './ui/badge';
import { Card, CardContent } from './ui/card';
import { ImageWithFallback } from './figma/ImageWithFallback';
import { fetchProperties, normalizeStorageUrl } from '@/lib/properties';
import type { PropertyRecord } from '@/lib/properties';
import { formatPropertyPrice } from '@/lib/propertyPricing';
import { sanitizePropertyFeaturesAndTags } from '@/lib/propertyDetails';
import { toVideoEmbedUrl } from '@/lib/videoEmbed';
import { PropertyStatus } from '@/components/PropertyStatus';
import { TitleBlock } from '@/components/TitleBlock';
import { openPhilipChat } from '@/lib/philipChat';
import { pageTitle } from '@/lib/pageTitles';
import { getRouteInfo } from '@/lib/appRoutes';
import { selectPropertyModelUrl, storageObjectPathFromUrl, isProtectedModelPath } from '@/lib/modelPreview';
import { PropertyNotesPanel } from './PropertyNotesPanel';
import { ImageLightbox } from './ImageLightbox';
import {
  ArrowLeft, MapPin, BedDouble, Bath, Car, Ruler, Home, CalendarDays,
  Building2, ChevronLeft, ChevronRight, Play, CheckCircle, Tag, Images, Box,
} from 'lucide-react';
import { EmptyState } from './EmptyState';
import { FullscreenFrame } from './FullscreenFrame';
import { SAMPLE_DATA_NOTICE } from '@/lib/sampleDataNotice';
import { TAKEN_LISTING_NOTICE, isListingRestricted } from '@/lib/listingAccess';
import { LoanCalculator } from './LoanCalculator';

interface PropertyDetailPageProps {
  propertyId: string;
  onNavigate: (page: string) => void;
  /**
   * Whether a signed-in customer's Philip widget is actually mounted (`AppShell` only renders
   * `<Chatbot>` for `role === "client"`). Gates the "Inquire" button below: a client's inquiry goes
   * to Philip first (B71 -- direct staff contact is meant to follow only when he can't help); an
   * anonymous or staff visitor has no chat widget to open, so they still go to the public Contact
   * form, which is the only path that makes sense for them.
   */
  isClient?: boolean;
  /**
   * Opens the booking form with this listing selected (Q87 H1). Used for a signed-in client only;
   * a visitor still goes to `appointments`, which sends them to sign in.
   */
  onScheduleViewing?: (propertyId: string) => void;
  /**
   * Whether to show the customer CTA footer (Schedule Viewing / Inquire). Defaults to `true` so
   * every existing caller (anonymous visitors, clients) is unaffected. A staff viewer passes
   * `false` -- they don't inquire to themselves -- via the same `staffUserId`-bearing branch in
   * `AppShell.tsx` that decides `isClient`.
   */
  showCustomerActions?: boolean;
  /**
   * The signed-in staff member's uid, present only when a non-client role reaches this page.
   * Gates the private per-staff notes panel (3e) -- a customer never sees it, and it is scoped to
   * whichever staff member is viewing, not shared.
   */
  staffUserId?: string;
  /**
   * Whether any account is signed in, of any role.
   *
   * Decides which 3D model this page serves: anonymous visitors get the reduced public preview,
   * signed-in viewers get the full one. Deliberately NOT derived from `isClient`/`staffUserId` --
   * both are role questions, and this is an "is there an account at all" question, which is the
   * line the model reduction is drawn on.
   */
  isSignedIn?: boolean;
}

function StatusBadge({ status }: { status: PropertyRecord['status'] }) {
  // Was a local `styles` map in emerald/amber/red -- a third convention for one property's
  // status, against `statusColors.ts`'s green/yellow/red and `PropertyCard`'s own fourth.
  // Q54's second half unified the COLOUR; 2026-09-15 dropped the CONTAINER as well. There is no
  // box here at all now -- the tinted pill it used to wear is the shadcn default badge, which
  // reads as generated wherever it appears. See `PropertyStatus` for the full reasoning.
  // `plaque` (Q87 H6): this sits over the hero photograph, where the label's navy ink was nearly
  // invisible in light mode. The plaque is the mark's own ground, as on the map popup.
  return <PropertyStatus status={status} plaque className="font-medium" />;
}

export function PropertyDetailPage({
  propertyId,
  onNavigate,
  isClient,
  onScheduleViewing,
  showCustomerActions = true,
  staffUserId,
  isSignedIn = false,
}: PropertyDetailPageProps) {
  const [property, setProperty] = useState<PropertyRecord | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<'overview' | 'gallery' | '3d' | 'location'>('overview');
  const [galleryIndex, setGalleryIndex] = useState(0);
  /** The photo open in the lightbox, or null. While it is open the hero stops auto-advancing. */
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);
  const [modelError, setModelError] = useState(false);
  // The model URL whose <model-viewer> has fired `load`; anything else shows the loading plate.
  const [loadedModelUrl, setLoadedModelUrl] = useState<string | null>(null);
  const modelViewerRef = React.useRef<HTMLElement | null>(null);

  useEffect(() => {
    let mounted = true;
    fetchProperties()
      .then((props) => {
        if (!mounted) return;
        const found = props.find((p) => p.id === propertyId) ?? null;
        setProperty(found);
      })
      .catch(() => { if (mounted) setProperty(null); })
      .finally(() => { if (mounted) setIsLoading(false); });
    return () => { mounted = false; };
  }, [propertyId]);

  // One buyer per house: a customer sees a taken house in full only if they hold it. Null while a
  // signed-in customer's holdings load, so the full listing never flashes first.
  const [heldIds, setHeldIds] = useState<Set<string> | null>(isClient ? null : new Set());
  useEffect(() => {
    if (!isClient) { setHeldIds(new Set()); return; }
    let mounted = true;
    // Imported on use, like the token read below: financial.ts stays out of this public chunk.
    Promise.all([import('@/lib/firebaseClient'), import('@/lib/financial')])
      .then(([{ auth }, { loadHeldPropertyIds }]) => {
        const uid = auth.currentUser?.uid;
        return uid ? loadHeldPropertyIds(uid) : new Set<string>();
      })
      .then((ids) => { if (mounted) setHeldIds(ids); })
      .catch(() => { if (mounted) setHeldIds(new Set()); });
    return () => { mounted = false; };
  }, [isClient]);

  useEffect(() => {
    if (property?.name) {
      document.title = pageTitle(getRouteInfo(`/properties/${propertyId}`), { propertyName: property.name });
    }
  }, [property?.name, propertyId]);

  const allImages = React.useMemo(() => {
    if (!property) return [];
    const list = [property.image];
    if (property.images) {
      for (const img of property.images) {
        if (img && !list.includes(img)) list.push(img);
      }
    }
    return list.filter(Boolean);
  }, [property]);

  // B72: auto-advance the hero, same 4s cadence as Android's HorizontalPager so a property looks
  // the same on both platforms. A single-photo property (almost every one today, since the edit
  // form had no gallery upload until this same change) has nothing to advance through, so the
  // interval is skipped entirely rather than firing a no-op every 4s.
  useEffect(() => {
    if (allImages.length <= 1 || lightboxIndex !== null) return;
    const timer = setInterval(() => {
      setGalleryIndex((i) => (i + 1) % allImages.length);
    }, 4000);
    return () => clearInterval(timer);
  }, [allImages.length, lightboxIndex]);

  /**
   * Which model this viewer gets, and whether it is the reduced one.
   *
   * **An anonymous visitor is served the preview whenever one exists.** Before 2026-09-21 this page
   * handed every logged-out visitor the full-fidelity `ar/whole.glb` -- 1.5 MB of production asset
   * -- the moment they clicked the 3D tab. The choice itself lives in `src/lib/modelPreview.ts`
   * rather than here, because it is the kind of rule that must be unit-testable and this component
   * cannot be: importing it pulls in the Firebase client, and the suite runs with no DOM.
   *
   * **Read that module's header before assuming this secures anything.** The full model is still
   * reachable by direct URL until the Storage rule and the download tokens are both dealt with.
   */
  const selectedModel = React.useMemo(() => {
    if (!property) return null;
    return selectPropertyModelUrl({
      previewModelUrl: normalizeStorageUrl(property.previewModelUrl ?? ''),
      fullModelUrl: normalizeStorageUrl(
        property.modelUrl ?? property.glbUrl ?? property.arModelUrl ?? ''
      ),
      isSignedIn,
    });
  }, [property, isSignedIn]);

  /**
   * B87 door 2, web half: fetch the real model through the AUTHENTICATED proxy mode, so the
   * page stops depending on the download token that is published in the public
   * `properties/{id}` document. The path is parsed out of the existing URL and the token
   * thrown away, which means this needs no data migration -- when the token is finally
   * rotated out, nothing here changes.
   *
   * **It has to become a blob URL.** `<model-viewer>` issues a plain GET for its `src` and
   * cannot send an Authorization header, and putting the ID token in the query string would
   * write a live credential into every access log.
   *
   * **Gated on the 3D tab being open**, because the alternative is downloading up to 15 MB for
   * every visitor who never clicks it. And it deliberately falls back to the `?url=` form on
   * any failure rather than showing nothing: while the token is still in the document that
   * fallback works, so a 401 here degrades to the old behaviour instead of breaking the tab.
   */
  const [authedModelUrl, setAuthedModelUrl] = useState('');
  const [authedModelPending, setAuthedModelPending] = useState(false);

  useEffect(() => {
    const raw = selectedModel && !selectedModel.isPreview ? selectedModel.url : '';
    const objectPath = storageObjectPathFromUrl(raw);
    if (!isSignedIn || activeTab !== '3d' || !objectPath || !isProtectedModelPath(objectPath)) {
      setAuthedModelUrl('');
      setAuthedModelPending(false);
      return;
    }

    let cancelled = false;
    let created = '';
    setAuthedModelPending(true);

    (async () => {
      try {
        const { auth } = await import('@/lib/firebaseClient');
        const token = await auth.currentUser?.getIdToken();
        if (!token || cancelled) return;
        const res = await fetch(`/api/glb-proxy?path=${encodeURIComponent(objectPath)}`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (!res.ok || cancelled) return;
        const blob = await res.blob();
        if (cancelled) return;
        created = URL.createObjectURL(blob);
        setAuthedModelUrl(created);
      } catch {
        // Falls through to the `?url=` form below -- see the note above.
      } finally {
        if (!cancelled) setAuthedModelPending(false);
      }
    })();

    return () => {
      cancelled = true;
      if (created) URL.revokeObjectURL(created);
    };
  }, [selectedModel, isSignedIn, activeTab]);

  const resolvedModelUrl = React.useMemo(() => {
    if (authedModelUrl) return authedModelUrl;
    // Hold rather than fall back while the authenticated fetch is in flight. Handing over the
    // `?url=` form here starts a second download of the same object -- up to 15 MB of it.
    if (authedModelPending) return '';
    const raw = selectedModel?.url ?? '';
    if (!raw) return '';
    const isFirebaseStorage =
      raw.includes('firebasestorage.googleapis.com') || raw.includes('storage.googleapis.com');
    return isFirebaseStorage ? `/api/glb-proxy?url=${encodeURIComponent(raw)}` : raw;
  }, [selectedModel, authedModelUrl, authedModelPending]);

  // Deliberately keyed on the SELECTED MODEL rather than on `resolvedModelUrl`: that url is
  // empty while the authenticated fetch is in flight, and gating the tab on it would make the
  // tab disappear under the click that opened it.
  const hasModel = !!selectedModel?.url && !modelError;

  useEffect(() => {
    const node = modelViewerRef.current;
    if (!node || activeTab !== '3d' || !property) return;
    const propId = property.id;
    const handleError = () => {
      setModelError(true);
      if (activeTab === '3d') setActiveTab('overview');
    };
    void propId;
    const handleLoad = () => setLoadedModelUrl(resolvedModelUrl);
    node.addEventListener('error', handleError);
    node.addEventListener('load', handleLoad);
    return () => {
      node.removeEventListener('error', handleError);
      node.removeEventListener('load', handleLoad);
    };
  }, [property, activeTab, resolvedModelUrl]);

  const tabs = [
    { id: 'overview', label: 'Overview' },
    { id: 'gallery', label: `Gallery (${allImages.length})` },
    ...(hasModel ? [{ id: '3d', label: '3D Model' }] : []),
    { id: 'location', label: 'Location' },
  ] as const;

  if (isLoading || (heldIds === null && property?.status !== 'Available')) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <div className="text-center space-y-3">
          <div className="mx-auto h-10 w-10 rounded-full border-4 border-primary border-t-transparent animate-spin" />
          <p className="text-muted-foreground text-sm">Loading property details…</p>
        </div>
      </div>
    );
  }

  if (!property) {
    return (
      <div className="flex-1 bg-surface-marketing">
        <section className="container mx-auto max-w-5xl px-4 py-20">
          <TitleBlock eyebrow="Listing" heading="Property not found">
            <p className="max-w-2xl text-muted-foreground">
              This listing is not on Philview. It may have been sold or removed, or the link may be mistyped.
            </p>
          </TitleBlock>
          <nav aria-label="Where to go next" className="mt-8 flex flex-wrap gap-3">
            <Button onClick={() => onNavigate('properties')}>
              <ArrowLeft className="h-4 w-4" aria-hidden="true" /> Browse Properties
            </Button>
            <Button variant="outline" onClick={() => onNavigate('contact')}>
              Contact Us
            </Button>
          </nav>
        </section>
      </div>
    );
  }

  if (!staffUserId && isListingRestricted(property, heldIds ?? new Set())) {
    return (
      <div className="flex-1 bg-surface-marketing">
        <section className="container mx-auto max-w-5xl px-4 py-12">
          <div className="relative mb-8 h-64 w-full overflow-hidden bg-muted sm:h-80">
            <ImageWithFallback src={property.image} alt={property.name} className="h-full w-full object-cover" />
          </div>
          <TitleBlock eyebrow="Listing" heading={property.name}>
            <StatusBadge status={property.status} />
            <p className="mt-4 max-w-2xl text-muted-foreground">{TAKEN_LISTING_NOTICE}</p>
          </TitleBlock>
          <nav aria-label="Where to go next" className="mt-8 flex flex-wrap gap-3">
            <Button onClick={() => onNavigate('properties')}>
              <ArrowLeft className="h-4 w-4" aria-hidden="true" /> Browse Properties
            </Button>
            <Button variant="outline" onClick={() => onNavigate('contact')}>
              Contact Us
            </Button>
          </nav>
        </section>
      </div>
    );
  }

  const formatPrice = formatPropertyPrice;
  // B71: a feature/tag that only restates a structured spec (e.g. "2 Bedrooms" beside a
  // bedrooms=3 spec bar) is dropped here -- the spec bar is always the source of truth, and tags
  // are also cross-deduped against features so the same amenity can't appear in both lists.
  const { features: displayFeatures, tags: displayTags } = sanitizePropertyFeaturesAndTags(property);
  const hasLocation = property.coordinates && (property.coordinates.lat !== 0 || property.coordinates.lng !== 0);
  const mapsEmbedUrl = hasLocation
    ? `https://maps.google.com/maps?q=${property.coordinates.lat},${property.coordinates.lng}&t=k&z=18&output=embed`
    : property.googleMapsUrl
      ? `${property.googleMapsUrl}&output=embed`
      : null;

  return (
    <div className="min-h-screen bg-background pb-24">
      {/* Back bar */}
      {/* Q87 L17: the bar spans the window, its contents sit on the page's own column. */}
      <div className="sticky top-16 z-30 bg-background/90 backdrop-blur border-b border-border">
        <div className="mx-auto flex max-w-5xl items-center gap-3 px-4 py-3">
          <Button variant="ghost" size="sm" onClick={() => onNavigate('properties')} className="gap-1.5 -ml-1">
            <ArrowLeft className="h-4 w-4" />
            <span className="hidden sm:inline">Back to Properties</span>
          </Button>
          <span className="text-muted-foreground">/</span>
          <span className="text-sm font-medium truncate max-w-[240px]">{property.name}</span>
        </div>
      </div>

      <ImageLightbox
        images={allImages}
        index={lightboxIndex}
        onIndexChange={setLightboxIndex}
        alt={property.name}
      />

      {/* Hero */}
      <div className="relative w-full h-72 sm:h-96 overflow-hidden bg-muted">
        <ImageWithFallback
          src={allImages[galleryIndex] ?? property.image}
          alt={property.name}
          className="w-full h-full object-cover"
        />
        {/* The shade doubles as the "enlarge" target: the arrows and the text overlay sit above it
            and keep their own clicks. */}
        <button
          type="button"
          aria-label={`View ${property.name} photo ${galleryIndex + 1} full screen`}
          onClick={() => setLightboxIndex(galleryIndex)}
          className="absolute inset-0 cursor-zoom-in bg-gradient-to-t from-black/70 via-black/20 to-transparent"
        />

        {/* Gallery navigation on hero */}
        {allImages.length > 1 && (
          <>
            <button
              aria-label="Previous photo"
                  onClick={() => setGalleryIndex((i) => (i - 1 + allImages.length) % allImages.length)}
              className="absolute left-3 top-12 sm:top-1/2 -translate-y-1/2 rounded-control border bg-card/95 p-2 text-foreground hover:bg-card transition"
            >
              <ChevronLeft className="h-5 w-5" aria-hidden="true" />
            </button>
            <button
              aria-label="Next photo"
                  onClick={() => setGalleryIndex((i) => (i + 1) % allImages.length)}
              className="absolute right-3 top-12 sm:top-1/2 -translate-y-1/2 rounded-control border bg-card/95 p-2 text-foreground hover:bg-card transition"
            >
              <ChevronRight className="h-5 w-5" aria-hidden="true" />
            </button>
            <div className="absolute top-3 sm:top-auto sm:bottom-20 left-1/2 -translate-x-1/2 flex gap-1.5">
              {allImages.map((_, i) => (
                <button
                  key={i}
                  type="button"
                  data-touch-exempt
                  aria-label={`Show photo ${i + 1} of ${allImages.length}`}
                  aria-current={i === galleryIndex ? 'true' : undefined}
                  onClick={() => setGalleryIndex(i)}
                  className={`h-1.5 rounded-full transition-all ${i === galleryIndex ? 'w-5 bg-white' : 'w-1.5 bg-white/50'}`}
                />
              ))}
            </div>
          </>
        )}

        {/* Hero text overlay */}
        <div className="absolute bottom-0 left-0 right-0 py-5 text-white">
          <div className="mx-auto flex max-w-5xl flex-col items-start gap-3 px-4 sm:flex-row sm:items-end">
            <div className="w-full min-w-0 sm:w-auto sm:flex-1">
              <p className="text-xs font-semibold uppercase tracking-widest text-white/70 mb-1">{property.type}</p>
              <h1 className="text-2xl sm:text-3xl font-bold leading-tight">{property.name}</h1>
              <div className="flex items-center gap-1.5 mt-1 text-white/80 text-sm">
                <MapPin className="h-3.5 w-3.5" />
                {property.location}
              </div>
            </div>
            <div className="flex w-full flex-wrap items-center justify-between gap-2 sm:w-auto sm:flex-col sm:items-end">
              <StatusBadge status={property.status} />
              <p className="figure text-2xl font-bold text-white">{formatPrice(property)}</p>
            </div>
          </div>
        </div>
      </div>

      {/* The price and specs on this page are sample figures (src/lib/sampleDataNotice.ts). Said here,
          directly under the price, as well as in the footer. */}
      <div className="border-b border-border bg-card">
        <p className="mx-auto max-w-5xl px-4 py-2 text-xs text-muted-foreground">{SAMPLE_DATA_NOTICE}</p>
      </div>

      {/* Quick specs bar */}
      {(property.bedrooms ?? property.bathrooms ?? property.floorArea ?? property.lotArea ?? property.parkingSlots) && (
        <div className="bg-card border-b border-border">
          {/* The structured specs -- the only place on the public site where a buyer compares
              one design's numbers against another's. These five are the *structured* fields, not
              the free-text `features` strings that `sanitizePropertyFeaturesAndTags()` strips
              spec-shaped entries out of (B71); drawing them in mono is part of making that
              distinction visible rather than only enforced. Units stay in the sans face: `sqm`
              is a label, and it reads as part of the muted caption beside it. */}
          <div className="max-w-5xl mx-auto px-4 py-3 flex flex-wrap gap-x-6 gap-y-2">
            {property.bedrooms !== undefined && (
              <div className="flex items-center gap-2 text-sm">
                <BedDouble className="h-4 w-4 text-primary-ink" />
                <span className="figure font-semibold">{property.bedrooms}</span>
                <span className="text-muted-foreground">Bedrooms</span>
              </div>
            )}
            {property.bathrooms !== undefined && (
              <div className="flex items-center gap-2 text-sm">
                <Bath className="h-4 w-4 text-primary-ink" />
                <span className="figure font-semibold">{property.bathrooms}</span>
                <span className="text-muted-foreground">Bathrooms</span>
              </div>
            )}
            {property.floorArea !== undefined && (
              <div className="flex items-center gap-2 text-sm">
                <Ruler className="h-4 w-4 text-primary-ink" />
                <span className="font-semibold">
                  <span className="figure">{property.floorArea}</span> sqm
                </span>
                <span className="text-muted-foreground">Floor Area</span>
              </div>
            )}
            {property.lotArea !== undefined && (
              <div className="flex items-center gap-2 text-sm">
                <Home className="h-4 w-4 text-primary-ink" />
                <span className="font-semibold">
                  <span className="figure">{property.lotArea}</span> sqm
                </span>
                <span className="text-muted-foreground">Lot Area</span>
              </div>
            )}
            {property.parkingSlots !== undefined && (
              <div className="flex items-center gap-2 text-sm">
                <Car className="h-4 w-4 text-primary-ink" />
                <span className="figure font-semibold">{property.parkingSlots}</span>
                <span className="text-muted-foreground">Parking</span>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Tabs */}
      <div className="max-w-5xl mx-auto px-4">
        {/*
          A hand-rolled tab strip, given the real WAI-ARIA tabs pattern (Q56, 2026-09-22).
          It was a plain row of <button>s inside a bordered <div>: no `tablist`, no `tab`, no
          `aria-selected`. A screen reader announced "button, 3D Model" with no set, no position
          and no selected state -- and `getByRole('tab')` matched nothing, which is why the E2E
          test that looked for the 3D tab sat inert and green instead of failing.

          Roving `tabIndex` and the arrow keys ship together deliberately: `tabIndex={-1}` on the
          unselected tabs without key handling would make them unreachable by keyboard entirely,
          which is worse than the bare buttons this replaces.
        */}
        <div
          role="tablist"
          aria-label="Property details"
          className="flex border-b border-border mt-4 gap-1 overflow-x-auto"
          onKeyDown={(e) => {
            if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft' && e.key !== 'Home' && e.key !== 'End') return;
            e.preventDefault();
            const i = tabs.findIndex((t) => t.id === activeTab);
            const next =
              e.key === 'Home' ? 0
              : e.key === 'End' ? tabs.length - 1
              : e.key === 'ArrowRight' ? (i + 1) % tabs.length
              : (i - 1 + tabs.length) % tabs.length;
            setActiveTab(tabs[next].id as typeof activeTab);
            document.getElementById(`property-tab-${tabs[next].id}`)?.focus();
          }}
        >
          {tabs.map((tab) => (
            <button
              key={tab.id}
              id={`property-tab-${tab.id}`}
              role="tab"
              aria-selected={activeTab === tab.id}
              aria-controls={`property-tabpanel-${tab.id}`}
              tabIndex={activeTab === tab.id ? 0 : -1}
              onClick={() => setActiveTab(tab.id as typeof activeTab)}
              className={`px-4 py-2.5 text-sm font-medium whitespace-nowrap border-b-2 transition-colors ${
                activeTab === tab.id
                  ? 'border-primary text-foreground'
                  : 'border-transparent text-muted-foreground hover:text-foreground'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* Tab content. One panel is rendered at a time, so the ids track `activeTab`. */}
        <div
          role="tabpanel"
          id={`property-tabpanel-${activeTab}`}
          aria-labelledby={`property-tab-${activeTab}`}
          tabIndex={0}
          className="py-6">
          {/* OVERVIEW */}
          {activeTab === 'overview' && (
            <div className="space-y-6">
              {/* Description */}
              <section>
                <h2 className="text-lg font-semibold mb-2">About this property</h2>
                <p className="text-muted-foreground leading-relaxed">{property.description || 'No description available.'}</p>
              </section>

              {/* Features */}
              {displayFeatures.length > 0 && (
                <section>
                  <h2 className="text-lg font-semibold mb-3">Features & Amenities</h2>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                    {displayFeatures.map((f, i) => (
                      <div key={i} className="flex items-center gap-2 rounded-control border border-border bg-muted/30 px-3 py-2 text-sm">
                        <CheckCircle className="h-4 w-4 text-primary-ink shrink-0" />
                        {f}
                      </div>
                    ))}
                  </div>
                </section>
              )}

              {/* Developer & Completion */}
              {(property.developer || property.completionYear) && (
                <section className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {property.developer && (
                    <Card>
                      <CardContent className="flex items-center gap-3 p-4">
                        <Building2 className="h-5 w-5 text-primary-ink shrink-0" />
                        <div>
                          <p className="text-xs text-muted-foreground">Developer</p>
                          <p className="font-semibold">{property.developer}</p>
                        </div>
                      </CardContent>
                    </Card>
                  )}
                  {property.completionYear && (
                    <Card>
                      <CardContent className="flex items-center gap-3 p-4">
                        <CalendarDays className="h-5 w-5 text-primary-ink shrink-0" />
                        <div>
                          <p className="text-xs text-muted-foreground">Completion Year</p>
                          <p className="font-semibold">{property.completionYear}</p>
                        </div>
                      </CardContent>
                    </Card>
                  )}
                </section>
              )}

              {/* Payment scheme */}
              {property.paymentScheme && (
                <section>
                  <h2 className="text-lg font-semibold mb-2">Payment Scheme</h2>
                  <div className="rounded-surface border border-border bg-muted/30 px-4 py-3">
                    <p className="text-sm text-muted-foreground whitespace-pre-line">{property.paymentScheme}</p>
                  </div>
                </section>
              )}

              {/* Respondent feedback 2026-10-27 (item 15): estimate a monthly amortization on this price. */}
              <LoanCalculator price={property.price} />

              {/* Nearby places */}
              {property.nearbyPlaces && property.nearbyPlaces.length > 0 && (
                <section>
                  <h2 className="text-lg font-semibold mb-3">Nearby Places</h2>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {property.nearbyPlaces.map((place, i) => (
                      <div key={i} className="flex items-center justify-between rounded-control border border-border bg-muted/20 px-3 py-2.5 text-sm">
                        <div className="flex items-center gap-2">
                          <MapPin className="h-3.5 w-3.5 text-primary-ink shrink-0" />
                          <span className="font-medium">{place.name}</span>
                          <Badge variant="secondary" className="text-xs">{place.type}</Badge>
                        </div>
                        <span className="text-muted-foreground">{place.distance}</span>
                      </div>
                    ))}
                  </div>
                </section>
              )}

              {/* Video tour */}
              {property.videoUrl && (
                <section>
                  <h2 className="text-lg font-semibold mb-3 flex items-center gap-2">
                    <Play className="h-5 w-5 text-primary-ink" />
                    Video Tour
                  </h2>
                  <div className="aspect-video w-full rounded-surface overflow-hidden border border-border">
                    <iframe
                      src={toVideoEmbedUrl(property.videoUrl)}
                      className="w-full h-full"
                      allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                      allowFullScreen
                      title="Property Video Tour"
                    />
                  </div>
                </section>
              )}

              {/* Tags */}
              {displayTags.length > 0 && (
                <section>
                  <h2 className="text-lg font-semibold mb-2 flex items-center gap-2">
                    <Tag className="h-4 w-4 text-primary-ink" />
                    Tags
                  </h2>
                  <div className="flex flex-wrap gap-2">
                    {displayTags.map((tag, i) => (
                      <Badge key={i} variant="outline" className="text-xs">{tag}</Badge>
                    ))}
                  </div>
                </section>
              )}
            </div>
          )}

          {/* GALLERY */}
          {activeTab === 'gallery' && (
            <div>
              {allImages.length === 0 ? (
                <EmptyState icon={Images} title="No photos available." />
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {allImages.map((img, i) => (
                    <button
                      key={i}
                      type="button"
                      aria-label={`View ${property.name} photo ${i + 1} full screen`}
                      onClick={() => setLightboxIndex(i)}
                      className="group relative aspect-[4/3] cursor-zoom-in overflow-hidden rounded-surface border border-border bg-muted hover:ring-2 hover:ring-primary transition"
                    >
                      <ImageWithFallback
                        src={img}
                        alt={`${property.name} photo ${i + 1}`}
                        className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-105"
                      />
                      {i === 0 && (
                        <div className="absolute top-2 left-2 rounded-control border bg-card/95 px-2 py-0.5 text-xs font-medium text-foreground">
                          Main
                        </div>
                      )}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* 3D MODEL */}
          {activeTab === '3d' && (
            <div>
              {!resolvedModelUrl ? (
                <EmptyState
                  icon={Box}
                  title={
                    authedModelPending
                      ? 'Loading the full-detail model...'
                      : 'No 3D model available for this property.'
                  }
                />
              ) : (
                <FullscreenFrame
                  label={`the 3D model of ${property.name}`}
                  className="w-full aspect-[4/3] sm:aspect-[16/9] rounded-surface overflow-hidden border border-border bg-muted"
                >
                  {loadedModelUrl !== resolvedModelUrl ? (
                    <div className="absolute inset-0 z-10 flex items-center justify-center" role="status">
                      <span className="flex items-center gap-2 border bg-card px-3 py-2 text-sm text-muted-foreground">
                        <Box className="h-4 w-4 animate-pulse" aria-hidden="true" />
                        Loading the 3D model…
                      </span>
                    </div>
                  ) : null}
                  <model-viewer
                    ref={(node: HTMLElement | null) => { modelViewerRef.current = node; }}
                    src={resolvedModelUrl}
                    alt={`3D model of ${property.name}`}
                    camera-controls=""
                    auto-rotate=""
                    shadow-intensity="1"
                    loading="lazy"
                    style={{ width: '100%', height: '100%', background: 'transparent' }}
                  />
                </FullscreenFrame>
              )}
              {selectedModel?.isPreview ? (
                // Say it rather than let a visitor wonder why the model looks coarse. This is the
                // same honesty the scope notes on /features take: a stated limit reads as
                // deliberate, an unstated one reads as a defect.
                <p className="mt-3 border-l-2 border-annotation pl-3 text-xs text-muted-foreground">
                  A reduced preview of the design. Sign in to view the full-detail model.
                </p>
              ) : null}
              <p className="text-xs text-muted-foreground mt-2 text-center">
                Use mouse or touch to rotate and zoom the 3D model.
              </p>
            </div>
          )}

          {/* LOCATION */}
          {activeTab === 'location' && (
            <div className="space-y-4">
              {property.location || property.mapAddress ? (
                <div className="flex items-start gap-2 text-sm">
                  <MapPin className="h-4 w-4 text-primary-ink mt-0.5 shrink-0" aria-hidden="true" />
                  <p className="text-muted-foreground">{property.location || property.mapAddress}</p>
                </div>
              ) : null}
              {mapsEmbedUrl ? (
                <div className="w-full h-72 sm:h-96 rounded-surface overflow-hidden border border-border bg-muted">
                  <iframe
                    src={mapsEmbedUrl}
                    className="w-full h-full"
                    loading="lazy"
                    referrerPolicy="no-referrer-when-downgrade"
                    title="Property location map"
                  />
                </div>
              ) : (
                <div className="flex items-center justify-center h-48 rounded-surface border border-border bg-muted/30">
                  <p className="text-muted-foreground text-sm">Map location not available</p>
                </div>
              )}
              {property.googleMapsUrl && (
                <a
                  href={property.googleMapsUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-2 text-sm text-primary-ink hover:underline"
                >
                  <MapPin className="h-4 w-4" />
                  Open in Google Maps
                </a>
              )}
            </div>
          )}
          {staffUserId && (
            <PropertyNotesPanel propertyId={property.id} staffUserId={staffUserId} />
          )}
        </div>
      </div>

      {/* Sticky CTA footer */}
      {showCustomerActions && property.status === 'Available' && (
        <div className="fixed bottom-0 left-0 right-0 bg-background/95 backdrop-blur border-t border-border px-4 py-3 z-20">
          <div className="max-w-5xl mx-auto flex gap-3">
            <Button
              className="flex-1 bg-primary hover:bg-primary/85"
              onClick={() =>
                isClient && onScheduleViewing ? onScheduleViewing(property.id) : onNavigate('appointments')
              }
            >
              Schedule Viewing
            </Button>
            <Button
              variant="outline"
              onClick={() =>
                isClient
                  ? openPhilipChat(`I'd like to ask about ${property.name}.`)
                  : onNavigate('contact')
              }
            >
              Inquire
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
