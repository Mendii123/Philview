package com.example.philview_mobile.util

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class RecordDatesTest {
    private val fmt: (Long) -> String = { "t$it" }

    @Test
    fun joinsTheStampsTheRecordHas() {
        assertEquals("Requested t1 · Resolved t3", lifecycleLine("Requested" to 1L, "Responded" to null, "Resolved" to 3L, format = fmt))
    }

    @Test
    fun nullWhenNothingIsStamped() {
        assertNull(lifecycleLine("Requested" to null, format = fmt))
    }

    @Test
    fun aRepeatedLabelShowsOnce() {
        assertEquals("Requested t1", lifecycleLine("Requested" to 1L, "Requested" to 2L, format = fmt))
    }
}
