import { useJsApiLoader, type Libraries } from '@react-google-maps/api';
import { useSyncExternalStore } from 'react';

export const GOOGLE_MAPS_API_KEY = process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY ?? '';
export const PHILVIEW_GOOGLE_MAPS_ID = 'philview-google-map';
// google.maps.marker.AdvancedMarkerElement refuses to render without a Map ID configured for
// vector rendering. `DEMO_MAP_ID` is Google's own documented placeholder for exactly this case
// (https://developers.google.com/maps/documentation/javascript/advanced-markers/migration) — it
// works with any API key but stamps a small "for development purposes only" watermark on the map.
// Set NEXT_PUBLIC_GOOGLE_MAPS_MAP_ID (a real Map ID created in Cloud Console > Google Maps
// Platform > Map Management) before using this in front of real customers/staff.
export const GOOGLE_MAPS_MAP_ID = process.env.NEXT_PUBLIC_GOOGLE_MAPS_MAP_ID || 'DEMO_MAP_ID';

/**
 * Where every Philview map opens.
 *
 * Malolos Heights Estate, Santor, Niugan, Malolos, Bulacan — the single subdivision this thesis
 * deployment covers. Coordinates resolved from Nominatim 2026-09-13, whose bounding box for the
 * estate is 14.8340328..14.8372549 / 120.8573907..120.8607485 — roughly 360 m across, which is
 * what zoom 16 is chosen for: the estate occupies a useful share of the viewport while the
 * surrounding roads and landmarks stay visible for orientation.
 *
 * **This replaced three constants that disagreed with each other**: the public/broker/client
 * browse map opened on Manila (14.5995, 120.9842 @ z11), Android's Properties map opened on the
 * *same* Manila pair, and the accountant's location picker opened near Malolos but ~5.9 km west
 * of the estate. One estate, one origin.
 *
 * **Mirrored in Android's `PropertiesScreen.kt` (`defaultMapCenter`/`defaultMapZoom`) with no
 * build-time link** — the `passwordPolicy.ts`/`PasswordPolicy.kt` arrangement. Change one, change
 * the other in the same pass, or the two platforms open on different places again.
 *
 * Note the browse map only *shows* this when it has nothing to fit to: `fitMapToProperties()`
 * overrides it with `fitBounds` whenever properties carry coordinates. So this constant becomes
 * the visible default exactly as property locations are constrained to the estate.
 */
export const MALOLOS_HEIGHTS_CENTER = { lat: 14.8357025, lng: 120.8592187 };
export const MALOLOS_HEIGHTS_ZOOM = 16;
const PHILVIEW_GOOGLE_MAPS_LIBRARIES: Libraries = ['maps', 'marker'];

// Google reports key/referrer/billing rejection separately from script loading errors.
// One owned callback supports multiple map consumers and restores an earlier handler on disposal.
// https://developers.google.com/maps/documentation/javascript/events#auth-errors
let authenticationFailed = false;
const authenticationListeners = new Set<() => void>();
let stopWatchingAuthentication: (() => void) | undefined;
const authenticationError = new Error('Google Maps authentication failed.');
const authenticationSnapshot = () => authenticationFailed;
const serverAuthenticationSnapshot = () => false;
function subscribeToAuthenticationFailure(notify: () => void) {
  authenticationListeners.add(notify);
  if (!stopWatchingAuthentication) {
    const target = window as Window & { gm_authFailure?: () => void };
    const previous = target.gm_authFailure;
    const handler = () => {
      authenticationFailed = true;
      authenticationListeners.forEach(listener => listener());
      previous?.();
    };
    target.gm_authFailure = handler;
    stopWatchingAuthentication = () => {
      if (target.gm_authFailure === handler) {
        if (previous) target.gm_authFailure = previous;
        else delete target.gm_authFailure;
      }
    };
  }
  return () => {
    authenticationListeners.delete(notify);
    if (!authenticationListeners.size) {
      stopWatchingAuthentication?.();
      stopWatchingAuthentication = undefined;
    }
  };
}

export function usePhilviewGoogleMapsLoader() {
  const authFailed = useSyncExternalStore(subscribeToAuthenticationFailure, authenticationSnapshot, serverAuthenticationSnapshot);
  const loader = useJsApiLoader({
    id: PHILVIEW_GOOGLE_MAPS_ID,
    googleMapsApiKey: GOOGLE_MAPS_API_KEY,
    libraries: PHILVIEW_GOOGLE_MAPS_LIBRARIES,
    language: 'en',
    // ccTLD bias for the Maps JS API. 'US' here was a default carried in when the loader was
    // unified (21cfa85); this app lists only Philippine property, so 'PH' is the honest value.
    // **It affects map label/border rendering only.** It does NOT control address lookup — that
    // goes through Nominatim in `src/lib/geocoding.ts`, which has its own `countrycodes=ph`
    // restriction. Changing one does not change the other; they are separate controls that
    // happen to share a purpose, and assuming otherwise is the easy mistake here.
    region: 'PH',
  });
  return { ...loader, isLoaded: loader.isLoaded && !authFailed, loadError: loader.loadError ?? (authFailed ? authenticationError : undefined) };
}

