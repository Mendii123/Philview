package com.example.philview_mobile.util

import org.junit.Assert.*
import org.junit.Test

class ChatPropertyNavigationTest {
    @Test fun `named property opens details instead of only scrolling a list`() {
        val intent = chatPropertyIntent("show_property", mapOf("propertyId" to " house-1 "))!!
        assertEquals("house-1", intent.propertyId)
        assertTrue(intent.openDetails)
        assertFalse(intent.openAr)
        assertFalse(intent.openSchedule)
    }

    @Test fun `filter command carries every supported filter to the actual screen`() {
        val intent = chatPropertyIntent("filter_properties", mapOf("query" to "garden", "type" to "House and Lot", "status" to "Available", "viewMode" to "map"))!!
        assertEquals("garden", intent.searchQuery)
        assertEquals("House and Lot", intent.filterType)
        assertEquals("Available", intent.filterStatus)
        assertTrue(intent.openMap)
        assertNull(intent.query)
        assertFalse(intent.openDetails)
    }

    @Test fun `clear map and legacy view keys remain distinct from opening a listing`() {
        assertTrue(chatPropertyIntent("clear_property_filters", null)!!.reset)
        assertTrue(chatPropertyIntent("set_view_mode", mapOf("viewMode" to "map"))!!.openMap)
        assertFalse(chatPropertyIntent("set_view_mode", mapOf("mode" to "grid"))!!.openMap)
        assertNull(chatPropertyIntent("submit_appointment", null))
    }
}
