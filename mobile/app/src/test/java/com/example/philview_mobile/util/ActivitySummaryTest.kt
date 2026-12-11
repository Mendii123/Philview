package com.example.philview_mobile.util

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class ActivitySummaryTest {

    // --- inquiries -------------------------------------------------------

    @Test
    fun `inquiries counts new open and in progress as awaiting a reply`() {
        val summary = summarizeInquiries(listOf("new", "open", "in progress", "in-progress"))
        assertEquals(4, summary.total)
        assertEquals("4 awaiting a reply", summary.highlight)
    }

    @Test
    fun `inquiries does not count resolved or closed as awaiting`() {
        val summary = summarizeInquiries(listOf("resolved", "closed", "new"))
        assertEquals(3, summary.total)
        assertEquals("1 awaiting a reply", summary.highlight)
    }

    @Test
    fun `inquiries highlight is null when everything is answered`() {
        val summary = summarizeInquiries(listOf("resolved", "closed"))
        assertEquals(2, summary.total)
        assertNull(summary.highlight)
    }

    // --- document requests -----------------------------------------------

    @Test
    fun `documents prefer ready for pickup over items still being prepared`() {
        val summary = summarizeDocumentRequests(listOf("delivered", "requested", "approved"))
        assertEquals(3, summary.total)
        assertEquals("1 ready for pickup", summary.highlight)
    }

    @Test
    fun `documents fall back to being prepared when nothing is delivered`() {
        val summary = summarizeDocumentRequests(listOf("requested", "approved"))
        assertEquals("2 being prepared", summary.highlight)
    }

    @Test
    fun `documents ignore rejected for the highlight`() {
        val summary = summarizeDocumentRequests(listOf("rejected", "rejected"))
        assertEquals(2, summary.total)
        assertNull(summary.highlight)
    }

    // --- interior requests -------------------------------------------------

    @Test
    fun `interior names the Director as the reviewer rather than saying pending`() {
        val summary = summarizeInteriorRequests(listOf("Pending", "Approved"))
        assertEquals(2, summary.total)
        assertEquals("1 in Director review", summary.highlight)
    }

    @Test
    fun `interior falls back to approved when nothing is in review`() {
        val summary = summarizeInteriorRequests(listOf("Approved", "Approved", "Rejected"))
        assertEquals("2 approved", summary.highlight)
    }

    // --- the casing trap ---------------------------------------------------

    @Test
    fun `status matching is case insensitive across all three domains`() {
        // DocumentRequest defaults to lowercase "requested" while
        // InteriorRequest uses "Pending", and web writes both spellings.
        assertEquals("1 awaiting a reply", summarizeInquiries(listOf("NEW")).highlight)
        assertEquals("1 being prepared", summarizeDocumentRequests(listOf("REQUESTED")).highlight)
        assertEquals("1 in Director review", summarizeInteriorRequests(listOf("pending")).highlight)
    }

    @Test
    fun `surrounding whitespace does not defeat matching`() {
        assertEquals("1 in Director review", summarizeInteriorRequests(listOf("  Pending  ")).highlight)
    }

    // --- safe failure ------------------------------------------------------

    @Test
    fun `an unrecognised status counts toward the total but never drives a highlight`() {
        // Web may introduce a status this client has never heard of. Counting
        // it as "awaiting a reply" would state something untrue.
        val summary = summarizeInquiries(listOf("escalated-to-legal", "under-audit"))
        assertEquals(2, summary.total)
        assertNull(summary.highlight)
    }

    @Test
    fun `empty lists produce a zero total and no highlight`() {
        assertEquals(ActivitySummary(0, null), summarizeInquiries(emptyList()))
        assertEquals(ActivitySummary(0, null), summarizeDocumentRequests(emptyList()))
        assertEquals(ActivitySummary(0, null), summarizeInteriorRequests(emptyList()))
    }

    @Test
    fun `singular and plural read correctly`() {
        assertEquals("1 awaiting a reply", summarizeInquiries(listOf("new")).highlight)
        assertEquals("2 awaiting a reply", summarizeInquiries(listOf("new", "open")).highlight)
    }

    // --- unread badge -------------------------------------------------------

    @Test
    fun `unread notification count counts only the unread ones`() {
        assertEquals(2, unreadNotificationCount(listOf(false, true, false, true)))
        assertEquals(0, unreadNotificationCount(listOf(true, true)))
        assertEquals(0, unreadNotificationCount(emptyList()))
    }
}
