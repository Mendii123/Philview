/**
 * Per-instance state for Philip's core: the catalogue and lots cache, the stale snapshot served while
 * Firestore is failing, and the single-flight refresh. One module-level instance is used by both
 * routes; tests get a fresh one from `createPhilipRuntime()` or reset the shared one with
 * `resetPhilipRuntimeForTests()` so a cached catalogue never leaks from one test into the next.
 */
import type { CatalogueProperty, LotRow, VenueRow } from './dataSource';

export interface CachedSection<T> {
  data: T;
  /** When this snapshot was read (epoch ms). */
  at: number;
}

export interface PhilipRuntime {
  catalogue: CachedSection<CatalogueProperty[]> | null;
  lots: CachedSection<LotRow[]> | null;
  venues: CachedSection<VenueRow[]> | null;
  /** The refresh in flight, so concurrent turns share one read (single-flight). */
  refresh: Promise<void> | null;
}

export function createPhilipRuntime(): PhilipRuntime {
  return { catalogue: null, lots: null, venues: null, refresh: null };
}

export const philipRuntime: PhilipRuntime = createPhilipRuntime();

export function resetPhilipRuntimeForTests(): void {
  philipRuntime.catalogue = null;
  philipRuntime.lots = null;
  philipRuntime.venues = null;
  philipRuntime.refresh = null;
}
