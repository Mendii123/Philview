package com.example.philview_mobile.util

/**
 * "Requested 21 Oct 2026, 5:56 PM · Resolved 22 Oct 2026, 9:10 AM" (mock defense 2026-10-21, M10:
 * every request shows when it was asked and when it was answered). A step with no stamp is left
 * out; null when there is none at all. Same reading as web `src/lib/recordLifecycle.ts`.
 */
fun lifecycleLine(vararg steps: Pair<String, Long?>, format: (Long) -> String = ::formatDisplayDateTime): String? =
    steps.filter { it.second != null }
        .distinctBy { it.first }
        .joinToString(" · ") { (label, millis) -> "$label ${format(millis!!)}" }
        .ifBlank { null }
