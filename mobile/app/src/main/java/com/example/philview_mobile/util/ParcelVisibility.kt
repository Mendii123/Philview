package com.example.philview_mobile.util

/** Bound synchronous SDK setters so a large estate cannot monopolize a filter's UI frame. */
const val PARCEL_VISIBILITY_UPDATES_PER_FRAME = 12

data class ParcelVisibilityUpdate(val id: String, val shown: Boolean)

/** Re-plan from the painted snapshot when a newer filter cancels a partially applied change. */
fun parcelVisibilityBatches(
    painted: Map<String, Boolean>,
    requested: Map<String, Boolean>,
    batchSize: Int = PARCEL_VISIBILITY_UPDATES_PER_FRAME
): List<List<ParcelVisibilityUpdate>> {
    require(batchSize > 0)
    return requested.entries.mapNotNull { (id, shown) ->
        if (painted[id] == shown) null else ParcelVisibilityUpdate(id, shown)
    }.chunked(batchSize)
}
