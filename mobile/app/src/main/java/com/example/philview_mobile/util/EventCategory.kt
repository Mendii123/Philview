package com.example.philview_mobile.util

/**
 * What a Venues & Events booking is for -- mirror of web's `src/lib/eventCategory.ts` (team QA
 * 2026-10-27, QC-14). Stored as `eventCategory` on the appointment and shown as a label on the
 * marketing coordinator's Appointments page. It does not route: every marketing booking lands on
 * Appointments (QE-4). Ids and labels must match web's `EVENT_CATEGORIES` / `EVENT_CATEGORY_LABELS`.
 */
val EVENT_CATEGORY_LABELS: Map<String, String> = linkedMapOf(
    "event" to "Event (a party, launch or gathering)",
    "venue_booking" to "Venue booking (reserve a place)",
    "consultation" to "Consultation (ask the marketing team)"
)

const val EVENT_CATEGORY_REQUIRED = "Please choose what the venues and events request is for."

/** The stored id, or null for anything web would not accept. */
fun parseEventCategory(value: String?): String? = value?.takeIf { it in EVENT_CATEGORY_LABELS }
