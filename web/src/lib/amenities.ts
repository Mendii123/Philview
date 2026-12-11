/**
 * The nearby establishments PMDI listed for Malolos Heights Estate, placed on the ground.
 *
 * **Source: `Nearby Establishments and amenities.xlsx` (Bench's `map info` folder) — Category, Name
 * and Distance, and NO coordinates.** Each was geocoded once, offline, and the result is committed
 * here rather than looked up at runtime: 31 geocoder round-trips on every map mount would be slow,
 * rate-limited, and would need `nominatim.openstreetmap.org` in the browser's `connect-src`.
 *
 * ## How the coordinates were validated, because "first result" would have been wrong
 *
 * Names like `Jollibee`, `McDonald's` or `7-Eleven` have dozens of branches in Bulacan, so taking a
 * geocoder's first hit scatters pins across the province — and it did: the first pass put *Hapchan*
 * 27 km away and *Shakey's* 30 km away.
 *
 * **The spreadsheet's own Distance column is the control.** Every candidate was scored by how well
 * its straight-line distance from the estate matched the stated one, and the nearest match won.
 *
 * **The stated distances are ROAD distances, not straight-line**, which is why every accepted entry
 * sits slightly *closer* than its label says — a real road never runs straighter than the crow
 * flies. An entry was accepted only when the geocoded point lies between 40% and 120% of the stated
 * distance, i.e. a road-detour factor no worse than ~2.5x. Anything shorter than that means a
 * different branch was matched, not a windy road. **That rule was chosen before seeing which
 * entries it would reject** — the tolerance was not widened to make failures pass.
 *
 * ## The last six rows (D4) came from Google Maps, 2026-09-30, and two of PMDI's figures were wrong
 *
 * OpenStreetMap could not place six rows (wrong branches, or not mapped at all), so they stayed
 * absent -- a missing pin beats a wrong one -- until Bench asked for them to be placed by hand. Each
 * was looked up on Google Maps from the estate, one result per name, and checked against the same
 * 40-120% rule:
 *
 * | Row | Google Maps match | Distance used |
 * |---|---|---|
 * | SNR Malolos | "S&R Membership Shopping - Malolos", MacArthur Hwy -- the only S&R in Malolos | **3.5 km**, Google's driving distance. PMDI's sheet says 7.9 km, which no S&R fits |
 * | Shakey's Pizza Parlor | the branch beside the McDonald's already listed | 0.6 km (PMDI) |
 * | NLEX Tabang Exit | "Tabang Exit", MacArthur Hwy, Guiguinto | 1.8 km (PMDI) |
 * | Anytime Fitness Gym | the Sunoria Plaza branch | **3.9 km**, Google's driving distance. PMDI's "36.6 km" reads as a typo for 3.66, which this branch fits and the nearer one (2.3 km) does not |
 * | HMG Fitness Center | the only match, MacArthur Hwy, Malolos | 4.8 km (PMDI) |
 * | Guiguinto Fire Station | the only match, category "Fire station" | 1.1 km (PMDI) -- the ONE entry under the 40% floor (0.36): the estate's roads make the drive 2.8 km for 0.4 km as the crow flies. Exempted by name in the tests, with that reason |
 *
 * So `distanceKm` is PMDI's figure everywhere except those two, where it is Google's and the row
 * says so. If PMDI supplies corrected figures, they replace these.
 *
 * **MIRRORED ON ANDROID** in `util/Amenities.kt` (mobile `c2b3793`), which copied these coordinates
 * rather than re-geocoding -- so a data edit here is an edit there too, in the same pass.
 */

export type Amenity = {
  name: string;
  category: string;
  /** Kilometres from the estate, **as PMDI stated them** (road distance). Shown to the buyer. */
  distanceKm: number;
  lat: number;
  lng: number;
};

export const AMENITIES: readonly Amenity[] = [
  { name: "Puregold", category: "Mall/Supermarket", distanceKm: 1.6, lat: 14.8412971, lng: 120.8622881 },
  { name: "Robinson's Malolos", category: "Mall/Supermarket", distanceKm: 4.3, lat: 14.8497215, lng: 120.8232985 },
  { name: "Vista Mall", category: "Mall/Supermarket", distanceKm: 8.4, lat: 14.8753341, lng: 120.7967813 },
  // PMDI's sheet: 7.9 km. 3.5 km is Google's driving distance to the only S&R in Malolos (D4).
  { name: "S&R Malolos", category: "Mall/Supermarket", distanceKm: 3.5, lat: 14.8447783, lng: 120.8396993 },
  { name: "Malolos Provincial Hospital", category: "Hospital", distanceKm: 5.8, lat: 14.8586846, lng: 120.8164953 },
  { name: "Tikay Elementary School", category: "School/University", distanceKm: 0.8, lat: 14.840947, lng: 120.8541955 },
  { name: "Marcelo H. Del Pilar National High School", category: "School/University", distanceKm: 2.8, lat: 14.8414965, lng: 120.8387409 },
  { name: "Bulacan State University - Malolos", category: "School/University", distanceKm: 6.0, lat: 14.8581299, lng: 120.8142423 },
  { name: "Ganchan", category: "Food and Dining", distanceKm: 0.55, lat: 14.8394688, lng: 120.8571732 },
  { name: "Hapchan", category: "Food and Dining", distanceKm: 0.6, lat: 14.8398185, lng: 120.8578842 },
  { name: "McDonald's", category: "Food and Dining", distanceKm: 0.6, lat: 14.8399554, lng: 120.8573659 },
  { name: "Starbucks", category: "Food and Dining", distanceKm: 0.65, lat: 14.8397463, lng: 120.8582949 },
  { name: "Jollibee", category: "Food and Dining", distanceKm: 0.8, lat: 14.8417723, lng: 120.8614493 },
  { name: "Shakey's Pizza Parlor", category: "Food and Dining", distanceKm: 0.6, lat: 14.8394355, lng: 120.85746 },
  { name: "Mercury Drugstore", category: "Drugstore", distanceKm: 1.6, lat: 14.8281684, lng: 120.8739871 },
  { name: "Uncle John's", category: "Convenience Store", distanceKm: 0.75, lat: 14.8411423, lng: 120.8615562 },
  { name: "7-Eleven", category: "Convenience Store", distanceKm: 3.2, lat: 14.8666642, lng: 120.8603673 },
  { name: "DJ Paradise Resort", category: "Amenities", distanceKm: 3.3, lat: 14.8451001, lng: 120.8380097 },
  { name: "Philippine Arena", category: "Amenities", distanceKm: 14.2, lat: 14.7934514, lng: 120.9535653 },
  { name: "McArthur Highway", category: "Road/Highway", distanceKm: 0.6, lat: 14.8389602, lng: 120.8604177 },
  { name: "NLEX Tabang Exit", category: "Road/Highway", distanceKm: 1.8, lat: 14.8372841, lng: 120.8693182 },
  // PMDI's sheet: 36.6 km, read as a typo for 3.66. 3.9 km is Google's driving distance (D4).
  { name: "Anytime Fitness Gym", category: "Gym", distanceKm: 3.9, lat: 14.8285155, lng: 120.881424 },
  { name: "HMG Fitness Center", category: "Gym", distanceKm: 4.8, lat: 14.8514055, lng: 120.8186188 },
  { name: "RCBC", category: "Bank/ATM", distanceKm: 3.0, lat: 14.8272183, lng: 120.8738071 },
  { name: "Eastwest Bank", category: "Bank/ATM", distanceKm: 4.5, lat: 14.8503987, lng: 120.8213607 },
  { name: "Holy Family Parish Church", category: "Church", distanceKm: 2.3, lat: 14.840969, lng: 120.8674756 },
  { name: "Malolos Cathedral", category: "Church", distanceKm: 6.5, lat: 14.8424529, lng: 120.811576 },
  { name: "Caltex Gas Station", category: "Gas Station", distanceKm: 0.7, lat: 14.8391251, lng: 120.8586801 },
  { name: "New Manila International Airport (SOON)", category: "Airport", distanceKm: 12.5, lat: 14.737922, lng: 120.8715506 },
  { name: "Malolos Police Station", category: "Police Station", distanceKm: 6.5, lat: 14.862293, lng: 120.809566 },
  { name: "Guiguinto Fire Station", category: "Fire Station", distanceKm: 1.1, lat: 14.8381189, lng: 120.8619512 },
] as const;

/**
 * Per-category marker styling.
 *
 * **The glyph is a short label, never an emoji.** Emoji render at wildly different sizes across
 * platforms and would make the markers look like Google's own POI pins, which is the one thing
 * these must NOT look like — the point is that a buyer can tell PMDI's list apart from whatever
 * Google happens to label on the same tile.
 */
export const AMENITY_CATEGORY_STYLE: Record<string, { glyph: string; color: string }> = {
  'Mall/Supermarket': { glyph: 'MALL', color: '#7C3AED' },
  Hospital: { glyph: 'HOSP', color: '#DC2626' },
  'School/University': { glyph: 'EDU', color: '#2563EB' },
  'Food and Dining': { glyph: 'FOOD', color: '#EA580C' },
  Drugstore: { glyph: 'RX', color: '#0891B2' },
  'Convenience Store': { glyph: '24H', color: '#0D9488' },
  Amenities: { glyph: 'REC', color: '#DB2777' },
  'Road/Highway': { glyph: 'ROAD', color: '#475569' },
  'Bank/ATM': { glyph: 'BANK', color: '#15803D' },
  Church: { glyph: 'CHRC', color: '#9333EA' },
  'Gas Station': { glyph: 'FUEL', color: '#B45309' },
  Airport: { glyph: 'AIR', color: '#0369A1' },
  'Police Station': { glyph: 'POL', color: '#1E3A8A' },
  Gym: { glyph: 'GYM', color: '#4D7C0F' },
  'Fire Station': { glyph: 'FIRE', color: '#BE123C' },
};

/** Fallback so an unlisted category still renders rather than crashing or vanishing. */
export const AMENITY_FALLBACK_STYLE = { glyph: 'PIN', color: '#334155' };

export function amenityStyle(category: string): { glyph: string; color: string } {
  return AMENITY_CATEGORY_STYLE[category] ?? AMENITY_FALLBACK_STYLE;
}

/** Distinct categories present in the data, in the order the markers are declared. */
export function amenityCategories(list: readonly Amenity[] = AMENITIES): string[] {
  const seen: string[] = [];
  for (const a of list) {
    if (!seen.includes(a.category)) seen.push(a.category);
  }
  return seen;
}
