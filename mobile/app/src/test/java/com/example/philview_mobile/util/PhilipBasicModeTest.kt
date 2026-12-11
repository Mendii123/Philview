package com.example.philview_mobile.util

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotEquals
import org.junit.Test

class PhilipBasicModeTest {

    @Test
    fun `the notice is the exact sentence web shows`() {
        // Same literal as web's PHILIP_BASIC_MODE_NOTICE (src/lib/chatWidgetActions.ts). No build-time
        // link: change this, change web's constant and its test in the same pass.
        assertEquals(
            "Philip's smart replies aren't available right now, so this is a simpler answer. " +
                "Please try again later, or ask our team.",
            PHILIP_BASIC_MODE_NOTICE
        )
    }

    @Test
    fun `the notice never suggests anything was approved or done`() {
        val lower = PHILIP_BASIC_MODE_NOTICE.lowercase()
        listOf("approved", "confirmed", "done", "completed", "booked", "sent").forEach { word ->
            assertFalse("notice must not say '$word'", Regex("\\b$word\\b").containsMatchIn(lower))
        }
    }

    @Test
    fun `the header claims nothing before the first answer`() {
        assertEquals("Ready to help", philipHeaderStatus(null))
        assertNotEquals("Online", philipHeaderStatus(null))
    }

    @Test
    fun `the header says online only after a real answer`() {
        assertEquals("Online", philipHeaderStatus(false))
    }

    @Test
    fun `the header says so after a degraded or local answer`() {
        assertEquals("Simpler answers right now", philipHeaderStatus(true))
    }
}
