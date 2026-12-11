/**
 * When the "Malolos Heights" caption is drawn over the site plan (web `SitePlanOverlay`, Android
 * `SitePlanMapLayers.kt`; no build-time link, so keep the two values equal).
 *
 * Bench, 2026-10-03: once you have zoomed in to look at the estate the caption should go, and come
 * back when you zoom out. At zoom 15 the ~360 m estate is about 78 px across, so the caption (about
 * 110 px wide) already covers most of the parcels; from there in, it is in the way rather than
 * helping anyone find the estate. Below `ESTATE_DETAIL_MIN_ZOOM` (14) the estate is a badge instead,
 * which carries its own name, so the caption only ever shows between 14 and 15.
 */
export const ESTATE_LABEL_HIDE_ZOOM = 15;

export function showsEstateLabel(zoom: number): boolean {
  return zoom < ESTATE_LABEL_HIDE_ZOOM;
}
