/**
 * Which properties the homepage's "Explore Our Latest Projects" grid shows (QA #2).
 *
 * **The rule (Bench, 2026-10-01): the newest three that are AVAILABLE and have a viewable 3D
 * model.** The grid exists to put a "View in 3D" teaser in front of a visitor, so a card with no
 * model, or one for a house that is already reserved or sold, is not what the section is for. The
 * rest of the catalogue stays one click away behind "See More Projects".
 *
 * **Newest means `createdAtMs`**, the property document's own `createdAt` as mapped by
 * `fetchProperties()`. A document with no usable `createdAt` -- the seeded catalogue predates the
 * approval path that stamps it -- is never ranked as new: every dated property comes first, and the
 * undated ones follow **in the order they were handed in**. That order is `fetchProperties()`'s
 * own (newest created-or-updated first), so the fallback still prefers a recently touched listing
 * over a stale one rather than falling back to document-id order.
 *
 * Fewer than three qualifying properties shows fewer cards. It never pads the grid with a
 * reserved house or one with no model, because then the rule above would only hold some of the time.
 *
 * Pure and Firestore-free so the node-environment Vitest suite can pin it. The model test is
 * passed in rather than imported: `hasViewableModel` lives beside the dialog component, whose import
 * chain reaches the Firebase client.
 */

export const HOMEPAGE_FEATURED_LIMIT = 3;

export interface FeaturedPropertyCandidate {
  status?: string;
  createdAtMs?: number;
}

const isAvailable = (status: string | undefined): boolean =>
  (status ?? '').trim().toLowerCase() === 'available';

const createdAtOf = (candidate: FeaturedPropertyCandidate): number | null => {
  const value = candidate.createdAtMs;
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : null;
};

export function selectFeaturedProperties<T extends FeaturedPropertyCandidate>(
  properties: readonly T[],
  hasViewableModel: (property: T) => boolean,
  limit: number = HOMEPAGE_FEATURED_LIMIT
): T[] {
  if (limit <= 0) return [];
  return properties
    .map((property, index) => ({ property, index, createdAt: createdAtOf(property) }))
    .filter(({ property }) => isAvailable(property.status) && hasViewableModel(property))
    .sort((a, b) => {
      if (a.createdAt !== null && b.createdAt !== null && a.createdAt !== b.createdAt) {
        return b.createdAt - a.createdAt;
      }
      if (a.createdAt !== null && b.createdAt === null) return -1;
      if (a.createdAt === null && b.createdAt !== null) return 1;
      return a.index - b.index;
    })
    .slice(0, limit)
    .map(({ property }) => property);
}
