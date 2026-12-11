package com.example.philview_mobile.util

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class EventCategoryTest {

    @Test
    fun `ids and labels match web's EVENT_CATEGORY_LABELS in order`() {
        assertEquals(listOf("event", "venue_booking", "consultation"), EVENT_CATEGORY_LABELS.keys.toList())
        assertEquals("Venue booking (reserve a place)", EVENT_CATEGORY_LABELS["venue_booking"])
    }

    @Test
    fun `only a known id is stored`() {
        assertEquals("consultation", parseEventCategory("consultation"))
        assertNull(parseEventCategory(""))
        assertNull(parseEventCategory("party"))
        assertNull(parseEventCategory(null))
    }
}
