package com.example.philview_mobile.util

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class ListingAccessTest {
    @Test
    fun restrictsEveryStatusButAvailableExceptForTheHolder() {
        assertFalse(isListingRestricted("a", "Available"))
        assertTrue(isListingRestricted("r", "Reserved"))
        assertTrue(isListingRestricted("s", "Sold"))
        assertFalse(isListingRestricted("r", "Reserved", setOf("r")))
    }

    @Test
    fun scheduleReservationOrPaymentMakesAHolderRefundDoesNot() {
        val ids = heldPropertyIds(
            listOf("sched", ""),
            listOf("res" to "reservation", "pay" to "payment", "ref" to "refund", "adj" to "adjustment")
        )
        assertEquals(setOf("sched", "res", "pay"), ids)
    }

    @Test
    fun noticeMatchesWeb() {
        // Pinned identically in the web repo's src/__tests__/listingAccess.test.ts.
        assertEquals(
            "This property is no longer available. For details, contact the Philstar office.",
            TAKEN_LISTING_NOTICE
        )
    }
}
