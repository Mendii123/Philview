package com.example.philview_mobile.util

import com.google.firebase.Timestamp
import java.util.Date

/**
 * Newest CREATED first, for every customer list (Bench, post-defense 2026-11-09: new data kept
 * appearing at the bottom). Mirrors web `src/lib/newestFirst.ts`, whose tests are the only link.
 *
 * Deliberately not used for reply threads (chat order), the printed statement's transactions
 * (chronological) or a schedule's periods (amortisation order).
 */

// `joinDate` dates an account; `date` is the day an inquiry was sent, read last -- and never on a
// record with a `time` slot, a booking, whose `date` is the VISIT day, not when it was made.
private val TIME_FIELDS = listOf("createdAt", "requestedAt", "submittedAt", "updatedAt", "joinDate", "date")

/** A stored time in ms -- a Timestamp, Date, ms number (> 0), ISO/date string or `{seconds}` map -- or null. */
fun timeOf(value: Any?): Long? = when (value) {
    is Timestamp -> value.toDate().time
    is Date -> value.time
    is Number -> value.toLong().takeIf { it > 0 }
    is String -> parseTimestampString(value)
    is Map<*, *> -> (value["seconds"] as? Number)?.let { it.toLong() * 1000 }
    else -> null
}

/** When a raw record was made, in ms: the first readable of [TIME_FIELDS] (`date` not a booking's); 0 if none. */
fun recordTime(fields: Map<String, Any?>?): Long {
    if (fields == null) return 0L
    for (key in TIME_FIELDS) {
        if (key == "date" && "time" in fields) continue
        timeOf(fields[key])?.let { return it }
    }
    return 0L
}

/** A copy, newest first by [time]; records with no time (null or <= 0) keep their order at the end. */
fun <T> List<T>.newestFirst(time: (T) -> Long?): List<T> =
    sortedByDescending { item -> time(item)?.takeIf { it > 0 } ?: 0L }
