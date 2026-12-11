import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  GEOCODING_COUNTRY_CODES,
  buildForwardGeocodeUrl,
  buildReverseGeocodeUrl,
  geocodeAddress,
  reverseGeocode,
} from '@/lib/geocoding';

/**
 * Why this file exists.
 *
 * `geocodeAddress()` and `reverseGeocode()` used to be inline `fetch` calls inside
 * `AccountantDashboard.tsx` (5,394 lines), which DEVELOPER_GUIDE.md's Data Access rule forbids
 * ("never write inline queries or API loader calls in components") and which the unit
 * suite cannot reach at all — `vitest.config.ts` runs `environment: 'node'` with no
 * jsdom, so nothing in a `.tsx` is testable. Extracting them is the same move already
 * made for `appointmentTime.ts`, `chatWidgetActions.ts` and `propertyDetails.ts`.
 *
 * The defect that prompted it, measured against the live Nominatim API on 2026-09-13
 * with the *old* unrestricted query:
 *
 *   "San Jose"     -> San Jose, Santa Clara County, California, United States
 *   "Santa Cruz"   -> Santa Cruz de Tenerife, Canarias, Espana
 *   "San Fernando" -> San Fernando, Bahia de Cadiz, Cadiz, Andalucia, Espana
 *
 * All three are real Philippine municipalities — San Jose del Monte is in **Bulacan**,
 * the thesis's own province, and San Fernando is in adjacent Pampanga. With
 * `countrycodes=ph` the same three queries return Nueva Ecija, Laguna and Pampanga.
 *
 * The failure is silent and it corrupts shared data: the accountant's property form
 * takes the first result (`limit=1`) with no disambiguation, writes `lat`/`lng` to
 * Firestore, and **both** web and Android then draw that pin. Android does no
 * geocoding of its own, so it cannot detect or correct a bad coordinate — it just
 * renders a Philippine property in California.
 */
describe('geocoding URL construction', () => {
  it('restricts forward geocoding to the Philippines', () => {
    const url = new URL(buildForwardGeocodeUrl('San Jose'));
    expect(url.searchParams.get('countrycodes')).toBe(GEOCODING_COUNTRY_CODES);
    expect(GEOCODING_COUNTRY_CODES).toBe('ph');
  });

  it('keeps the single-result and jsonv2 contract the callers rely on', () => {
    const url = new URL(buildForwardGeocodeUrl('Malolos Heights'));
    expect(url.searchParams.get('limit')).toBe('1');
    expect(url.searchParams.get('format')).toBe('jsonv2');
    expect(url.searchParams.get('q')).toBe('Malolos Heights');
  });

  it('encodes a query that would otherwise break the URL', () => {
    // An address with & and # is ordinary in the wild ("Unit 5 & 6, Blk #3").
    const raw = 'Unit 5 & 6, Blk #3, Malolos';
    const url = new URL(buildForwardGeocodeUrl(raw));
    expect(url.searchParams.get('q')).toBe(raw);
  });

  it('does NOT send countrycodes on reverse geocoding', () => {
    // Reverse geocoding resolves one exact point. A country filter there cannot improve
    // the answer and can only turn a valid lookup into an empty one.
    const url = new URL(buildReverseGeocodeUrl(14.8433, 120.8114));
    expect(url.searchParams.get('countrycodes')).toBeNull();
    expect(url.searchParams.get('lat')).toBe('14.8433');
    expect(url.searchParams.get('lon')).toBe('120.8114');
  });
});

describe('geocodeAddress', () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  const ok = (body: unknown) => ({ ok: true, json: async () => body });

  it('returns the first match with trimmed address', async () => {
    fetchMock.mockResolvedValue(
      ok([{ lat: '14.8433', lon: '120.8114', display_name: '  Malolos, Bulacan  ' }])
    );
    await expect(geocodeAddress('Malolos Heights')).resolves.toEqual({
      lat: 14.8433,
      lng: 120.8114,
      address: 'Malolos, Bulacan',
    });
  });

  it('calls the country-restricted endpoint', async () => {
    fetchMock.mockResolvedValue(ok([{ lat: '1', lon: '2', display_name: 'x' }]));
    await geocodeAddress('San Jose');
    expect(String(fetchMock.mock.calls[0][0])).toContain('countrycodes=ph');
  });

  it('returns null for no match rather than throwing', async () => {
    fetchMock.mockResolvedValue(ok([]));
    await expect(geocodeAddress('nowhere at all')).resolves.toBeNull();
  });

  it('returns null when the payload carries unusable coordinates', async () => {
    // Nominatim has returned a result object with a missing/!numeric lat before now;
    // the old inline version coerced that to 0 and would have pinned the null island.
    fetchMock.mockResolvedValue(ok([{ lat: 'not-a-number', lon: '120.8', display_name: 'x' }]));
    await expect(geocodeAddress('broken')).resolves.toBeNull();
  });

  it('throws on a non-ok response so the caller can show its own error', async () => {
    fetchMock.mockResolvedValue({ ok: false, json: async () => ({}) });
    await expect(geocodeAddress('anything')).rejects.toThrow(/Address lookup request failed/);
  });
});

describe('reverseGeocode', () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('returns the trimmed display name', async () => {
    fetchMock.mockResolvedValue({
      ok: true,
      json: async () => ({ display_name: '  Santor, Malolos, Bulacan  ' }),
    });
    await expect(reverseGeocode(14.8433, 120.8114)).resolves.toBe('Santor, Malolos, Bulacan');
  });

  it('returns an empty string when the point has no display name', async () => {
    fetchMock.mockResolvedValue({ ok: true, json: async () => ({}) });
    await expect(reverseGeocode(0, 0)).resolves.toBe('');
  });

  it('throws on a non-ok response', async () => {
    fetchMock.mockResolvedValue({ ok: false, json: async () => ({}) });
    await expect(reverseGeocode(1, 2)).rejects.toThrow(/Reverse geocoding request failed/);
  });
});
