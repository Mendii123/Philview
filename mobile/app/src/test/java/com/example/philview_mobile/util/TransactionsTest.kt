package com.example.philview_mobile.util

import com.example.philview_mobile.model.UserTransaction
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * B54. These are the real verification for the transactions rewire: live Firestore holds zero
 * `transactions` documents, so the path cannot be exercised end-to-end on a device.
 */
class TransactionsTest {

    private fun tx(label: String, amount: Double, date: String = "2026-08-16") =
        UserTransaction(id = label, label = label, amount = amount, date = date)

    private val collectionRows = listOf(tx("Aug payment", -5000.0, "2026-08-10"))
    private val legacyRows = listOf(tx("Legacy payment", -1000.0, "2026-01-05"))

    // --- source precedence ----------------------------------------------

    @Test
    fun `prefers the collection when it has rows`() {
        val result = selectTransactions(
            collection = collectionRows,
            isCollectionLoaded = true,
            legacy = legacyRows,
            isLegacyLoaded = true
        )
        assertEquals(TransactionSource.COLLECTION, result.source)
        assertEquals(collectionRows, result.rows)
    }

    @Test
    fun `falls back to legacy only once the collection is loaded and empty`() {
        val result = selectTransactions(
            collection = emptyList(),
            isCollectionLoaded = true,
            legacy = legacyRows,
            isLegacyLoaded = true
        )
        assertEquals(TransactionSource.LEGACY, result.source)
        assertEquals(legacyRows, result.rows)
    }

    @Test
    fun `shows legacy rows while the collection is still loading rather than nothing`() {
        val result = selectTransactions(
            collection = emptyList(),
            isCollectionLoaded = false,
            legacy = legacyRows,
            isLegacyLoaded = true
        )
        assertEquals(TransactionSource.LEGACY, result.source)
        assertFalse("rows are on screen, so nothing is being claimed", result.isLoading)
    }

    @Test
    fun `a late collection snapshot overrides the legacy rows it replaces`() {
        val before = selectTransactions(emptyList(), false, legacyRows, true)
        val after = selectTransactions(collectionRows, true, legacyRows, true)
        assertEquals(TransactionSource.LEGACY, before.source)
        assertEquals(TransactionSource.COLLECTION, after.source)
    }

    @Test
    fun `source is NONE only when both stores are loaded and empty`() {
        val result = selectTransactions(emptyList(), true, emptyList(), true)
        assertEquals(TransactionSource.NONE, result.source)
        assertTrue(result.rows.isEmpty())
    }

    // --- the loading rule (Q34 / B54 ordering hazard) --------------------

    @Test
    fun `is loading while nothing has reported`() {
        val result = selectTransactions(emptyList(), false, emptyList(), false)
        assertTrue(result.isLoading)
    }

    @Test
    fun `is still loading when the collection is empty but the user doc has not reported`() {
        val result = selectTransactions(emptyList(), true, emptyList(), false)
        assertTrue(
            "the legacy array could still supply rows, so emptiness is not yet knowable",
            result.isLoading
        )
    }

    @Test
    fun `is still loading when the user doc is empty but the collection has not reported`() {
        val result = selectTransactions(emptyList(), false, emptyList(), true)
        assertTrue(result.isLoading)
    }

    @Test
    fun `stops loading once both stores report empty, so the empty state is honest`() {
        val result = selectTransactions(emptyList(), true, emptyList(), true)
        assertFalse(result.isLoading)
    }

    @Test
    fun `never reports loading while it has rows to show`() {
        val result = selectTransactions(collectionRows, true, emptyList(), false)
        assertFalse(result.isLoading)
    }

    // --- limiting --------------------------------------------------------

    @Test
    fun `limit truncates the rows but totalCount reports the untruncated size`() {
        val many = (1..30).map { tx("Payment $it", -100.0) }
        val result = selectTransactions(many, true, emptyList(), true, limit = 5)
        assertEquals(5, result.rows.size)
        assertEquals("See all has to know there is more behind it", 30, result.totalCount)
    }

    @Test
    fun `a null limit returns every row`() {
        val many = (1..30).map { tx("Payment $it", -100.0) }
        val result = selectTransactions(many, true, emptyList(), true, limit = null)
        assertEquals(30, result.rows.size)
        assertEquals(30, result.totalCount)
    }

    @Test
    fun `a limit larger than the row count is not an error`() {
        val result = selectTransactions(collectionRows, true, emptyList(), true, limit = 50)
        assertEquals(1, result.rows.size)
        assertEquals(1, result.totalCount)
    }

    // --- totals must describe the rows on screen -------------------------

    @Test
    fun `credits and debits are summed from the collection when the collection wins`() {
        val rows = listOf(tx("Credit", 2000.0), tx("Debit", -500.0))
        val result = selectTransactions(
            collection = rows,
            isCollectionLoaded = true,
            legacy = legacyRows,
            isLegacyLoaded = true,
            legacyCredits = 999_999.0,
            legacyDebits = -999_999.0
        )
        assertEquals(2000.0, result.credits, 0.001)
        assertEquals(-500.0, result.debits, 0.001)
    }

    @Test
    fun `credits and debits come from the user document when legacy wins`() {
        val result = selectTransactions(
            collection = emptyList(),
            isCollectionLoaded = true,
            legacy = legacyRows,
            isLegacyLoaded = true,
            legacyCredits = 1200.0,
            legacyDebits = -300.0
        )
        assertEquals(1200.0, result.credits, 0.001)
        assertEquals(-300.0, result.debits, 0.001)
    }

    @Test
    fun `stored totals still show when there are no rows at all`() {
        val result = selectTransactions(
            collection = emptyList(),
            isCollectionLoaded = true,
            legacy = emptyList(),
            isLegacyLoaded = true,
            legacyCredits = 500.0,
            legacyDebits = -250.0
        )
        assertEquals(TransactionSource.NONE, result.source)
        assertEquals(500.0, result.credits, 0.001)
        assertEquals(-250.0, result.debits, 0.001)
    }

    // --- ordering is the repository's job, not this function's -----------

    @Test
    fun `the newest entered row lists first, payment date breaking a tie`() {
        val first = tx("First month", 196_864.71, "2026-10-12").copy(enteredAtMs = 1_000)
        val second = tx("Second month", 196_864.71, "2026-10-12").copy(enteredAtMs = 2_000)
        val down = tx("Down payment", 2_608_000.0, "2026-10-09").copy(enteredAtMs = 500)
        // Bench, 2026-11-09: a back-dated row entered last is the newest record, so it is on top.
        val reservation = tx("Reservation", 50_000.0, "2026-10-05").copy(enteredAtMs = 3_000)
        val sameEntryLater = tx("Adjustment", 10.0, "2026-10-20").copy(enteredAtMs = 500)
        assertEquals(
            listOf(reservation, second, first, sameEntryLater, down),
            listOf(reservation, first, down, sameEntryLater, second).sortedWith(TRANSACTIONS_NEWEST_FIRST)
        )
    }

    @Test
    fun `neither source is re-sorted`() {
        val unsorted = listOf(
            tx("Oldest", -100.0, "2026-01-01"),
            tx("Newest", -200.0, "2026-12-31")
        )
        val fromCollection = selectTransactions(unsorted, true, emptyList(), true)
        val fromLegacy = selectTransactions(emptyList(), true, unsorted, true)
        assertEquals(unsorted, fromCollection.rows)
        assertEquals(unsorted, fromLegacy.rows)
    }

    @Test
    fun `a voided row stays listed but does not count (team QA batch 6, QF-11)`() {
        val rows = listOf(
            tx("Payment", 10_000.0),
            UserTransaction(id = "v", label = "Voided payment", amount = 5_000.0, date = "2026-08-16", status = "voided"),
            tx("Refund", -1_000.0)
        )
        val result = selectTransactions(collection = rows, isCollectionLoaded = true, legacy = emptyList(), isLegacyLoaded = true)
        assertEquals(3, result.rows.size)
        assertEquals(10_000.0, result.credits, 0.0)
        assertEquals(-1_000.0, result.debits, 0.0)
    }
}
