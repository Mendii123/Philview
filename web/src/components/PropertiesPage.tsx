'use client';
import React, { useEffect, useState } from 'react';
import { isListingRestricted } from '@/lib/listingAccess';
import { Input } from './ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from './ui/select';
import { Button } from './ui/button';
import { PropertyCard } from './PropertyCard';
import { PropertyCompareBar } from './PropertyCompare';
import { MAX_COMPARE, toggleCompare } from '@/lib/propertyCompare';
import { toast } from 'sonner';
import { PropertySchedule } from './PropertySchedule';
import dynamic from 'next/dynamic';
import { mockProperties } from './data/mockData';
import { Search, Filter, Grid3x3, Rows3, Map } from 'lucide-react';
import { EmptyState } from './EmptyState';
import { fetchProperties, type PropertyRecord } from '@/lib/properties';
import { PROPERTY_TYPES } from '@/lib/propertyTypes';
import { SignInPromptDialog } from './SignInPromptDialog';
import { AvailableLotsView } from './AvailableLotsView';
import { isLotOnly } from '@/lib/propertyImages';
import type { Lot } from '@/lib/lots';

/*
 * The map is the heaviest thing on this page by a wide margin -- `PropertyMapView` pulls in
 * `@react-google-maps/api` plus `SitePlanOverlay`, `AmenityMarkers` and the `LotMapView` fallback --
 * and the page opens on the schedule, not the map. Splitting it means a buyer who only ever scans
 * the listing never downloads any of it.
 *
 * `ssr: false` is correct rather than merely convenient here: the Maps JS API is browser-only, so
 * server-rendering this component produces nothing useful either way.
 */
const PropertyMapView = dynamic(
  () => import('./PropertyMapView').then((m) => m.PropertyMapView),
  {
    ssr: false,
    loading: () => (
      <div
        className="h-[600px] w-full border border-border bg-card"
        role="status"
        aria-label="Loading map"
        aria-busy="true"
      />
    ),
  },
);

interface PropertiesPageProps {
  onNavigate: (page: string) => void;
  /** Signed out, opening a listing asks to sign in first (team QA batch 6, QF-4). */
  signedIn?: boolean;
}

export function PropertiesPage({ onNavigate, signedIn = true }: PropertiesPageProps) {
  const [signInFor, setSignInFor] = useState<string | null>(null);
  const openListing = (p: { id: string; name: string }) => (signedIn ? onNavigate(`property/${p.id}`) : setSignInFor(p.name));
  /**
   * **Starts EMPTY and loading, not with `mockProperties` (Q56, 2026-09-22).**
   *
   * This is the PUBLIC listing page. Seeding it with the mock array meant a cold visitor was shown
   * eight fabricated listings -- `Skyline Residences`, Makati/Pasay/Pasig, with real-looking prices
   * -- as though they were PMDI's inventory, until Firestore answered and swapped them out. Their
   * ids are `1`..`8`, which exist in no Firestore document, so clicking one inside that window
   * navigated to `/properties/1` and a "Property not found" dead end for a listing the site had
   * just advertised.
   *
   * Found by repairing the inert E2E test in `public-properties.spec.ts`: in a cold context the
   * first schedule row was `Skyline Residences` and the 3D tab never appeared, because the page it
   * reached was the not-found state. The mock array stays as a FAILURE fallback below -- if
   * Firestore is unreachable, something is better than an empty marketing page -- but it is no
   * longer what a visitor sees first.
   */
  const [properties, setProperties] = useState<PropertyRecord[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [filterType, setFilterType] = useState('all');
  const [filterStatus, setFilterStatus] = useState('all');
  const [viewMode, setViewMode] = useState('schedule');
  // A "Lot Only" filter also lists the estate's available parcels, which live in `lots/`, not `properties/`.
  const [focusLot, setFocusLot] = useState<Lot | null>(null);
  const showLots = viewMode !== 'map' && isLotOnly(filterType);
  // Respondent feedback 2026-10-27 (item 14): up to three listings ticked for a side-by-side compare.
  const [compareIds, setCompareIds] = useState<string[]>([]);
  const handleToggleCompare = (property: { id: string }) => {
    if (!compareIds.includes(property.id) && compareIds.length >= MAX_COMPARE) {
      toast.info(`You can compare up to ${MAX_COMPARE} properties. Untick one first.`);
      return;
    }
    setCompareIds((ids) => toggleCompare(ids, property.id));
  };

  useEffect(() => {
    let isMounted = true;
    const load = async () => {
      setIsLoading(true);
      try {
        const data = await fetchProperties();
        if (isMounted && data.length) {
          setProperties(data);
        }
      } catch (error) {
        // Only NOW is the mock array the right answer: Firestore is unreachable, and a marketing
        // page with nothing on it is worse than a placeholder. It is never the initial state.
        console.error('Failed to load properties from Firestore', error);
        if (isMounted) setProperties(mockProperties);
      } finally {
        if (isMounted) {
          setIsLoading(false);
        }
      }
    };
    void load();
    return () => {
      isMounted = false;
    };
  }, []);

  const filteredProperties = properties.filter(property => {
    const term = searchTerm.toLowerCase();
    const matchesSearch = !term ||
      property.name.toLowerCase().includes(term) ||
      property.location.toLowerCase().includes(term) ||
      property.type.toLowerCase().includes(term) ||
      (property.description ?? '').toLowerCase().includes(term) ||
      (property.features ?? []).some((f) => f.toLowerCase().includes(term));
    const matchesType = filterType === 'all' || property.type === filterType || (isLotOnly(filterType) && isLotOnly(property.type));
    const matchesStatus = filterStatus === 'all' || property.status === filterStatus;
    return matchesSearch && matchesType && matchesStatus;
  });

  return (
    <div className="flex-1 bg-background">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <div className="mb-8">
          <h1 className="text-4xl font-bold mb-2">Properties &amp; Lots</h1>
          {/* Named both ways deliberately: the list below is house designs, while the estate's
              LAND lives on the plan behind Map View, and a page headed "Our Properties" told a
              visitor the second of those did not exist. Map View is called out by name because it
              is the only route to a parcel for someone who is not signed in -- `AvailableLotsView`
              is a customer-dashboard surface, not a public one. */}
          <p className="text-muted-foreground">
            House designs and estate lots at Malolos Heights, Malolos, Bulacan &mdash; open Map View
            for PMDI&apos;s survey plan, where every parcel shows its block, lot, area and rate.
          </p>
        </div>

        {/* Search and Filters */}
        <div className="mb-8 flex flex-col gap-4 lg:flex-row lg:items-center">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
            <Input
              placeholder="Search by name or location"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="pl-10"
            />
          </div>

          <Select value={filterType} onValueChange={setFilterType}>
            <SelectTrigger aria-label="Property type" className="w-full sm:w-56 lg:w-48">
              <SelectValue placeholder="Select property type" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Types</SelectItem>
              {/* Driven by the same list the accountant's create form offers, so a buyer can always
                  filter for a type staff can actually enter. `src/__tests__/propertyTypes.test.ts`
                  fails if these drift apart again — they already had, which is how "House" became
                  filterable but unenterable and "Condominium" enterable but wrong for this estate. */}
              {PROPERTY_TYPES.map((option) => (
                <SelectItem key={option} value={option}>
                  {option}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          <Select value={filterStatus} onValueChange={setFilterStatus}>
            <SelectTrigger aria-label="Availability" className="w-full sm:w-56 lg:w-48">
              <SelectValue placeholder="Select availability" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Status</SelectItem>
              <SelectItem value="Available">Available</SelectItem>
              <SelectItem value="Reserved">Reserved</SelectItem>
              <SelectItem value="Sold">Sold</SelectItem>
            </SelectContent>
          </Select>
        </div>

        {/* View Mode Toggle */}
        <div className="mb-6 flex flex-wrap gap-2">
          <Button
            variant={viewMode === 'schedule' ? 'default' : 'outline'}
            size="sm"
            onClick={() => setViewMode('schedule')}
            className={viewMode === 'schedule' ? 'bg-primary hover:bg-primary/85' : ''}
          >
            <Rows3 className="h-4 w-4 mr-2" />
            List View
          </Button>
          <Button
            variant={viewMode === 'grid' ? 'default' : 'outline'}
            size="sm"
            onClick={() => setViewMode('grid')}
            className={viewMode === 'grid' ? 'bg-primary hover:bg-primary/85' : ''}
          >
            <Grid3x3 className="h-4 w-4 mr-2" />
            Grid View
          </Button>
          <Button
            variant={viewMode === 'map' ? 'default' : 'outline'}
            size="sm"
            onClick={() => setViewMode('map')}
            className={viewMode === 'map' ? 'bg-primary hover:bg-primary/85' : ''}
          >
            <Map className="h-4 w-4 mr-2" />
            Map View
          </Button>
        </div>

        {/* The estate site plan used to be a third tab here. It is now what Map View renders when
            Google Maps cannot load (see `PropertyMapView`) — one place a buyer looks for "which
            parcel?", rather than two controls answering the same question. */}

        {/* Results Count */}
        <div className="mb-6">
          <p className="text-muted-foreground">
            {isLoading
              ? 'Loading properties...'
              : `Showing ${filteredProperties.length} of ${properties.length} properties`}
          </p>
        </div>

        {/* Property Grid or Map.

            **The map renders OUTSIDE the "no properties found" gate; only the grid sits behind it.**
            The map now carries the estate site plan and its fallback, and estate land is not the
            house-design list — a filter matching no design must not blank the parcels, which have
            nothing to do with that filter. That invariant used to belong to the removed Site Plan
            tab; it moved here with the view, it did not go away. */}
        {viewMode === 'map' ? (
          <PropertyMapView properties={filteredProperties} isRestricted={(p) => isListingRestricted(p)} initialLot={focusLot} />
        ) : isLoading ? (
          /* While loading, show a sized block rather than the "no properties found" empty state --
             an empty result and a pending one are different answers, and the empty state tells a
             visitor the catalogue is bare when it simply has not arrived. Matches RouteFallback. */
          <div className="h-64 w-full border border-border bg-card" aria-hidden="true" />
        ) : filteredProperties.length === 0 ? (
          showLots ? null : <div className="py-12">
            {/* Was a hand-rolled icon + h3 + p: the right idea, but a second recipe for the
                shape EmptyState now owns -- exactly the "opts out of the system silently"
                hazard the radius tokens describe. Same mark, one component. */}
            <EmptyState
              icon={Filter}
              title="No properties found."
              hint="Try adjusting your search criteria or filters."
            />
          </div>
        ) : viewMode === 'schedule' ? (
          <PropertySchedule
            properties={filteredProperties}
            onSelect={openListing}
            compareIds={compareIds}
            onToggleCompare={handleToggleCompare}
          />
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8">
            {filteredProperties.map((property) => (
              <PropertyCard
                key={property.id}
                property={property}
                restricted={isListingRestricted(property)}
                showActions={false}
                showPrice={false}
                onViewDetails={openListing}
                compareSelected={compareIds.includes(property.id)}
                onToggleCompare={handleToggleCompare}
              />
            ))}
          </div>
        )}
        {showLots && !isLoading ? (
          <section aria-label="Available estate lots" className="mt-8">
            <AvailableLotsView
              listings={properties}
              onOpenListing={(propertyId) => {
                const listing = properties.find((p) => p.id === propertyId);
                if (listing) openListing(listing);
              }}
              onViewOnPlan={(lot) => {
                setFocusLot(lot);
                setViewMode('map');
              }}
              onEnquire={() => onNavigate('contact')}
            />
          </section>
        ) : null}
        <PropertyCompareBar
          selected={compareIds
            .map((id) => properties.find((p) => p.id === id))
            .filter((p): p is (typeof properties)[number] => !!p && !isListingRestricted(p))}
          onClear={() => setCompareIds([])}
          onRemove={(id) => setCompareIds((ids) => ids.filter((entry) => entry !== id))}
          onViewDetails={openListing}
        />
      </div>
      <SignInPromptDialog name={signInFor} onClose={() => setSignInFor(null)} onNavigate={onNavigate} />
    </div>
  );
}
