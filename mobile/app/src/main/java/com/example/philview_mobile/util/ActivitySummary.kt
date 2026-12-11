package com.example.philview_mobile.util

/**
 * What an Activity row says: how many items there are, and the one thing about
 * them most worth the customer's attention.
 *
 * These take a plain `List<String>` of statuses rather than the domain models
 * so the rules can be tested without constructing Firestore objects — the same
 * seam `Quotations.kt` and `Appointments.kt` use.
 *
 * **Status casing is inconsistent across the collections** — `DocumentRequest`
 * defaults to a lowercase `"requested"` while `InteriorRequest` uses
 * `"Pending"`, and the web app writes both — so every comparison here is
 * case-insensitive and trims. A status this client does not recognise is
 * counted in [ActivitySummary.total] but never drives a highlight: claiming
 * "3 awaiting a reply" because of a value we do not understand is worse than
 * saying nothing.
 */
data class ActivitySummary(
    val total: Int,
    val highlight: String?
)

private fun List<String>.countMatching(vararg statuses: String): Int {
    val wanted = statuses.map { it.lowercase() }.toSet()
    return count { it.trim().lowercase() in wanted }
}

private fun plural(count: Int, singular: String, pluralForm: String): String =
    if (count == 1) "$count $singular" else "$count $pluralForm"

/**
 * An inquiry is outstanding until staff resolve or close it. "In progress"
 * still counts as awaiting a reply from the customer's point of view — someone
 * is looking at it, but they have not answered yet.
 */
fun summarizeInquiries(statuses: List<String>): ActivitySummary {
    val awaiting = statuses.countMatching("new", "open", "in progress", "in-progress")
    return ActivitySummary(
        total = statuses.size,
        highlight = if (awaiting > 0) "$awaiting awaiting a reply" else null
    )
}

/**
 * "Delivered" wins over anything still in flight: a document the customer can
 * physically collect is more actionable than one being prepared.
 */
fun summarizeDocumentRequests(statuses: List<String>): ActivitySummary {
    val ready = statuses.countMatching("delivered")
    val inFlight = statuses.countMatching("requested", "approved")
    val highlight = when {
        ready > 0 -> plural(ready, "ready for pickup", "ready for pickup")
        inFlight > 0 -> "$inFlight being prepared"
        else -> null
    }
    return ActivitySummary(total = statuses.size, highlight = highlight)
}

/**
 * Interior designs are reviewed by the Director, so "Pending" means waiting on
 * that review rather than waiting on the customer. Naming the reviewer is the
 * point — "1 pending" tells the customer nothing about who has it.
 */
fun summarizeInteriorRequests(statuses: List<String>): ActivitySummary {
    val inReview = statuses.countMatching("pending")
    val approved = statuses.countMatching("approved")
    val highlight = when {
        inReview > 0 -> "$inReview in Director review"
        approved > 0 -> plural(approved, "approved", "approved")
        else -> null
    }
    return ActivitySummary(total = statuses.size, highlight = highlight)
}

/**
 * Unread count for the top-bar bell. Trivial, but it lives here so the badge
 * and any future "N unread" copy agree on what unread means.
 */
fun unreadNotificationCount(readFlags: List<Boolean>): Int = readFlags.count { !it }
