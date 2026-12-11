package com.example.philview_mobile.util

/**
 * QA #19: what Philip tells the customer when an answer did not come from the language model.
 *
 * That happens in two places: the route answers `degraded: true` (its keyword router stood in for a
 * failed model), or the app never got a usable answer and `ChatbotScreen` used its own local keyword
 * replies. Before this, both looked exactly like a real answer under a header that always said
 * "Online", so a Philip that could only match keywords read as a Philip that did not understand.
 *
 * Mirrors web's `PHILIP_BASIC_MODE_NOTICE` (`src/lib/chatWidgetActions.ts`) verbatim, with no
 * build-time link; `PhilipBasicModeTest` and web's `chatWidgetActions.test.ts` pin the same literal,
 * so change both in one pass. It must never suggest that anything was approved or done.
 */
const val PHILIP_BASIC_MODE_NOTICE =
    "Philip's smart replies aren't available right now, so this is a simpler answer. " +
        "Please try again later, or ask our team."

const val PHILIP_STATUS_READY = "Ready to help"
const val PHILIP_STATUS_ONLINE = "Online"
const val PHILIP_STATUS_BASIC = "Simpler answers right now"

/**
 * The line under "Philip - AI Assistant" in the chat header, from the last answer rather than a
 * hard-coded "Online": `null` before any answer (nothing has been checked yet, so nothing is
 * claimed), `false` after a real answer, `true` after a degraded or local one.
 */
fun philipHeaderStatus(lastReplyDegraded: Boolean?): String = when (lastReplyDegraded) {
    null -> PHILIP_STATUS_READY
    false -> PHILIP_STATUS_ONLINE
    true -> PHILIP_STATUS_BASIC
}
