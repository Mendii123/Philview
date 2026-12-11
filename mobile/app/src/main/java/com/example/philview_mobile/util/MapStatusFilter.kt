package com.example.philview_mobile.util

/**
 * The estate map's status filter (team QA 2026-10-26): Available / Reserved / Sold toggles that hide
 * or show house pins and parcels alike. Mirror of web `src/lib/mapStatusFilter.ts`. Houses spell the
 * status capitalised and lots lower-case, so the match ignores case. A status outside the three (a
 * lot's `not-available`) is always drawn.
 */
val MAP_STATUS_FILTERS = listOf("Available", "Reserved", "Sold")

fun isStatusShown(status: String?, shown: Set<String>): Boolean {
    val match = MAP_STATUS_FILTERS.firstOrNull { it.equals(status?.trim().orEmpty(), ignoreCase = true) }
    return match == null || match in shown
}
