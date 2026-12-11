package com.example.philview_mobile.util

import com.example.philview_mobile.model.Inquiry
import com.example.philview_mobile.model.UserProfile
import java.time.LocalDate

/** Any department value to one web's dashboards filter on; unknown or missing means broker. */
fun normalizeInquiryDepartment(raw: String?): String =
    when (raw?.trim()?.lowercase()) {
        "accountant" -> "accountant"
        "marketing" -> "marketing"
        else -> "broker"
    }

/**
 * The one shape of a customer inquiry, written only by Philip's `escalate_inquiry`. There is no
 * hand-written inquiry form (Bench, 2026-10-24): an inquiry is a question Philip could not answer
 * and forwarded, per the thesis scope (section 4.3), so a form beside him would bypass him.
 *
 * `userId` is the signed-in uid (web's create rule requires it) and `department` is always set,
 * because a missing one silently routes to broker. No `handledBy`: the rule refuses that key.
 */
fun newCustomerInquiry(
    user: UserProfile,
    message: String,
    department: String?,
    propertyId: String? = null,
    propertyName: String? = null,
    today: LocalDate = LocalDate.now()
): Inquiry = Inquiry(
    id = "",
    userId = user.id,
    clientName = listOf(user.firstName, user.lastName).filter { it.isNotBlank() }.joinToString(" "),
    clientEmail = user.email,
    propertyId = propertyId?.takeIf { it.isNotBlank() } ?: "n/a",
    propertyName = propertyName?.takeIf { it.isNotBlank() } ?: "General Inquiry",
    message = message.trim(),
    status = "New",
    date = today.toString(),
    response = null,
    department = normalizeInquiryDepartment(department)
)
