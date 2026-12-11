/** The orders the client Browse page offers (Q87 N4). `listed` keeps the order the listings arrive in. */
export const PROPERTY_SORTS = [
  { value: 'listed', label: 'As listed' },
  { value: 'price-asc', label: 'Price: low to high' },
  { value: 'price-desc', label: 'Price: high to low' },
  { value: 'lot-desc', label: 'Lot area: largest first' },
] as const;

export type PropertySort = (typeof PROPERTY_SORTS)[number]['value'];

/** A sorted copy; a listing with no lot area sorts last under `lot-desc`. */
export function sortProperties<T extends { price: number; lotArea?: number }>(
  properties: readonly T[],
  sort: PropertySort
): T[] {
  const sorted = [...properties];
  if (sort === 'price-asc') sorted.sort((a, b) => a.price - b.price);
  if (sort === 'price-desc') sorted.sort((a, b) => b.price - a.price);
  if (sort === 'lot-desc') sorted.sort((a, b) => (b.lotArea ?? 0) - (a.lotArea ?? 0));
  return sorted;
}
