package com.example.philview_mobile.util

import com.example.philview_mobile.model.Appointment
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.time.LocalDateTime

class AppointmentsTest {

    private val now: LocalDateTime = LocalDateTime.of(2026, 8, 11, 12, 0)

    private fun appointment(
        id: String,
        date: String,
        time: String = "10:00",
        status: String = "pending"
    ) = Appointment(
        id = id,
        userId = "u1",
        clientName = "Maria Santos",
        clientEmail = "demo+client@philview.local",
        propertyId = "n/a",
        propertyName = "General Inquiry",
        date = date,
        time = time,
        status = status,
        type = "Residential Consultation"
    )

    @Test
    fun `a slot earlier today is past`() {
        assertTrue(isAppointmentPast("2026-08-11", "09:00", now))
    }

    @Test
    fun `a slot later today is not past`() {
        assertFalse(isAppointmentPast("2026-08-11", "18:00", now))
    }

    @Test
    fun `yesterday is past and tomorrow is not`() {
        assertTrue(isAppointmentPast("2026-08-10", "23:59", now))
        assertFalse(isAppointmentPast("2026-08-12", "00:01", now))
    }

    @Test
    fun `a missing time is treated as end of day, so today stays upcoming`() {
        assertFalse(isAppointmentPast("2026-08-11", "", now))
        assertTrue(isAppointmentPast("2026-08-10", "", now))
    }

    @Test
    fun `an unparseable date is never treated as past`() {
        // Safe failure: an appointment we cannot place in time must not vanish from the
        // customer's view. Showing it is recoverable; hiding it silently is not.
        assertFalse(isAppointmentPast("", "10:00", now))
        assertFalse(isAppointmentPast("not-a-date", "10:00", now))
    }

    @Test
    fun `an unparseable time falls back to end of day rather than failing the whole check`() {
        assertFalse(isAppointmentPast("2026-08-11", "half past ten", now))
        assertTrue(isAppointmentPast("2026-08-09", "half past ten", now))
    }

    @Test
    fun `selectNextAppointment picks the earliest future slot, not the earliest overall`() {
        // This is B42 exactly: the old code took the first of an ascending sort, so the
        // stalest appointment won.
        val past = appointment("past", "2026-07-28")
        val soon = appointment("soon", "2026-08-12")
        val later = appointment("later", "2026-09-01")
        val next = selectNextAppointment(listOf(past, later, soon), now)
        assertEquals("soon", next?.id)
    }

    @Test
    fun `selectNextAppointment returns null when everything is in the past`() {
        val next = selectNextAppointment(
            listOf(appointment("a", "2026-07-28"), appointment("b", "2026-08-01")),
            now
        )
        assertNull(next)
    }

    @Test
    fun `selectNextAppointment does not assume the input is sorted`() {
        val next = selectNextAppointment(
            listOf(appointment("c", "2026-12-01"), appointment("a", "2026-08-20"), appointment("b", "2026-09-05")),
            now
        )
        assertEquals("a", next?.id)
    }

    @Test
    fun `selectNextAppointment breaks a same-day tie on time`() {
        val late = appointment("late", "2026-08-12", "16:00")
        val early = appointment("early", "2026-08-12", "08:00")
        assertEquals("early", selectNextAppointment(listOf(late, early), now)?.id)
    }

    @Test
    fun `selectNextAppointment returns null for an empty list`() {
        assertNull(selectNextAppointment(emptyList(), now))
    }

    @Test
    fun `appointmentSlotKey sorts blanks last so an undated appointment does not lead`() {
        val dated = appointment("dated", "2026-08-20", "09:00")
        val undated = appointment("undated", "", "")
        assertTrue(appointmentSlotKey(dated) < appointmentSlotKey(undated))
    }

    @Test
    fun `selectPreviousAppointment returns the most recent past appointment`() {
        val older = appointment("older", "2026-04-13", "11:00", status = "completed")
        val newer = appointment("newer", "2026-05-20", "10:00", status = "completed")
        assertEquals("newer", selectPreviousAppointment(listOf(older, newer), now)?.id)
    }

    @Test
    fun `selectPreviousAppointment accepts a past confirmed appointment`() {
        val confirmed = appointment("confirmed", "2026-04-13", "11:00", status = "confirmed")
        assertEquals("confirmed", selectPreviousAppointment(listOf(confirmed), now)?.id)
    }

    @Test
    fun `selectPreviousAppointment never presents a cancellation as the last appointment`() {
        val cancelled = appointment("cancelled", "2026-05-31", "10:00", status = "cancelled")
        val kept = appointment("kept", "2026-04-13", "11:00", status = "completed")
        // The cancellation is more recent and must still lose to the older kept appointment.
        assertEquals("kept", selectPreviousAppointment(listOf(cancelled, kept), now)?.id)
    }

    @Test
    fun `selectPreviousAppointment returns null when every past appointment was cancelled`() {
        val cancelled = appointment("cancelled", "2026-05-31", "10:00", status = "cancelled")
        val declined = appointment("declined", "2026-05-20", "16:00", status = "declined")
        assertNull(selectPreviousAppointment(listOf(cancelled, declined), now))
    }

    @Test
    fun `selectPreviousAppointment ignores a past appointment that was never confirmed`() {
        val stalePending = appointment("stale", "2026-04-13", "11:00", status = "pending")
        assertNull(selectPreviousAppointment(listOf(stalePending), now))
    }

    @Test
    fun `selectPreviousAppointment ignores an upcoming appointment`() {
        val upcoming = appointment("upcoming", "2026-08-20", "09:00", status = "confirmed")
        val past = appointment("past", "2026-04-13", "11:00", status = "confirmed")
        assertEquals("past", selectPreviousAppointment(listOf(upcoming, past), now)?.id)
    }

    @Test
    fun `selectPreviousAppointment returns null for an empty list`() {
        assertNull(selectPreviousAppointment(emptyList(), now))
    }

    @Test
    fun `an undated appointment can never lead the descending sort`() {
        // appointmentSlotKey sends a blank date to "9999-12-31", which sorts last ascending but
        // would sort FIRST here. It is unreachable only because isAppointmentPast refuses to call
        // an unparseable date past. This pins that, so relaxing the past-check fails loudly.
        val undated = appointment("undated", "", "", status = "completed")
        val real = appointment("real", "2026-04-13", "11:00", status = "completed")
        assertEquals("real", selectPreviousAppointment(listOf(undated, real), now)?.id)
        assertNull(selectPreviousAppointment(listOf(undated), now))
    }

    // --- Reschedule from the Appointments screen (team QA 2026-10-19) ---

    @Test
    fun `an upcoming pending or confirmed appointment can be rescheduled`() {
        assertTrue(canRescheduleAppointment(appointment("p", "2026-08-12", status = "Pending"), now))
        assertTrue(canRescheduleAppointment(appointment("c", "2026-08-12", status = "Confirmed"), now))
    }

    @Test
    fun `a cancelled, completed or past appointment cannot be rescheduled`() {
        assertFalse(canRescheduleAppointment(appointment("x", "2026-08-12", status = "Cancelled"), now))
        assertFalse(canRescheduleAppointment(appointment("d", "2026-08-12", status = "Completed"), now))
        assertFalse(canRescheduleAppointment(appointment("old", "2026-08-10", status = "Confirmed"), now))
    }

    @Test
    fun `a reschedule into the past or without a valid slot is refused`() {
        assertEquals("Please select a new date.", rescheduleSlotError("", "10:00", now))
        assertEquals("Please enter a valid time, e.g. 2:30.", rescheduleSlotError("2026-08-12", null, now))
        assertEquals(
            "Please choose a date and time that has not passed.",
            rescheduleSlotError("2026-08-11", "09:00", now)
        )
        assertNull(rescheduleSlotError("2026-08-11", "15:00", now))
    }

    @Test
    fun `typed 12-hour times round-trip through the canonical 24-hour value`() {
        assertEquals("14:30", parseStrictTimeInput("2:30", isPm = true))
        assertEquals("00:05", parseStrictTimeInput("12:05", isPm = false))
        assertNull(parseStrictTimeInput("13:00", isPm = false))
        assertNull(parseStrictTimeInput("2:3", isPm = false))
        assertEquals("2:30" to true, to12HourTimeInput("14:30"))
        assertEquals("12:00" to false, to12HourTimeInput("00:00"))
    }

    @Test
    fun `one live appointment per slot, and a cancelled one frees it`() {
        val held = listOf(
            appointment("a", "2026-11-09", status = "Pending"),
            appointment("b", "2026-11-10", status = "Cancelled")
        )
        assertTrue(hasOwnAppointmentAt(held, "2026-11-09", "10:00"))
        assertFalse(hasOwnAppointmentAt(held, "2026-11-09", "11:00"))
        assertFalse(hasOwnAppointmentAt(held, "2026-11-10", "10:00"))
        assertEquals("You already have an appointment at that date and time.", APPOINTMENT_SLOT_TAKEN)
    }
}
