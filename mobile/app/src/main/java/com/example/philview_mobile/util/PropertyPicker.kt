package com.example.philview_mobile.util

/**
 * The type-to-filter rule for the booking dialog's Property picker (`AppointmentsScreen`'s
 * `SearchablePropertyField`).
 *
 * QA #16 split each option into two lines -- the property name, then its location underneath --
 * where it used to be one "name - location" label that wrapped to three lines. The filter still
 * searches the same joined text, so typing a block, a lot or "Malolos" matches exactly what it
 * matched before the split, and a blank query shows everything.
 */
fun propertyOptionMatches(label: String, supporting: String?, query: String): Boolean {
    if (query.isBlank()) return true
    val searchable = if (supporting.isNullOrBlank()) label else "$label - $supporting"
    return searchable.contains(query, ignoreCase = true)
}

/**
 * An estate parcel in the same picker (2026-11-05, web's "Available estate lots" group). Its option id
 * carries this prefix so a lot id can never be read as a property id; the booking then writes
 * `propertyId = "n/a"` plus `lotId` / `lotLabel`, exactly as web does.
 */
const val LOT_OPTION_PREFIX = "lot:"

fun lotOptionId(lotId: String): String = LOT_OPTION_PREFIX + lotId

/** The lot id behind a picker option, or null for a property or "none". */
fun lotIdFromOption(optionId: String): String? =
    if (optionId.startsWith(LOT_OPTION_PREFIX)) optionId.removePrefix(LOT_OPTION_PREFIX).ifBlank { null } else null
