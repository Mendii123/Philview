package com.example.philview_mobile.util

import java.text.NumberFormat
import java.time.Instant
import java.time.LocalDate
import java.time.LocalDateTime
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.util.Currency
import java.util.Locale

private val enPH = Locale("en", "PH")

fun formatCurrency(amount: Number): String {
    val formatter = NumberFormat.getCurrencyInstance(enPH)
    // Always two decimals, like web (respondent feedback 2026-10-27, item 11): "₱70.70", "₱0.00".
    formatter.maximumFractionDigits = 2
    formatter.minimumFractionDigits = 2
    return formatter.format(amount.toDouble())
}

// The locale defaults to en-PH, not the phone's: Android's ICU prints a PHP amount as "PHP0.00" under
// US English, so Balance read "PHP" while every other screen read "₱" (emulator UI audit, M3). The
// JVM formats both the same way, so FormattersTest pins the intent; the emulator is the real check.
fun formatCurrency(amount: Number, currencyCode: String, locale: Locale = enPH): String {
    val formatter = NumberFormat.getCurrencyInstance(locale)
    runCatching { formatter.currency = Currency.getInstance(currencyCode) }
    formatter.maximumFractionDigits = 2
    formatter.minimumFractionDigits = 2
    return formatter.format(amount.toDouble())
}

/**
 * A listing's price for a customer: 0 means none was published, never "₱0.00". Web's
 * `formatListingPrice()`, same literal.
 */
fun formatListingPrice(price: Number): String =
    if (price.toDouble() > 0) formatCurrency(price) else "Price not published"

fun initials(firstName: String, lastName: String): String {
    val first = firstName.firstOrNull()?.uppercaseChar() ?: ' '
    val last = lastName.firstOrNull()?.uppercaseChar() ?: ' '
    return "${first}${last}".trim()
}

/**
 * Customer-facing label for the team an inquiry was routed to.
 *
 * `department` is normalised to `broker` / `accountant` / `marketing` in `ChatbotScreen`
 * before the write, but inquiries created elsewhere (the web app) may carry anything or
 * nothing, so this never renders a raw stored value to a customer: an unrecognised
 * department falls back to a generic line, and an absent one returns null so the caller
 * omits the row entirely.
 */
fun formatInquiryDepartment(department: String?): String? {
    val normalized = department?.trim()?.takeIf { it.isNotBlank() } ?: return null
    val team = when (normalized.lowercase()) {
        "broker" -> "brokerage"
        "accountant" -> "accounting"
        "marketing" -> "marketing"
        else -> return "Routed to our team"
    }
    return "Routed to our $team team"
}

// Reader-facing dates, value for value with web's src/lib/dateFormat.ts (plan 2026-09-27, M2):
// day-first ("4 Sep 2026"), English month names whatever the phone's language, and Manila time --
// PMDI's records are Manila business, and one record must read the same on both platforms.
private val MANILA: ZoneId = ZoneId.of("Asia/Manila")
private val DATE_FORMAT: DateTimeFormatter = DateTimeFormatter.ofPattern("d MMM yyyy", Locale.ENGLISH)
private val DATE_TIME_FORMAT: DateTimeFormatter = DateTimeFormatter.ofPattern("d MMM yyyy, h:mm a", Locale.ENGLISH)

/** A stored calendar date ("2026-09-04"). No zone: a calendar date never shifts a day. */
fun formatDisplayDate(dateStr: String): String {
    return runCatching {
        LocalDate.parse(dateStr).format(DATE_FORMAT)
    }.getOrElse { dateStr }
}

/** An instant, shown on its Manila calendar day. */
fun formatDisplayDateMillis(epochMillis: Long): String =
    Instant.ofEpochMilli(epochMillis).atZone(MANILA).format(DATE_FORMAT)

/** An instant with its Manila clock time, like web's formatDateTime: "26 Sep 2026, 10:00 AM". */
fun formatDisplayDateTime(epochMillis: Long): String =
    Instant.ofEpochMilli(epochMillis).atZone(MANILA).format(DATE_TIME_FORMAT)

fun formatDisplayTime(timeStr: String): String {
    return runCatching {
        val parts = timeStr.split(":")
        val hour = parts[0].toInt()
        val minute = parts[1].toInt()
        val suffix = if (hour < 12) "AM" else "PM"
        val displayHour = when {
            hour == 0 -> 12
            hour > 12 -> hour - 12
            else -> hour
        }
        "$displayHour:${minute.toString().padStart(2, '0')} $suffix"
    }.getOrElse { timeStr }
}

/**
 * Parses a date/time **string** to epoch milliseconds, or `null` if it is blank or unrecognised.
 *
 * Firestore documents reach Android carrying timestamps in more than one shape: web writes
 * ISO-8601 strings, older Android writes stringified `Timestamp`s, and some legacy rows carry a
 * plain date. `FirestoreRepository.parseTimestamp` handles the non-string cases and delegates the
 * string cascade here, so there is exactly one answer to "what does this timestamp mean" rather
 * than a copy per caller.
 */
fun parseTimestampString(value: String): Long? {
    val trimmed = value.trim()
    if (trimmed.isBlank()) return null

    return runCatching { Instant.parse(trimmed).toEpochMilli() }.getOrNull()
        ?: runCatching {
            LocalDateTime.parse(trimmed).atZone(ZoneId.systemDefault()).toInstant().toEpochMilli()
        }.getOrNull()
        ?: runCatching {
            LocalDate.parse(trimmed).atStartOfDay(ZoneId.systemDefault()).toInstant().toEpochMilli()
        }.getOrNull()
}
