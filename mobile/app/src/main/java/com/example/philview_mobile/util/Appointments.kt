package com.example.philview_mobile.util

import com.example.philview_mobile.model.Appointment
import java.time.DayOfWeek
import java.time.LocalDate
import java.time.LocalDateTime
import java.time.LocalTime

/**
 * True when an appointment's scheduled slot has already passed.
 *
 * Two deliberate choices:
 * - A blank or unparseable date returns **false**. An appointment that cannot be placed in time
 *   must never be quietly dropped out of a customer's view; showing it is the safe failure.
 * - A missing or unparseable time is treated as end of day, so a same-day appointment stays
 *   upcoming until that day is over rather than expiring at midnight.
 */
fun isAppointmentPast(
    date: String,
    time: String,
    now: LocalDateTime = LocalDateTime.now()
): Boolean {
    val day = runCatching { LocalDate.parse(date.trim()) }.getOrNull() ?: return false
    val slot = runCatching { LocalTime.parse(time.trim()) }.getOrNull() ?: LocalTime.MAX
    return LocalDateTime.of(day, slot).isBefore(now)
}

fun isAppointmentPast(
    appointment: Appointment,
    now: LocalDateTime = LocalDateTime.now()
): Boolean = isAppointmentPast(appointment.date, appointment.time, now)

/**
 * The appointment a customer should be shown as their next one: the earliest slot that has not
 * already passed.
 *
 * Returns null when every candidate is in the past, so the caller renders its empty state
 * instead of presenting a stale appointment as "next". That was B42 — the previous code took
 * `pendingAppointments.firstOrNull()` from an *ascending* sort, so the staler an appointment
 * got the more prominently it was featured as "Next appointment".
 *
 * Does not assume the input is sorted.
 */
fun selectNextAppointment(
    appointments: List<Appointment>,
    now: LocalDateTime = LocalDateTime.now()
): Appointment? = appointments
    .filter { !isAppointmentPast(it, now) }
    .minByOrNull { appointmentSlotKey(it) }

/**
 * The customer's most recent appointment, for the case where nothing is upcoming.
 *
 * A Dashboard that only says "nothing coming up" tells a customer with months of history that the
 * app has forgotten them, so the section falls back to showing what actually happened last.
 *
 * **A cancelled or declined slot is deliberately not a candidate.** Only `confirmed` and
 * `completed` count. Presenting a cancellation as the customer's last appointment would be a claim
 * the data does not support — someone whose only history is three cancellations would be told they
 * were last seen on one of them. A past `pending` is excluded for the same reason: it was never
 * confirmed, so nothing is known to have happened.
 *
 * Returns null when there is no such appointment, so a genuinely first-time customer still gets the
 * plain empty state rather than an empty labelled block.
 *
 * **Two properties inherited from [isAppointmentPast] are load-bearing here, not incidental.** An
 * unparseable date is never "past", so a broken row can never be selected as a previous
 * appointment — it stays visible as upcoming instead, which is the safe direction. And *because*
 * of that, this descending sort can never be led by [appointmentSlotKey]'s blank-date sentinel
 * (`9999-12-31`), which sorts last ascending but would sort **first** here. Both are pinned by
 * tests; do not relax the past-check without re-reading that second one.
 */
fun selectPreviousAppointment(
    appointments: List<Appointment>,
    now: LocalDateTime = LocalDateTime.now()
): Appointment? = appointments
    .filter {
        val status = it.status.lowercase()
        (status == "confirmed" || status == "completed") && isAppointmentPast(it, now)
    }
    .maxByOrNull { appointmentSlotKey(it) }

/**
 * Sortable "date time" key. Blank parts sort last so an appointment missing a date does not
 * jump to the front of an ascending list.
 */
fun appointmentSlotKey(appointment: Appointment): String {
    val dateValue = appointment.date.ifBlank { "9999-12-31" }
    val timeValue = appointment.time.ifBlank { "23:59" }
    return "$dateValue $timeValue"
}

/**
 * Whether the customer may move this appointment to a new slot from the Appointments screen.
 *
 * Only a Pending or Confirmed one that has not already passed. web's `appointmentOwnerReschedule()`
 * rule does not look at the old status, so this is the only thing keeping a Cancelled or Completed
 * appointment from being revived as Pending.
 */
fun canRescheduleAppointment(
    appointment: Appointment,
    now: LocalDateTime = LocalDateTime.now()
): Boolean {
    val status = appointment.status.trim().lowercase()
    return (status == "pending" || status == "confirmed") && !isAppointmentPast(appointment, now)
}

/**
 * Why a reschedule cannot be sent yet, or null when it can. [time24] is the canonical "HH:mm" from
 * [parseStrictTimeInput], null when the typed time was invalid.
 */
fun rescheduleSlotError(
    date: String,
    time24: String?,
    now: LocalDateTime = LocalDateTime.now()
): String? = when {
    date.isBlank() -> "Please select a new date."
    time24 == null -> "Please enter a valid time, e.g. 2:30."
    runCatching { LocalDate.parse(date.trim()) }.isFailure -> "Please select a new date."
    isAppointmentPast(date, time24, now) -> "Please choose a date and time that has not passed."
    else -> officeHoursProblem(date, time24)
}

/** Web's `APPOINTMENT_SLOT_TAKEN`, same literal. */
const val APPOINTMENT_SLOT_TAKEN = "You already have an appointment at that date and time."

/** The customer's own live appointment in this slot, web's `hasOwnAppointmentAt()`. A cancelled or finished one frees it. */
fun hasOwnAppointmentAt(appointments: List<Appointment>, date: String, time: String): Boolean =
    appointments.any { it.date == date && it.time == time && (it.status == "Pending" || it.status == "Confirmed") }

/** PMDI's office hours (mock defense 2026-10-21); web's `OFFICE_HOURS_TEXT` in `appointmentTime.ts`. */
const val OFFICE_HOURS_TEXT = "Monday to Friday, 8:00 AM to 5:00 PM"

/**
 * Why [date] at [time24] ("HH:mm") is outside office hours, or null when it is inside them. Mirrors web
 * `appointmentSlotProblem()`; `firestore.rules` refuses the same write from any client, so an older APK
 * gets permission-denied instead of a 2:00 AM booking (Philip made one during the mock defense).
 */
fun officeHoursProblem(date: String, time24: String?): String? {
    val day = runCatching { LocalDate.parse(date.trim()) }.getOrNull()
    val parts = time24?.split(":").orEmpty()
    val minutes = parts.getOrNull(0)?.toIntOrNull()?.let { h -> parts.getOrNull(1)?.toIntOrNull()?.let { h * 60 + it } }
    if (day == null || minutes == null) return "Please choose a valid date and time."
    val weekend = day.dayOfWeek == DayOfWeek.SATURDAY || day.dayOfWeek == DayOfWeek.SUNDAY
    return if (weekend || minutes < 8 * 60 || minutes > 17 * 60) {
        "Our office hours are $OFFICE_HOURS_TEXT. Please choose a time within them."
    } else null
}

/**
 * The first day an appointment can still be booked (team QA 2026-10-25, web `firstBookableDate()`): today
 * while a slot is left (the last one is 5:00 PM), otherwise the next weekday; never a weekend. The date
 * picker disables every day before it and every Saturday and Sunday.
 */
fun firstBookableDate(now: LocalDateTime = LocalDateTime.now()): LocalDate {
    var date = now.toLocalDate()
    if (!now.toLocalTime().isBefore(LocalTime.of(17, 0))) date = date.plusDays(1)
    while (date.dayOfWeek == DayOfWeek.SATURDAY || date.dayOfWeek == DayOfWeek.SUNDAY) date = date.plusDays(1)
    return date
}

fun isBookableDate(date: LocalDate, now: LocalDateTime = LocalDateTime.now()): Boolean =
    !date.isBefore(firstBookableDate(now)) && date.dayOfWeek != DayOfWeek.SATURDAY && date.dayOfWeek != DayOfWeek.SUNDAY

/** Office hours first, then not already past: every booking path checks this before writing. */
fun appointmentSlotProblem(date: String, time24: String?, now: LocalDateTime = LocalDateTime.now()): String? =
    officeHoursProblem(date, time24)
        ?: if (isAppointmentPast(date, time24.orEmpty(), now)) "That time has already passed. Please choose a later date or time." else null

/**
 * Splits a canonical 24-hour "HH:mm" value into what the typed time field shows: the 12-hour "h:mm"
 * text (no leading zero on the hour, matching `formatDisplayTime()`'s own style) and whether it is
 * PM. Used only to seed the field from a value set programmatically -- a chatbot prefill, a
 * post-submit reset, or the slot being rescheduled -- never from what the customer is typing.
 */
fun to12HourTimeInput(time24: String): Pair<String, Boolean> {
    val parts = time24.split(":")
    val hour24 = (parts.getOrNull(0)?.toIntOrNull() ?: 10).coerceIn(0, 23)
    val minute = (parts.getOrNull(1)?.toIntOrNull() ?: 0).coerceIn(0, 59)
    val isPm = hour24 >= 12
    val hour12 = when {
        hour24 == 0 -> 12
        hour24 > 12 -> hour24 - 12
        else -> hour24
    }
    return "$hour12:${minute.toString().padStart(2, '0')}" to isPm
}

/**
 * The strict inverse of [to12HourTimeInput]: parses what the customer typed into the canonical
 * 24-hour value Firestore expects, or null if it is not a valid time.
 *
 * Deliberately strict rather than lenient like `AppointmentsScreen`'s `normalizeTimeValue()` -- that
 * one makes sense of freeform chatbot text ("8pm", "14:00"); this one gates a manual Submit tap and
 * must reject anything ambiguous rather than guess at it. Requires exactly `h:mm` or `hh:mm`: hour
 * 1-12 with no leading zero, minute exactly two digits 00-59. AM/PM comes from the separate
 * selector, never from the typed text.
 */
fun parseStrictTimeInput(text: String, isPm: Boolean): String? {
    val match = Regex("^([1-9]|1[0-2]):([0-5][0-9])$").find(text.trim()) ?: return null
    val hour12 = match.groupValues[1].toInt()
    val minute = match.groupValues[2].toInt()
    val hour24 = (hour12 % 12) + if (isPm) 12 else 0
    return "${hour24.toString().padStart(2, '0')}:${minute.toString().padStart(2, '0')}"
}
