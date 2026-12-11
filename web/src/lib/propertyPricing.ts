import { formatCurrency, formatListingPrice } from './currency';
import { isLotOnly } from './propertyImages';
import { ESTATE_DEFAULT_PRICE_PER_SQM } from './lotPricing';

type Listing = { type: string; price: number; lotArea?: number; priceBasis?: 'lot-area-estimate' | 'parcel-rate' };
export const positiveFinite = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value) && value > 0;

/** An estimate for display only. Never substitutes an estimate into a financial write. */
export function listingPrice(property: Listing): number | null {
  if (positiveFinite(property.price)) return property.price;
  if (!isLotOnly(property.type) || !positiveFinite(property.lotArea)) return null;
  const total = property.lotArea * ESTATE_DEFAULT_PRICE_PER_SQM;
  return positiveFinite(total) ? total : null;
}

export function formatPropertyPrice(property: Listing): string {
  if (positiveFinite(property.price)) return property.priceBasis === 'lot-area-estimate'
    ? `From ${formatCurrency(property.price)} (estimated)` : formatListingPrice(property.price);
  if (!isLotOnly(property.type)) return 'Price not published';
  const total = listingPrice(property);
  return total === null ? 'Lot area not yet listed' : `From ${formatCurrency(total)} (estimated)`;
}

/** New land listings must be measurable before they can be saved. */
export function lotListingProblem(property: { type: string; lotArea?: unknown }): string | null {
  return isLotOnly(property.type) && !positiveFinite(property.lotArea)
    ? 'Enter a lot area greater than zero in square metres.' : null;
}
