package com.example.philview_mobile.util

import com.example.philview_mobile.model.Lot
import com.example.philview_mobile.model.LotStatus
import com.example.philview_mobile.model.Property
import com.example.philview_mobile.model.WishlistEntry

/**
 * The result of joining a customer's saved property ids against the live catalog.
 *
 * [missingCount] is carried out of the join rather than dropped because a saved
 * property that no longer exists in `properties` would otherwise vanish without
 * a word -- the "collapse a failure into nothing" shape this project has paid for
 * in B33/B34, A5 and `observeFurnitureCatalog`. The customer saved five and sees
 * three; the screen owes them the sentence explaining the other two.
 */
data class WishlistSelection(
    val properties: List<Property>,
    val missingCount: Int,
    /** Those ids, so the customer can clear them: a delisted save has no card to carry a heart. */
    val missingIds: List<String> = emptyList()
) {
    val isEmpty: Boolean get() = properties.isEmpty() && missingCount == 0

    /** Everything saved has left the catalog: nothing to list, but a note still owed. */
    val onlyMissing: Boolean get() = properties.isEmpty() && missingCount > 0
}

/**
 * Resolves saved wishlist entries into renderable properties, newest save first.
 *
 * Ordering rules mirror `orderFurnitureCatalog()`'s, for the same reason: Firestore
 * rows reach Android carrying ISO strings, stringified `Timestamp`s and plain dates,
 * so the one string -> epoch cascade in [parseTimestampString] is the only parser
 * allowed to have an opinion about them.
 *
 * - Newest `savedAt` first.
 * - An entry whose `savedAt` is blank or unparseable **sorts last rather than being
 *   dropped**. A customer's save is not invalidated by a timestamp we cannot read.
 * - A duplicate property id keeps the first entry seen, so a stray second document
 *   cannot render the same card twice.
 */
fun selectWishlistProperties(
    entries: List<WishlistEntry>,
    properties: List<Property>
): WishlistSelection {
    if (entries.isEmpty()) return WishlistSelection(properties = emptyList(), missingCount = 0)

    val byId = properties.associateBy { it.id }
    val seen = mutableSetOf<String>()
    val ordered = entries
        .filter { it.propertyId.isNotBlank() && seen.add(it.propertyId) }
        .sortedWith(
            compareByDescending<WishlistEntry> { parseTimestampString(it.savedAt) != null }
                .thenByDescending { parseTimestampString(it.savedAt) ?: 0L }
        )

    val resolved = ordered.mapNotNull { byId[it.propertyId] }
    val missingIds = ordered.map { it.propertyId }.filter { it !in byId }
    return WishlistSelection(
        properties = resolved,
        missingCount = missingIds.size,
        missingIds = missingIds
    )
}

/**
 * Whether [propertyId] is currently saved.
 *
 * A single call site for the predicate so the card's icon and the toggle's write
 * can never disagree about what "saved" means -- the same reason `hasEditorEntry()`
 * exists after B59 found three hand-written answers to one question.
 */
fun List<WishlistEntry>.containsProperty(propertyId: String): Boolean =
    propertyId.isNotBlank() && any { it.propertyId == propertyId }

/**
 * The saved parcels the Saved screen lists (web Q87 L12).
 *
 * Same rule as web's Saved page: only parcels still AVAILABLE are shown, and the ones that are not
 * are COUNTED rather than dropped, so a customer who saved three and sees two is told why. Listed in
 * [savedLotIds]' order, newest save first as `listenSavedLots` delivers it (2026-11-09; web still
 * lists them in plan order).
 */
data class SavedLotsSelection(
    val lots: List<Lot>,
    val unavailableCount: Int
)

fun selectSavedLots(savedLotIds: Set<String>, lots: List<Lot>): SavedLotsSelection {
    val byId = lots.associateBy { it.id }
    val shown = savedLotIds.mapNotNull { byId[it] }.filter { it.status == LotStatus.Available }
    return SavedLotsSelection(lots = shown, unavailableCount = savedLotIds.size - shown.size)
}
