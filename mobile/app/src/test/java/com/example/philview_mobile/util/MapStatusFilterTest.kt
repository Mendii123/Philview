package com.example.philview_mobile.util

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/** Mirror of web `mapStatusFilter.test.ts`, plus the legal pages' email links (team QA 2026-10-26). */
class MapStatusFilterTest {
    private val onlySold = setOf("Sold")

    @Test
    fun matchesHouseAndLotSpellingsAlike() {
        assertTrue(isStatusShown("Sold", onlySold))
        assertTrue(isStatusShown("sold", onlySold))
        assertFalse(isStatusShown("Available", onlySold))
        assertFalse(isStatusShown("reserved", onlySold))
    }

    @Test
    fun alwaysDrawsAStatusOutsideTheThree() {
        assertTrue(isStatusShown("not-available", emptySet()))
        assertTrue(isStatusShown(null, emptySet()))
    }

    @Test
    fun emailLinksSplitTheTextAroundEachAddress() {
        assertEquals(
            listOf("Write to " to false, "inquiries@philstarmarketing.com.ph" to true, " or call." to false),
            emailLinkParts("Write to inquiries@philstarmarketing.com.ph or call.")
        )
        assertEquals(listOf("No address here." to false), emailLinkParts("No address here."))
    }

    @Test
    fun aReleasedTransactionNoLongerHoldsTheHouse() {
        assertTrue(isHoldingTransaction("h", "payment", released = false))
        assertFalse(isHoldingTransaction("h", "payment", released = true))
        assertFalse(isHoldingTransaction("h", "refund", released = false))
        assertFalse(isHoldingTransaction("", "reservation", released = false))
    }
}
