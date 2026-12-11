'use client';

import React from 'react';
import { Card, CardContent } from './ui/card';
import { StatusMark } from './StatusMark';
import { lotStatusHue } from '@/lib/statusColors';
import { Button } from './ui/button';
import { X } from 'lucide-react';
import { formatCurrency } from '@/lib/currency';
import { formatLotArea, lotLabel } from '@/lib/lotGeometry';
import { ESTATE_DEFAULT_PRICE_PER_SQM, lotTotalPrice, type Lot } from '@/lib/lots';
import { ESTATE_PRICE_PER_SQM_HIGH } from '@/lib/lotPricing';

/**
 * Details for the parcel selected on the site plan.
 *
 * **Enquire is offered only for an available lot.** The thesis forbids online payments, so
 * enquiry is the action a customer can take — and offering it on a sold parcel would promise
 * something the business cannot deliver. A reserved or sold parcel shows its status and nothing
 * to press.
 */
export function LotDetailPanel({
  lot,
  onClose,
  onEnquire,
  linkedProperty,
  onOpenProperty,
  hideTakenDetails = true,
  children,
}: {
  lot: Lot;
  onClose: () => void;
  onEnquire?: (lot: Lot) => void;
  /**
   * The house design offered on this parcel, resolved by the caller from `lot.propertyId`.
   *
   * Resolved by the caller rather than fetched here on purpose: both call sites already hold the
   * property list, and a panel that fetched per selection would issue a read every time a buyer
   * taps a different parcel. Undefined simply means the caller could not resolve it (or has no
   * list), which renders the same as no link at all -- never an error.
   */
  linkedProperty?: { id: string; name: string } | null;
  onOpenProperty?: (propertyId: string) => void;
  /** One buyer per house: a taken parcel shows its label and status only. Staff maps pass false. */
  hideTakenDetails?: boolean;
  /** Staff controls under the details (team QA batch 6, QF-5: the accountant's status and customer). */
  children?: React.ReactNode;
}) {
  const total = lotTotalPrice(lot);
  const rate = lot.pricePerSqm ?? ESTATE_DEFAULT_PRICE_PER_SQM;
  const isAvailable = lot.status === 'available';

  const statusLabel =
    lot.status === 'not-available'
      ? 'Not available'
      : lot.status.charAt(0).toUpperCase() + lot.status.slice(1);

  return (
    <Card className="border-2">
      <CardContent className="space-y-4 p-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h3 className="text-lg font-semibold text-foreground">{lotLabel(lot)}</h3>
            <p className="text-sm text-muted-foreground">Malolos Heights Estate, Malolos, Bulacan</p>
          </div>
          <div className="flex items-center gap-2">
            <StatusMark hue={lotStatusHue(lot.status)} label={statusLabel} />
            <Button variant="ghost" size="icon" onClick={onClose} aria-label="Close lot details">
              <X className="h-4 w-4" />
            </Button>
          </div>
        </div>

        {/* The three parcel figures, in mono. This panel is the closest thing in the app to a
            row off the subdivision plan's own schedule -- area, rate, total for one numbered
            parcel -- so it is where the `figure` utility earns the most. The three `<dd>`s sit
            in a grid, one under the other at the narrow breakpoint, and tabular digits are what
            make them read as a column rather than three unrelated strings. */}
        {isAvailable || !hideTakenDetails ? (<>
        <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm sm:grid-cols-3">
          <div>
            <dt className="text-muted-foreground">Lot area</dt>
            <dd className="figure font-medium text-foreground">{formatLotArea(lot.areaSqm)}</dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Rate</dt>
            {/* The unit stays out of the mono run: `/ sqm` is a label, not a figure, and Plex
                Mono's superscript 2 is noticeably wider than the sans one. */}
            <dd className="font-medium text-foreground">
              <span className="figure">{formatCurrency(rate)}</span>
              {/* The estate rate is an estimated range; a lot with its own rate is one figure. */}
              {lot.pricePerSqm == null ? (
                <span className="figure">–{formatCurrency(ESTATE_PRICE_PER_SQM_HIGH)}</span>
              ) : null}
              <span className="text-muted-foreground"> / sqm</span>
            </dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Indicative total</dt>
            {/* Indicative, and said so. Philip must never fabricate prices, and neither may a
                panel: this is area x rate, not a quotation. A real figure comes from the
                accountant via `quotations/`. */}
            <dd className="figure font-medium text-foreground">{total == null ? '—' : formatCurrency(total)}</dd>
          </div>
        </dl>

        {/* The design offered on this parcel. `lot.propertyId` is written only by
            /api/approve-pending, after a property listing is actually approved -- so a parcel
            showing a design here means a real, approved property exists on it. */}
        {linkedProperty ? (
          <div className="rounded-surface border border-border bg-muted/40 p-3">
            <p className="text-xs uppercase tracking-wide text-muted-foreground">
              House design offered here
            </p>
            <div className="mt-1 flex flex-wrap items-center justify-between gap-2">
              <p className="font-medium text-foreground">{linkedProperty.name}</p>
              {onOpenProperty ? (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => onOpenProperty(linkedProperty.id)}
                >
                  View design
                </Button>
              ) : null}
            </div>
          </div>
        ) : null}
        </>) : null}

        {lot.block == null ? (
          <p className="text-xs text-muted-foreground">
            Block number pending confirmation from Philstar Marketing &amp; Development Inc.
          </p>
        ) : null}

        {isAvailable && onEnquire ? (
          <Button onClick={() => onEnquire(lot)} className="w-full sm:w-auto">
            Inquire about this lot
          </Button>
        ) : null}

        {!isAvailable ? (
          <p className="text-sm text-muted-foreground">
            This lot is {statusLabel.toLowerCase()}. Browse the plan for available lots, or contact
            us about upcoming releases.
          </p>
        ) : null}
        {children}
      </CardContent>
    </Card>
  );
}
