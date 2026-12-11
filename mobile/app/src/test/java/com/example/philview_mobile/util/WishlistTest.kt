package com.example.philview_mobile.util

import com.example.philview_mobile.model.Lot
import com.example.philview_mobile.model.LotStatus
import com.example.philview_mobile.model.Property
import com.example.philview_mobile.model.WishlistEntry
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class WishlistTest {

    private fun property(id: String, name: String = "Property $id") = Property(
        id = id,
        name = name,
        location = "Malolos Heights",
        price = 1_000_000.0,
        type = "House",
        status = "Available",
        imageUrl = ""
    )

    private fun entry(id: String, savedAt: String = "") =
        WishlistEntry(propertyId = id, savedAt = savedAt)

    @Test
    fun `no entries resolves to an empty selection`() {
        val selection = selectWishlistProperties(emptyList(), listOf(property("a")))

        assertTrue(selection.properties.isEmpty())
        assertEquals(0, selection.missingCount)
        assertTrue(selection.isEmpty)
    }

    @Test
    fun `entries resolve against the live catalog`() {
        val selection = selectWishlistProperties(
            entries = listOf(entry("a", "2026-09-01T10:00:00Z")),
            properties = listOf(property("a", "Le Top House"), property("b"))
        )

        assertEquals(listOf("Le Top House"), selection.properties.map { it.name })
        assertEquals(0, selection.missingCount)
    }

    @Test
    fun `newest save comes first`() {
        val selection = selectWishlistProperties(
            entries = listOf(
                entry("a", "2026-09-01T10:00:00Z"),
                entry("c", "2026-09-03T10:00:00Z"),
                entry("b", "2026-09-02T10:00:00Z")
            ),
            properties = listOf(property("a"), property("b"), property("c"))
        )

        assertEquals(listOf("c", "b", "a"), selection.properties.map { it.id })
    }

    @Test
    fun `an undated entry sorts last but is never dropped`() {
        val selection = selectWishlistProperties(
            entries = listOf(entry("a"), entry("b", "2026-09-02T10:00:00Z")),
            properties = listOf(property("a"), property("b"))
        )

        assertEquals(listOf("b", "a"), selection.properties.map { it.id })
        assertEquals(0, selection.missingCount)
    }

    @Test
    fun `an unparseable savedAt sorts last rather than dropping the save`() {
        val selection = selectWishlistProperties(
            entries = listOf(entry("a", "last tuesday"), entry("b", "2026-09-02T10:00:00Z")),
            properties = listOf(property("a"), property("b"))
        )

        assertEquals(listOf("b", "a"), selection.properties.map { it.id })
    }

    @Test
    fun `a plain date parses and orders like any other timestamp`() {
        val selection = selectWishlistProperties(
            entries = listOf(entry("a", "2026-09-01"), entry("b", "2026-09-03")),
            properties = listOf(property("a"), property("b"))
        )

        assertEquals(listOf("b", "a"), selection.properties.map { it.id })
    }

    @Test
    fun `a saved property missing from the catalog is counted, not silently dropped`() {
        val selection = selectWishlistProperties(
            entries = listOf(entry("a", "2026-09-01T10:00:00Z"), entry("gone", "2026-09-02T10:00:00Z")),
            properties = listOf(property("a"))
        )

        assertEquals(listOf("a"), selection.properties.map { it.id })
        assertEquals(1, selection.missingCount)
        // Named, not only counted: the Saved screen clears exactly these and never a listed save.
        assertEquals(listOf("gone"), selection.missingIds)
        assertFalse(selection.isEmpty)
    }

    @Test
    fun `a wishlist of only missing properties is not an empty wishlist`() {
        val selection = selectWishlistProperties(
            entries = listOf(entry("gone", "2026-09-02T10:00:00Z")),
            properties = emptyList()
        )

        assertTrue(selection.properties.isEmpty())
        assertEquals(1, selection.missingCount)
        assertFalse(selection.isEmpty)
        // ...but there is nothing left to show, so the screen draws its empty state WITH the note
        // (emulator UI audit, M3: the note alone above a blank list read as a failed load).
        assertTrue(selection.onlyMissing)
    }

    @Test
    fun `a wishlist with something left to show is not only-missing`() {
        assertFalse(WishlistSelection(properties = emptyList(), missingCount = 0).onlyMissing)
    }

    @Test
    fun `a duplicate entry renders one card`() {
        val selection = selectWishlistProperties(
            entries = listOf(entry("a", "2026-09-01T10:00:00Z"), entry("a", "2026-09-02T10:00:00Z")),
            properties = listOf(property("a"))
        )

        assertEquals(1, selection.properties.size)
        assertEquals(0, selection.missingCount)
    }

    @Test
    fun `a blank property id is ignored entirely`() {
        val selection = selectWishlistProperties(
            entries = listOf(entry(""), entry("a", "2026-09-01T10:00:00Z")),
            properties = listOf(property("a"))
        )

        assertEquals(listOf("a"), selection.properties.map { it.id })
        assertEquals(0, selection.missingCount)
    }

    @Test
    fun `containsProperty answers the save state`() {
        val entries = listOf(entry("a"), entry("b"))

        assertTrue(entries.containsProperty("a"))
        assertFalse(entries.containsProperty("c"))
    }

    @Test
    fun `containsProperty never reports a blank id as saved`() {
        assertFalse(listOf(entry("")).containsProperty(""))
        assertFalse(emptyList<WishlistEntry>().containsProperty("a"))
    }

    private fun lot(id: String, status: LotStatus = LotStatus.Available) = Lot(id = id, status = status)

    @Test
    fun `saved lots keep the saved order and show only parcels still available`() {
        val lots = listOf(lot("a"), lot("b", LotStatus.Sold), lot("c"), lot("d"))
        // The listener delivers the ids newest save first.
        val selection = selectSavedLots(linkedSetOf("c", "a", "b"), lots)
        assertEquals(listOf("c", "a"), selection.lots.map { it.id })
        assertEquals(1, selection.unavailableCount)
    }

    @Test
    fun `a saved lot that no longer exists is counted, not dropped silently`() {
        val selection = selectSavedLots(setOf("gone"), listOf(lot("a")))
        assertTrue(selection.lots.isEmpty())
        assertEquals(1, selection.unavailableCount)
        assertEquals(0, selectSavedLots(emptySet(), listOf(lot("a"))).unavailableCount)
    }
}
