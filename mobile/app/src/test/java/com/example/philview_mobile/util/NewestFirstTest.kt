package com.example.philview_mobile.util

import com.google.firebase.Timestamp
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test
import java.util.Date

class NewestFirstTest {
    private data class Row(val id: String, val createdAt: Long?)

    @Test
    fun `the newest record comes first`() {
        val rows = listOf(Row("old", 1_000), Row("new", 3_000), Row("mid", 2_000))
        assertEquals(listOf("new", "mid", "old"), rows.newestFirst { it.createdAt }.map { it.id })
    }

    @Test
    fun `records with no time go last and keep their order`() {
        val rows = listOf(Row("x", null), Row("a", 1_000), Row("y", 0), Row("z", -5))
        assertEquals(listOf("a", "x", "y", "z"), rows.newestFirst { it.createdAt }.map { it.id })
    }

    @Test
    fun `equal times keep their incoming order`() {
        val rows = listOf(Row("first", 5), Row("second", 5))
        assertEquals(listOf("first", "second"), rows.newestFirst { it.createdAt }.map { it.id })
    }

    @Test
    fun `timeOf reads every stored shape web reads`() {
        assertEquals(5_000L, timeOf(Timestamp(5, 0)))
        assertEquals(7L, timeOf(Date(7)))
        assertEquals(9L, timeOf(9L))
        assertNull(timeOf(0))
        assertEquals(0L, timeOf("1970-01-01T00:00:00Z"))
        assertEquals(3_000L, timeOf(mapOf("seconds" to 3)))
        assertNull(timeOf("not a date"))
        assertNull(timeOf(null))
    }

    @Test
    fun `recordTime takes the first readable field in web's order`() {
        assertEquals(2_000L, recordTime(mapOf("createdAt" to null, "requestedAt" to 2_000L, "updatedAt" to 9_000L)))
        assertEquals(4_000L, recordTime(mapOf("updatedAt" to 4_000L, "joinDate" to 1L)))
        assertEquals(0L, recordTime(null))
        assertEquals(0L, recordTime(emptyMap()))
    }

    @Test
    fun `a booking's visit date is never when it was made, but an inquiry's date is`() {
        assertEquals(0L, recordTime(mapOf("date" to "2026-12-01", "time" to "10:00")))
        assertEquals(parseTimestampString("2026-12-01"), recordTime(mapOf("date" to "2026-12-01")))
    }
}
