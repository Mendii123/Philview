/**
 * The estate map's status filter (team QA 2026-10-26): Available / Reserved / Sold toggles that hide
 * or show house pins and parcels alike. Houses spell the status capitalised and lots lower-case, so
 * the match ignores case. A status outside the three (a lot's `not-available`) is always drawn.
 * Mirrored in Android `util/MapStatusFilter.kt`.
 */
export const MAP_STATUS_FILTERS = ['Available', 'Reserved', 'Sold'] as const;
export type MapStatus = (typeof MAP_STATUS_FILTERS)[number];

export function isStatusShown(status: string | undefined, shown: ReadonlySet<MapStatus>): boolean {
  const match = MAP_STATUS_FILTERS.find((s) => s.toLowerCase() === (status ?? '').toLowerCase());
  return !match || shown.has(match);
}
