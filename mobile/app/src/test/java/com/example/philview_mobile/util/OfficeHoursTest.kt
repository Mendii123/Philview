package com.example.philview_mobile.util

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.time.LocalDateTime

/** Mirrors web `appointmentSlot.test.ts` (mock defense 2026-10-21: Philip booked 2:00 AM). */
class OfficeHoursTest {
    // Wednesday 2026-10-21, 10:00.
    private val now = LocalDateTime.of(2026, 10, 21, 10, 0)

    @Test
    fun weekdayInsideOfficeHoursAndLaterIsAccepted() {
        assertNull(appointmentSlotProblem("2026-10-21", "10:30", now))
        assertNull(appointmentSlotProblem("2026-10-23", "08:00", now))
        assertNull(appointmentSlotProblem("2026-10-23", "17:00", now))
    }

    @Test
    fun outsideHoursAndWeekendsAreRefused() {
        for ((date, time) in listOf("2026-10-28" to "02:00", "2026-10-28" to "07:59", "2026-10-28" to "17:30", "2026-10-24" to "10:00", "2026-10-25" to "10:00")) {
            assertTrue("$date $time", appointmentSlotProblem(date, time, now)!!.contains("office hours"))
        }
    }

    @Test
    fun pastTimesAndBadInputAreRefused() {
        assertTrue(appointmentSlotProblem("2026-10-21", "09:30", now)!!.contains("already passed"))
        assertEquals("Please choose a valid date and time.", appointmentSlotProblem("", "10:00", now))
        assertEquals("Please choose a valid date and time.", appointmentSlotProblem("2026-10-28", null, now))
    }
}
