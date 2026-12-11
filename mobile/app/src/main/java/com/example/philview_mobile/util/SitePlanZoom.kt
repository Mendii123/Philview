package com.example.philview_mobile.util

/**
 * When the "Malolos Heights" caption is drawn over the site plan. **Mirrors web's
 * `src/lib/sitePlanZoom.ts`** with no build-time link: keep the two values equal.
 *
 * Bench, 2026-10-03: once you zoom in to look at the estate the caption should go, and come back
 * when you zoom out. At zoom 15 the ~360 m estate is about 78 dp across and the caption already
 * covers most of the parcels. Below `ESTATE_DETAIL_MIN_ZOOM` (14) the tappable badge carries the
 * name instead, so the caption only ever shows between 14 and 15.
 */
const val ESTATE_LABEL_HIDE_ZOOM = 15f

fun showsEstateLabel(zoom: Float): Boolean = zoom < ESTATE_LABEL_HIDE_ZOOM
