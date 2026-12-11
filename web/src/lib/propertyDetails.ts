import type { Property } from '@/components/data/mockData';

/**
 * `features` and `tags` are both free-text CSV inputs on the accountant's property form
 * (`AccountantDashboard`'s "Features (comma-separated)" / "Tags (comma-separated)" fields), entered
 * with no link to the structured spec fields (`bedrooms`, `bathrooms`, `floorArea`, `lotArea`,
 * `parkingSlots`) sitting right beside them in the same form. Nothing stops "2 Bedrooms" landing in
 * `features` while the structured `bedrooms` field says 3 -- the property detail page then shows
 * both numbers on the same screen, and they can disagree (B71).
 *
 * The structured field is always the source of truth, so a spec-shaped entry is dropped here
 * regardless of whether it currently agrees -- an entry that only restates a spec correctly today
 * would start conflicting the moment someone edits `bedrooms` alone, and this filter is what stops
 * that reconflicting silently. This is a display-time filter, not a data fix: the stored `features`/
 * `tags` arrays are untouched.
 *
 * `tags` is also cross-deduplicated against `features` -- the two lists have separate free-text
 * inputs on the same form and nothing stops the same amenity being typed into both.
 *
 * **Mirrored on Android** in `util/PropertyDetails.kt`, deliberately -- same patterns, same order.
 * No build-time link between the two; the tests on each side are the link.
 */
export function sanitizePropertyFeaturesAndTags(
  property: Pick<Property, 'features' | 'tags'>
): { features: string[]; tags: string[] } {
  const features = dedupeCaseInsensitive(
    (property.features ?? []).filter((entry) => !isSpecShapedEntry(entry))
  );
  const seenLower = new Set(features.map((f) => f.trim().toLowerCase()));
  const tags = dedupeCaseInsensitive(
    (property.tags ?? []).filter(
      (entry) => !isSpecShapedEntry(entry) && !seenLower.has(entry.trim().toLowerCase())
    )
  );
  return { features, tags };
}

const SPEC_ENTRY_PATTERNS: RegExp[] = [
  /^\d+(\.\d+)?\s*(bed\s*rooms?|bedrooms?|br)\b/i,
  /^\d+(\.\d+)?\s*(bath\s*rooms?|bathrooms?|t\s*&\s*b|toilet\s*(and|&)\s*bath)\b/i,
  /^\d+(\.\d+)?\s*-?\s*(car\s*ports?|carports?|car\s*garages?|garages?|parking(\s*slots?)?)\b/i,
  /^\d+(\.\d+)?\s*(sq\.?\s*m\.?|sqm|square\s*meters?)\b/i,
];

function isSpecShapedEntry(entry: string): boolean {
  const trimmed = entry.trim();
  return SPEC_ENTRY_PATTERNS.some((pattern) => pattern.test(trimmed));
}

function dedupeCaseInsensitive(entries: string[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const entry of entries) {
    const key = entry.trim().toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(entry);
  }
  return result;
}
