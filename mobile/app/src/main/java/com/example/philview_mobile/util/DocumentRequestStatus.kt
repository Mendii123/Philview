package com.example.philview_mobile.util

import com.example.philview_mobile.model.DocumentRequest

/**
 * Document request statuses on the customer side. **Mirrors web's `src/lib/documentRequests.ts`**
 * (`customerDocumentStatusLabel`, `cancelDocumentRequest`); the two test files pin the same cases.
 *
 * Bench, 2026-10-03: a customer may cancel only while the request is still `requested`. The rule in
 * `firestore.rules` (web repo) enforces the same thing and lets the cancel change only
 * `status`, `cancelledAt` and `updatedAt`.
 */
fun canCancelDocumentRequest(status: String): Boolean = status.equals("requested", ignoreCase = true)

/** Every status named. The old label fell through to "Delivered", so a cancelled request read as delivered. */
fun documentRequestStatusLabel(status: String): String =
    when (status.lowercase()) {
        "requested" -> "Awaiting review"
        "approved" -> "Approved — preparing"
        "rejected" -> "Rejected"
        "delivered" -> "Delivered"
        "cancelled" -> "Cancelled by you"
        else -> "Status unavailable"
    }

/**
 * What stops a request being sent (team QA 2026-11-01). Mirrors web's `documentRequestProblem()`:
 * "Other" says nothing without a note, and an identical request still waiting is a repeat.
 */
fun documentRequestProblem(documentType: String, notes: String, existing: List<DocumentRequest>): String? {
    val note = notes.trim()
    if (documentType == "Other" && note.isEmpty()) return "Please add a note saying which document you need."
    val repeat = existing.any { it.status == "requested" && it.documentType == documentType && it.notes.orEmpty().trim() == note }
    return if (repeat) "You already have this request waiting for our accountant." else null
}

/** The accountants' notice, word for word web's. */
fun documentCancellationMessage(customerName: String, documentType: String): String =
    "${customerName.ifBlank { "A customer" }} cancelled their request for a copy of: $documentType."
