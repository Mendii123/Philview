package com.example.philview_mobile.data.editor

import com.example.philview_mobile.model.FurnitureItem
import java.io.IOException
import kotlinx.coroutines.runBlocking
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertSame
import org.junit.Test

/**
 * Covers B62: the Unity launch used `observeFurnitureCatalog().first()`, which took Firestore's
 * cache-first emission and cancelled the flow before the server answered.
 *
 * ## What changed at Q60 (2026-09-15), and what deliberately did not
 *
 * The catalog was split across `furnitures` and a legacy singular `furniture` collection (B27),
 * so this reader took two sources and merged them. Production holds **no** `furniture` documents
 * — confirmed by listing the database's non-empty collections, not assumed — so the second source
 * is gone, along with the four tests that only described merging two collections
 * (`the primary entry wins`, `legacy-only entries are kept`, and the two failure cases phrased in
 * terms of one collection covering for the other).
 *
 * **Everything that was not actually about having two collections is kept**, because those are the
 * decisions that still hold with one:
 *
 *  - a read failure is **never** collapsed into "the catalog is empty" (B33/B34's rule);
 *  - an empty catalog is **not** an error, which is the other half of the same distinction;
 *  - ordering is by recency, with undated entries kept rather than dropped;
 *  - the ordering function is shared with the live listener so the two cannot drift.
 *
 * That last one is why `orderFurnitureCatalog` is still a separate function rather than inlined:
 * the live listener in `FirestoreRepository.listenFurnitureItems` calls the same one.
 */
class FurnitureCatalogReaderTest {

    private fun item(
        id: String,
        name: String = id,
        updatedAt: String = "",
        createdAt: String = ""
    ) = FurnitureItem(
        id = id,
        category = "Sofa",
        name = name,
        updatedAt = updatedAt,
        createdAt = createdAt
    )

    private class FakeSource(
        var items: List<FurnitureItem> = emptyList(),
        var error: Throwable? = null
    ) : FurnitureCatalogSource {
        var fetchCount = 0

        override suspend fun fetch(): List<FurnitureItem> {
            fetchCount++
            error?.let { throw it }
            return items
        }
    }

    // --- composition: what the one-shot read decides -------------------------------------------

    @Test
    fun `reads the collection once and returns its items`() = runBlocking {
        val primary = FakeSource(items = listOf(item("a"), item("b")))

        val result = FurnitureCatalogReader(primary).load()

        assertEquals(1, primary.fetchCount)
        assertEquals(listOf("a", "b"), result.data?.map { it.id })
        assertNull(result.error)
    }

    @Test
    fun `a failure is reported rather than collapsed into an empty catalog`() = runBlocking {
        // The distinction this pins is the whole reason FurnitureCatalogSource must THROW rather
        // than return an empty list: "nothing is in the catalog" and "the catalog could not be
        // read" are different facts, and the caller has to be able to tell the user which.
        val failure = IOException("collection unreadable")
        val primary = FakeSource(error = failure)

        val result = FurnitureCatalogReader(primary).load()

        assertEquals(emptyList<String>(), result.data?.map { it.id })
        assertSame(failure, result.error)
    }

    @Test
    fun `an empty catalog is not an error`() = runBlocking {
        // The other half of the same distinction, and the control for the test above: without
        // this, a reader that always reported an error would still pass it.
        val result = FurnitureCatalogReader(FakeSource()).load()

        assertEquals(emptyList<String>(), result.data?.map { it.id })
        assertNull(result.error)
    }

    // --- ordering: shared with the live listener, so it cannot drift ----------------------------

    @Test
    fun `entries are ordered by updatedAt, newest first`() {
        val ordered = orderFurnitureCatalog(
            listOf(
                item("older", updatedAt = "2026-08-01T00:00:00Z"),
                item("newer", updatedAt = "2026-08-20T00:00:00Z")
            )
        )

        assertEquals(listOf("newer", "older"), ordered.map { it.id })
    }

    @Test
    fun `createdAt is used when updatedAt is blank`() {
        val ordered = orderFurnitureCatalog(
            listOf(
                item("no-update", createdAt = "2026-08-20T00:00:00Z"),
                item("older-update", updatedAt = "2026-08-01T00:00:00Z")
            )
        )

        assertEquals(listOf("no-update", "older-update"), ordered.map { it.id })
    }

    @Test
    fun `entries with no usable timestamp sort last rather than being dropped`() {
        val ordered = orderFurnitureCatalog(
            listOf(
                item("undated"),
                item("unparseable", updatedAt = "not a date"),
                item("dated", updatedAt = "2026-08-01T00:00:00Z")
            )
        )

        assertEquals("dated", ordered.first().id)
        assertEquals(3, ordered.size)
        assertNotNull(ordered.firstOrNull { it.id == "undated" })
        assertNotNull(ordered.firstOrNull { it.id == "unparseable" })
    }

    @Test
    fun `a duplicate id keeps the first occurrence rather than the last`() {
        // Survives the merge removal on its own merit: one collection can still return two docs
        // with the same id if the catalog is edited badly, and the old merge relied on exactly
        // this LinkedHashMap behaviour to make `furnitures` win over the legacy copy.
        val ordered = orderFurnitureCatalog(
            listOf(item("shared", name = "Current"), item("shared", name = "Stale"))
        )

        assertEquals(1, ordered.size)
        assertEquals("Current", ordered.single().name)
    }
}
