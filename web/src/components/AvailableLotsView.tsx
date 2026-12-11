'use client';
import * as React from 'react';
import { Card, CardContent } from './ui/card';
import { Button } from './ui/button';
import { EmptyState } from './EmptyState';
import { LotThumbnail } from './LotThumbnail';
import { StatusMark } from './StatusMark';
import { propertyStatusHue } from '@/lib/statusColors';
import { formatLotArea, lotLabel } from '@/lib/lotGeometry';
import { subscribeToLots, lotTotalPrice, type Lot } from '@/lib/lots';
import { formatCurrency } from '@/lib/currency';
import { MapPinned, LandPlot, Heart } from 'lucide-react';

/**
 * Available land, on its own, for a buyer who does not want one of the seven house designs.
 *
 * ## Why this is a separate view and not a filter on Browse Properties
 *
 * **A lot is not a property**, and the whole data model says so: `properties/` holds seven *house
 * designs*, each a single point coordinate, while `lots/` holds the estate's actual parcels with
 * real polygons. One design can be built on many lots, so folding parcels into the property grid
 * would put two different kinds of thing in one list and imply a one-to-one relationship that does
 * not exist. It also means selling a house must never mark a parcel sold, which is easy to keep
 * true while they are separate lists and easy to break once they are one.
 *
 * **It is still one list, never merged into the house list:** a "Lot Only" type filter on Browse
 * Properties (public and customer, 2026-11-05) shows this view below the matching listings rather than
 * folding parcels into them.
 *
 * ## Each card's image is the map
 *
 * There is nothing to photograph on a bare parcel, and a stock picture of grass would be worse than
 * nothing. `LotThumbnail` crops the real site plan to the parcel instead, in the same colours and
 * the same geometry the Map View uses — so the card answers *where is it* rather than pretending to
 * answer *what does it look like*, and recognising it on the full plan afterwards is immediate.
 *
 * ## Scope
 *
 * **`available` only, and no way to reserve or pay.** The status filter is not a convenience: an
 * unrecognised status maps to `not-available` upstream precisely so the safe failure is refusing to
 * offer a parcel, and this view must not undo that by showing everything. Prices are marked
 * **INDICATIVE**, the same word the site-plan detail panel uses and the same one
 * `public-site-plan.spec.ts` pins — the system has no online payments, so the only next step
 * offered is a conversation.
 */
export function AvailableLotsView({
  onViewOnPlan,
  onEnquire,
  listings = [],
  onOpenListing,
  savedLotIds = [],
  onToggleSaveLot,
  onlySaved = false,
}: {
  /** Saved parcels (Q87 L12). The heart renders only when `onToggleSaveLot` is given. */
  savedLotIds?: readonly string[];
  onToggleSaveLot?: (lot: Lot, isSaved: boolean) => void;
  /** The Saved page: list only the saved parcels, and say so when one is no longer available. */
  onlySaved?: boolean;
  /**
   * The listings a lot's `propertyId` can name (Q87 H4). A lot that carries one is offered WITH that
   * house: its card says so and shows the listing's price, instead of presenting the parcel as
   * vacant at the lot price beside a house card for the same ground. A `propertyId` that matches
   * nothing here is treated as no link at all.
   */
  listings?: ReadonlyArray<{ id: string; name: string; price: number; status?: string }>;
  onOpenListing?: (propertyId: string) => void;
  /** Switches the parent to Map View, opened on this parcel (Q87 N2: `PropertyMapView`'s
   *  `initialLot`). */
  onViewOnPlan?: (lot: Lot) => void;
  onEnquire?: (lot: Lot) => void;
}) {
  const [lots, setLots] = React.useState<Lot[]>([]);
  const [isLoading, setIsLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);

  React.useEffect(() => {
    const unsubscribe = subscribeToLots(
      (next) => {
        setLots(next);
        setIsLoading(false);
      },
      (err) => {
        console.error('Failed to load lots', err);
        setError('Could not load the estate parcels. Please try again shortly.');
        setIsLoading(false);
      }
    );
    return unsubscribe;
  }, []);

  const available = React.useMemo(
    () => {
      // `subscribeToLots` already sorts by block then number; filtering preserves that order.
      const kept = lots.filter((lot) => lot.status === 'available' && (!onlySaved || savedLotIds.includes(lot.id))
        // One buyer per house: a parcel offered with a house that is no longer Available is not for sale.
        && !listings.some((item) => item.id === lot.propertyId && item.status !== undefined && item.status !== 'Available'));
      // Saved view: most recently saved first, the order `savedLotIds` arrives in (post-defense 2026-11-09).
      return onlySaved ? kept.sort((a, b) => savedLotIds.indexOf(a.id) - savedLotIds.indexOf(b.id)) : kept;
    },
    [lots, onlySaved, savedLotIds, listings]
  );
  const savedButGone = onlySaved ? savedLotIds.length - available.length : 0;

  if (error) {
    return <EmptyState icon={LandPlot} title="Parcels unavailable." hint={error} />;
  }

  if (isLoading) {
    return <EmptyState icon={LandPlot} title="Loading available lots&hellip;" />;
  }

  if (onlySaved && available.length === 0) {
    // Nothing saved is the page's own empty state; a saved parcel that was sold is said out loud.
    return savedButGone > 0 ? (
      <p className="text-sm text-muted-foreground">
        {savedButGone === 1 ? '1 saved lot is no longer available.' : `${savedButGone} saved lots are no longer available.`}
      </p>
    ) : null;
  }

  if (available.length === 0) {
    return (
      <EmptyState
        icon={LandPlot}
        title="No lots are available right now."
        hint="Every parcel in Malolos Heights Estate is currently reserved or sold. Contact us and we will let you know when one is released."
      />
    );
  }

  return (
    <div className="space-y-4">
      {onlySaved ? (
        savedButGone > 0 ? (
          <p className="text-sm text-muted-foreground">
            {savedButGone === 1 ? '1 saved lot is no longer available.' : `${savedButGone} saved lots are no longer available.`}
          </p>
        ) : null
      ) : (
        <p className="text-sm text-muted-foreground">
          Showing {available.length} available {available.length === 1 ? 'parcel' : 'parcels'} in
          Malolos Heights Estate. Each image shows where the parcel sits on the site plan.
        </p>
      )}

      <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
        {available.map((lot) => {
          const total = lotTotalPrice(lot);
          const label = lotLabel(lot);
          const listing = lot.propertyId ? listings.find((item) => item.id === lot.propertyId) ?? null : null;
          const isSaved = savedLotIds.includes(lot.id);
          return (
            <Card key={lot.id} className="relative flex h-full flex-col overflow-hidden">
              <LotThumbnail lot={lot} className="h-44 w-full bg-muted" />
              {/* The same control, in the same corner, as a listing card's heart (PropertyCard). */}
              {onToggleSaveLot ? (
                <button
                  type="button"
                  aria-label={isSaved ? `Remove ${label} from your saved lots` : `Save ${label} to your saved lots`}
                  aria-pressed={isSaved}
                  onClick={() => onToggleSaveLot(lot, isSaved)}
                  className="absolute top-2.5 left-2.5 rounded-control border bg-card/95 p-2 text-foreground transition-colors hover:bg-card"
                >
                  <Heart className={`h-4 w-4 ${isSaved ? 'fill-current text-destructive' : 'text-foreground'}`} />
                </button>
              ) : null}
              <CardContent className="flex flex-1 flex-col gap-2 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="font-semibold">{label}</h3>
                  <StatusMark hue={propertyStatusHue('Available')} label="Available" />
                </div>
                <p className="text-sm text-muted-foreground">Malolos Heights Estate, Malolos, Bulacan</p>
                <dl className="mt-1 space-y-1 text-sm">
                  <div className="flex items-baseline justify-between gap-3">
                    <dt className="text-muted-foreground">Lot area</dt>
                    <dd className="figure">{formatLotArea(lot.areaSqm)}</dd>
                  </div>
                  {listing ? (
                    <>
                      <div className="flex items-baseline justify-between gap-3">
                        <dt className="text-muted-foreground">Offered with</dt>
                        <dd className="text-right font-medium">{listing.name}</dd>
                      </div>
                      <div className="flex items-baseline justify-between gap-3">
                        <dt className="text-muted-foreground">House and lot</dt>
                        <dd className="figure font-semibold text-primary-ink">{formatCurrency(listing.price)}</dd>
                      </div>
                    </>
                  ) : (
                    <div className="flex items-baseline justify-between gap-3">
                      <dt className="text-muted-foreground">Indicative total</dt>
                      <dd className="figure font-semibold text-primary-ink">
                        {total === null ? '—' : formatCurrency(total)}
                      </dd>
                    </div>
                  )}
                </dl>
                {/* The same disclaimer the site-plan detail panel carries. A lot price is derived
                    from an estate rate, not quoted per parcel, and this system has no payments —
                    so the figure must never read as an offer. */}
                <p className="text-xs text-muted-foreground">
                  INDICATIVE only — final pricing is confirmed by Philstar.
                </p>
                <div className="mt-auto flex flex-wrap gap-2 pt-3">
                  {onViewOnPlan ? (
                    <Button
                      size="sm"
                      variant="outline"
                      className="flex-1"
                      onClick={() => onViewOnPlan(lot)}
                    >
                      <MapPinned className="mr-1 h-4 w-4" />
                      Open site plan
                    </Button>
                  ) : null}
                  {listing && onOpenListing ? (
                    <Button size="sm" className="flex-1" onClick={() => onOpenListing(listing.id)}>
                      View the house
                    </Button>
                  ) : onEnquire ? (
                    <Button size="sm" className="flex-1" onClick={() => onEnquire(lot)}>
                      Inquire
                    </Button>
                  ) : null}
                </div>
              </CardContent>
            </Card>
          );
        })}
      </div>
    </div>
  );
}
