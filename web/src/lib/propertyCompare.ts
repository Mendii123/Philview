import type { Property } from '@/components/data/mockData';
import { formatCurrency } from './currency';
import { formatPropertyPrice } from './propertyPricing';

/**
 * Side-by-side comparison of listings (respondent feedback 2026-10-27, item 14, Mark Jayson Diaz).
 * Pure, so the node suite pins it; `PropertyCompare.tsx` renders it.
 *
 * Only listings a visitor may see in full can be compared: another customer's house shows its photo,
 * name and status only (one buyer per house, `listingAccess.ts`), so it is never offered.
 */
export const MAX_COMPARE = 3;

/** Adds or removes `id`; adding past the cap is refused (the list comes back unchanged). */
export function toggleCompare(selected: readonly string[], id: string): string[] {
  if (selected.includes(id)) return selected.filter((entry) => entry !== id);
  if (selected.length >= MAX_COMPARE) return [...selected];
  return [...selected, id];
}

const sqm = (value?: number) => (typeof value === 'number' && value > 0 ? `${value.toLocaleString('en-PH')} sqm` : '—');
const count = (value?: number) => (typeof value === 'number' && value >= 0 ? String(value) : '—');

/**
 * One row per attribute, one cell per listing, in the order the listings were picked. `numeric` rows
 * are set in the figure face; words (status, type, location) are not.
 */
export function compareRows(properties: readonly Property[]): Array<{ label: string; values: string[]; numeric?: boolean }> {
  const pricePerSqm = (p: Property) =>
    typeof p.floorArea === 'number' && p.floorArea > 0 ? formatCurrency(p.price / p.floorArea) : '—';
  return [
    { label: 'Price', numeric: true, values: properties.map(formatPropertyPrice) },
    { label: 'Status', values: properties.map((p) => p.status) },
    { label: 'Type', values: properties.map((p) => p.type || '—') },
    { label: 'Location', values: properties.map((p) => p.location || '—') },
    { label: 'Lot area', numeric: true, values: properties.map((p) => sqm(p.lotArea)) },
    { label: 'Floor area', numeric: true, values: properties.map((p) => sqm(p.floorArea)) },
    { label: 'Price per sqm of floor area', numeric: true, values: properties.map(pricePerSqm) },
    { label: 'Bedrooms', numeric: true, values: properties.map((p) => count(p.bedrooms)) },
    { label: 'Bathrooms', numeric: true, values: properties.map((p) => count(p.bathrooms)) },
    { label: 'Parking', numeric: true, values: properties.map((p) => count(p.parkingSlots)) },
    { label: 'Storeys', numeric: true, values: properties.map((p) => count(p.stories)) },
  ];
}
