/**
 * One pictogram per amenity category, for the map markers.
 *
 * ## Why this is a separate file from `amenities.ts`
 *
 * `amenities.ts` is **mirrored byte-for-byte on Android** (`util/Amenities.kt`) -- the same
 * establishments, the same coordinates, the same categories. Inline SVG markup has no meaning
 * there, so putting it in that file would guarantee the two drift on the very next edit. The
 * *category names* are the shared contract; how each platform draws them is not. Android uses its
 * own vector drawables against the same keys.
 *
 * ## Why icons at all, when the file it came from says "never an emoji"
 *
 * `amenities.ts` is emphatic that the glyph must never be an emoji, and that still holds: emoji
 * render at wildly different sizes across platforms and fonts, and they would make PMDI's curated
 * list look like Google's own POI pins. **These are not emoji.** They are stroked SVG paths drawn
 * at a fixed 13px with a fixed stroke width, so they render identically everywhere, in one colour
 * the caller controls.
 *
 * ## The text glyph is NOT dead, and must not be deleted
 *
 * `amenityStyle().glyph` (`MALL`, `HOSP`, ...) is still the accessible name for every marker. A
 * pictogram alone is a guess -- especially the ones that are genuinely ambiguous at 13px, like a
 * church spire versus a school roof -- and the same reasoning the status swatch uses applies here:
 * **meaning must never depend on the picture alone.** The marker keeps the amenity's real name
 * next to the icon, and the glyph rides along as `aria-label`/`title`.
 *
 * Paths are Lucide's, at its 24x24 viewBox, so they sit correctly with `stroke-width: 2`.
 */

/** Inner SVG markup for a category, drawn in a 24x24 viewBox with `stroke: currentColor`. */
export const AMENITY_CATEGORY_ICON: Record<string, string> = {
  'Mall/Supermarket':
    '<circle cx="8" cy="21" r="1"/><circle cx="19" cy="21" r="1"/><path d="M2.05 2.05h2l2.66 12.42a2 2 0 0 0 2 1.58h9.78a2 2 0 0 0 1.95-1.57l1.65-7.43H5.12"/>',
  Hospital: '<path d="M12 6v12"/><path d="M6 12h12"/>',
  'School/University':
    '<path d="M22 10v6"/><path d="m2 10 10-5 10 5-10 5z"/><path d="M6 12v5c3 2.5 9 2.5 12 0v-5"/>',
  'Food and Dining':
    '<path d="M3 2v7a2 2 0 0 0 2 2h1a2 2 0 0 0 2-2V2"/><path d="M6 11v11"/><path d="M18 2v20"/><path d="M18 9h3V2a4 4 0 0 0-3 3.9V9z"/>',
  Drugstore:
    '<path d="m10.5 20.5 10-10a4.95 4.95 0 1 0-7-7l-10 10a4.95 4.95 0 1 0 7 7Z"/><path d="m8.5 8.5 7 7"/>',
  'Convenience Store':
    '<path d="m2 7 4.4-4.4A2 2 0 0 1 7.8 2h8.4a2 2 0 0 1 1.4.6L22 7"/><path d="M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8"/><path d="M2 7h20"/>',
  Amenities: '<path d="M12 2 5 13h4v9h6v-9h4z"/>',
  'Road/Highway': '<path d="M4 22V2"/><path d="M20 22V2"/><path d="M12 6V2"/><path d="M12 14v-4"/><path d="M12 22v-4"/>',
  'Bank/ATM':
    '<path d="M3 22h18"/><path d="M6 18v-7"/><path d="M10 18v-7"/><path d="M14 18v-7"/><path d="M18 18v-7"/><path d="m12 2-9 6h18z"/>',
  Church: '<path d="M12 2v7"/><path d="M9 5h6"/><path d="M4 22V12l8-5 8 5v10"/><path d="M9.5 22v-5h5v5"/>',
  'Gas Station':
    '<path d="M3 22V4a2 2 0 0 1 2-2h6a2 2 0 0 1 2 2v18"/><path d="M2 22h12"/><path d="M6 8h6"/><path d="M17 10v6a2 2 0 0 0 4 0V9l-3-3"/>',
  Airport:
    '<path d="M17.8 19.2 16 11l3.5-3.5a2.1 2.1 0 0 0-3-3L13 8 4.8 6.2a1 1 0 0 0-.9 1.7l4.6 3.1-2 2H4l-1 1 3 1.5L7.5 21l1-1v-2.5l2-2 3.1 4.6a1 1 0 0 0 1.7-.9z"/>',
  'Police Station': '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>',
  // Lucide `dumbbell` (lucide-react 0.475.0).
  Gym:
    '<path d="M14.4 14.4 9.6 9.6"/><path d="M18.657 21.485a2 2 0 1 1-2.829-2.828l-1.767 1.768a2 2 0 1 1-2.829-2.829l6.364-6.364a2 2 0 1 1 2.829 2.829l-1.768 1.767a2 2 0 1 1 2.828 2.829z"/><path d="m21.5 21.5-1.4-1.4"/><path d="M3.9 3.9 2.5 2.5"/><path d="M6.404 12.768a2 2 0 1 1-2.829-2.829l1.768-1.767a2 2 0 1 1-2.828-2.829l2.828-2.828a2 2 0 1 1 2.829 2.828l1.767-1.768a2 2 0 1 1 2.829 2.829z"/>',
  // Lucide `flame` (lucide-react 0.475.0).
  'Fire Station':
    '<path d="M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.072-2.143-.224-4.054 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.153.433-2.294 1-3a2.5 2.5 0 0 0 2.5 2.5z"/>',
};

/** A plain map pin, for a category nobody has drawn yet. Mirrors `AMENITY_FALLBACK_STYLE`. */
export const AMENITY_FALLBACK_ICON =
  '<path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0z"/><circle cx="12" cy="10" r="3"/>';

export function amenityIcon(category: string): string {
  return AMENITY_CATEGORY_ICON[category] ?? AMENITY_FALLBACK_ICON;
}

/**
 * Builds the `<svg>` markup for a marker.
 *
 * `stroke-linecap`/`linejoin` are round to match Lucide's own rendering -- without them the thinner
 * paths (the plane, the cart) develop visible mitre spikes at this size.
 */
export function amenityIconSvg(category: string, size = 13, color = '#ffffff'): string {
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 24 24" ` +
    `fill="none" stroke="${color}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" ` +
    `aria-hidden="true" focusable="false">${amenityIcon(category)}</svg>`
  );
}
