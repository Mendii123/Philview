/**
 * Address <-> coordinate lookup for the accountant's property form, via Nominatim (OpenStreetMap).
 *
 * Extracted from `AccountantDashboard.tsx` on 2026-09-13. Two reasons, both structural:
 * DEVELOPER_GUIDE.md's Data Access rule says external API calls belong in `src/lib/`, never inline in a
 * component; and `vitest.config.ts` runs `environment: 'node'` with no jsdom, so anything left
 * inside a `.tsx` cannot be unit-tested at all. Same move as `appointmentTime.ts`,
 * `chatWidgetActions.ts` and `propertyDetails.ts`.
 *
 * **`countrycodes=ph` on the forward lookup is a bug fix, not a tidy-up.** Without it, common
 * Philippine municipality names resolve to other countries — measured against the live API
 * on 2026-09-13:
 *
 *   "San Jose"     -> Santa Clara County, California, United States
 *   "Santa Cruz"   -> Santa Cruz de Tenerife, Canarias, Spain
 *   "San Fernando" -> Bahia de Cadiz, Andalucia, Spain
 *
 * All three name real Philippine municipalities (San Jose del Monte is in Bulacan, the estate's
 * own province; San Fernando is in adjacent Pampanga). With the restriction they return Nueva
 * Ecija, Laguna and Pampanga. The old query took the first global match with `limit=1` and no
 * disambiguation, wrote its lat/lng to Firestore, and **both platforms then drew that pin** —
 * Android does no geocoding of its own, so it can neither detect nor correct a bad coordinate.
 *
 * Not applied to the reverse lookup: that resolves one exact point, so a country filter cannot
 * improve the answer and can only turn a valid lookup into an empty one.
 *
 * If Philview ever lists outside the Philippines this constant is the single place to widen
 * (Nominatim accepts a comma-separated list, e.g. "ph,sg"), and the tests pin it so widening it
 * is a deliberate edit rather than a silent one.
 */

const NOMINATIM_BASE = 'https://nominatim.openstreetmap.org';

/** ISO-3166-1 alpha-2 codes the forward lookup is restricted to. See the file header. */
export const GEOCODING_COUNTRY_CODES = 'ph';

export type GeocodeResult = { lat: number; lng: number; address: string };

/** Built separately from the request so a test can assert the query without stubbing fetch. */
export function buildForwardGeocodeUrl(queryText: string): string {
  const params = new URLSearchParams({
    format: 'jsonv2',
    limit: '1',
    countrycodes: GEOCODING_COUNTRY_CODES,
    q: queryText,
  });
  return `${NOMINATIM_BASE}/search?${params.toString()}`;
}

export function buildReverseGeocodeUrl(lat: number, lng: number): string {
  const params = new URLSearchParams({
    format: 'jsonv2',
    lat: String(lat),
    lon: String(lng),
  });
  return `${NOMINATIM_BASE}/reverse?${params.toString()}`;
}

async function fetchJson(url: string, failureMessage: string): Promise<unknown> {
  const response = await fetch(url, { headers: { Accept: 'application/json' } });
  if (!response.ok) {
    throw new Error(failureMessage);
  }
  return response.json();
}

/**
 * Resolve a free-text address to a point. Returns `null` when there is no usable match, and
 * throws only when the request itself fails — the callers distinguish the two ("Address not
 * found…" vs "Could not resolve this map input right now").
 */
export async function geocodeAddress(queryText: string): Promise<GeocodeResult | null> {
  const payload = (await fetchJson(
    buildForwardGeocodeUrl(queryText),
    'Address lookup request failed'
  )) as Array<{ lat?: string; lon?: string; display_name?: string }>;

  if (!Array.isArray(payload) || payload.length === 0) return null;

  const first = payload[0];
  // Parsed with Number() and checked, not defaulted to 0: a `?? 0` here pins the null island
  // off West Africa, which renders as a perfectly ordinary-looking marker.
  const lat = Number(first.lat);
  const lng = Number(first.lon);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;

  return { lat, lng, address: first.display_name?.trim() ?? '' };
}

/** Resolve a point to a display address. Empty string when the point has no name. */
export async function reverseGeocode(lat: number, lng: number): Promise<string> {
  const payload = (await fetchJson(
    buildReverseGeocodeUrl(lat, lng),
    'Reverse geocoding request failed'
  )) as { display_name?: string };

  return payload.display_name?.trim() ?? '';
}
