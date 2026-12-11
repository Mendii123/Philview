package com.example.philview_mobile.util

import com.example.philview_mobile.model.PropertyIntent

/** Projection used by the actual chat handler, kept separate from Compose and networking. */
fun chatPropertyIntent(name: String?, payload: Map<String, Any?>?): PropertyIntent? {
    fun text(key: String): String? = (payload?.get(key) as? String)?.trim()?.takeIf { it.isNotEmpty() }
    return when (name) {
        "filter_properties" -> PropertyIntent(
            searchQuery = text("query") ?: text("location"),
            filterType = text("type") ?: text("category"),
            filterStatus = text("status"),
            openMap = text("viewMode") == "map"
        )
        "clear_property_filters" -> PropertyIntent(reset = true)
        "set_view_mode" -> PropertyIntent(openMap = (text("mode") ?: text("viewMode")) == "map")
        "show_property" -> PropertyIntent(
            propertyId = text("propertyId"),
            query = text("propertyName") ?: text("query"),
            openAr = payload?.get("openAr") == true,
            openSchedule = payload?.get("openSchedule") == true,
            openDetails = true
        )
        "close_property" -> PropertyIntent()
        else -> null
    }
}
