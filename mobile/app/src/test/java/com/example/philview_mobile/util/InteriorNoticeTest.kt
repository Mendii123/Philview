package com.example.philview_mobile.util

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/** Bench, 2026-10-03: one director notice per review, not one per resubmit. */
class InteriorNoticeTest {
    @Test
    fun `a first submission notifies the directors`() {
        assertTrue(shouldNotifyDirectorsOfInteriorSubmit(null))
    }

    @Test
    fun `a resubmit while still pending does not notify again`() {
        assertFalse(shouldNotifyDirectorsOfInteriorSubmit("Pending"))
        assertFalse(shouldNotifyDirectorsOfInteriorSubmit("pending"))
    }

    @Test
    fun `a resubmit after a decision starts a new review and notifies once`() {
        assertTrue(shouldNotifyDirectorsOfInteriorSubmit("Approved"))
        assertTrue(shouldNotifyDirectorsOfInteriorSubmit("Rejected"))
    }

    @Test
    fun `the request id is the doc id the web review card opens`() {
        assertEquals("u1_p9", interiorRequestDocId("u1", "p9"))
    }

    @Test
    fun `the per-floor summary is shown one line per floor`() {
        assertEquals(
            listOf("Floor 1: Bachelor Dresser — 1 item", "Floor 2: Bed — 1 item"),
            interiorSummaryLines("Floor 1: Bachelor Dresser — 1 item\n\n Floor 2: Bed — 1 item ")
        )
    }
}
