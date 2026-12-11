package com.example.philview_mobile.util

import com.example.philview_mobile.model.Property

/**
 * `features` is a free-text CSV an accountant types on web (`AccountantDashboard`'s "Features
 * (comma-separated)" field) with no link to the structured spec fields beside it in the same form.
 * Nothing stops "2 Bedrooms" landing in `features` while the structured `bedrooms` field says 3 --
 * the property detail screen then shows both numbers at once, and they can disagree (B71).
 *
 * The structured field is always the source of truth, so an entry that merely restates a spec (in
 * agreement or not) carries no information the specs row doesn't already show and is dropped here
 * rather than displayed a second time. This is a display-time filter, not a data fix -- the
 * Firestore `features` array is untouched, so a re-render always reflects the current spec fields
 * even if the stored string is stale.
 *
 * **Mirrored on web** in `src/lib/propertyDetails.ts`, deliberately -- same patterns, same order.
 * No build-time link between the two; the tests on each side are the link.
 */
fun sanitizePropertyFeatures(property: Property): List<String> {
    return property.features.filterNot { isSpecShapedEntry(it) }
}

private val SPEC_ENTRY_PATTERNS = listOf(
    Regex("""^\d+(\.\d+)?\s*(bed\s*rooms?|bedrooms?|br)\b""", RegexOption.IGNORE_CASE),
    Regex(
        """^\d+(\.\d+)?\s*(bath\s*rooms?|bathrooms?|t\s*&\s*b|toilet\s*(and|&)\s*bath)\b""",
        RegexOption.IGNORE_CASE
    ),
    Regex(
        """^\d+(\.\d+)?\s*-?\s*(car\s*ports?|carports?|car\s*garages?|garages?|parking(\s*slots?)?)\b""",
        RegexOption.IGNORE_CASE
    ),
    Regex("""^\d+(\.\d+)?\s*(sq\.?\s*m\.?|sqm|square\s*meters?)\b""", RegexOption.IGNORE_CASE)
)

private fun isSpecShapedEntry(entry: String): Boolean {
    val trimmed = entry.trim()
    return SPEC_ENTRY_PATTERNS.any { it.containsMatchIn(trimmed) }
}

/**
 * The photos a property detail slider should page through: the primary `imageUrl` first, then
 * `images` (the gallery), blanks dropped and duplicates removed while keeping first-seen order --
 * mirrors web's `allImages` in `PropertyDetailPage.tsx` exactly, so the same property shows the same
 * photo set and order on both platforms. `images` is almost always empty today (B72) because the
 * accountant's edit form has no gallery upload; a single-photo property still returns a one-item list
 * so the caller never needs a separate "no gallery" branch.
 */
fun resolveGalleryImages(property: Property): List<String> {
    val seen = LinkedHashSet<String>()
    (listOf(property.imageUrl) + property.images).forEach { url ->
        val trimmed = url.trim()
        if (trimmed.isNotEmpty()) seen.add(trimmed)
    }
    return seen.toList()
}
