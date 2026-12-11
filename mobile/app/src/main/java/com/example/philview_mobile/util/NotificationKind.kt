package com.example.philview_mobile.util

/**
 * Notification types and their legend (mock defense 2026-10-21, M2: one icon per type, a key that
 * says what they mean, and an exclamation mark on anything important). Mirrors web
 * `src/lib/notificationKind.ts`; the tests on both sides are the only link.
 */
data class NotificationKindEntry(val type: String, val label: String)

val NOTIFICATION_KINDS = listOf(
    NotificationKindEntry("appointment", "Appointments"),
    NotificationKindEntry("inquiry", "Inquiries"),
    NotificationKindEntry("financial", "Payments and quotations"),
    NotificationKindEntry("payment_reminder", "Payment reminders"),
    NotificationKindEntry("document_request", "Document requests"),
    NotificationKindEntry("interior_request", "Interior designs"),
    NotificationKindEntry("account", "Accounts"),
    NotificationKindEntry("marketing_event", "Marketing calendar"),
    NotificationKindEntry("system", "Staff activity and other notices"),
)

/** `interior` is the older spelling of `interior_request`; anything unknown reads as a general notice. */
fun notificationKind(type: String): String {
    val lower = type.lowercase()
    if (lower == "interior") return "interior_request"
    // Older Android-only spelling for money notices.
    if (lower == "payment") return "financial"
    return if (NOTIFICATION_KINDS.any { it.type == lower }) lower else "system"
}

/** The Payments filter and the Balance destination: every money notice, whatever produced it. */
fun isMoneyNotification(type: String): Boolean =
    notificationKind(type) == "financial" || notificationKind(type) == "payment_reminder"

private val IMPORTANT_TITLE =
    Regex("\\b(rejected|declined|cancelled|canceled|failed|overdue|unconfirmed|due tomorrow|not saved)\\b", RegexOption.IGNORE_CASE)

fun isImportantNotification(type: String, title: String): Boolean =
    type.lowercase() == "payment_reminder" || IMPORTANT_TITLE.containsMatchIn(title)
