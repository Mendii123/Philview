package com.example.philview_mobile.util

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import java.time.LocalDate
import java.time.LocalDateTime

/** Mirrors web `appointmentBookableDate.test.ts` (team QA 2026-10-25). Times are Philippine local. */
class AppointmentBookableDateTest {
    @Test
    fun `today on a weekday before 5 PM, else the next weekday`() {
        assertEquals(LocalDate.parse("2026-10-26"), firstBookableDate(LocalDateTime.parse("2026-10-26T11:00")))
        assertEquals(LocalDate.parse("2026-10-27"), firstBookableDate(LocalDateTime.parse("2026-10-26T17:30")))
        assertEquals(LocalDate.parse("2026-10-26"), firstBookableDate(LocalDateTime.parse("2026-10-23T18:00")))
    }

    @Test
    fun `skips the weekend, including Saturday 10 PM from the QA report`() {
        assertEquals(LocalDate.parse("2026-10-26"), firstBookableDate(LocalDateTime.parse("2026-10-24T22:00")))
        assertEquals(LocalDate.parse("2026-10-26"), firstBookableDate(LocalDateTime.parse("2026-10-25T10:00")))
    }

    @Test
    fun `weekends and past days are not bookable`() {
        val now = LocalDateTime.parse("2026-10-26T09:00")
        assertTrue(isBookableDate(LocalDate.parse("2026-10-26"), now))
        assertFalse(isBookableDate(LocalDate.parse("2026-10-31"), now))
        assertFalse(isBookableDate(LocalDate.parse("2026-10-23"), now))
    }
}
