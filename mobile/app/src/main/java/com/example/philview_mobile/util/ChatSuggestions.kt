package com.example.philview_mobile.util

/**
 * Starter prompts for the Philip chat input (C31).
 *
 * **Drawn from Philip's real action inventory, not invented.** The server's `CLIENT_ACTIONS` list
 * is the source of truth (`/api/mobile-agent`), and each of these maps onto one that exists:
 * `filter_properties`, `schedule_appointment`, `show_balance`, `open_ar_view`,
 * `show_company_details`. A chip promising something Philip cannot do is worse than no chip at
 * all -- it teaches the customer the assistant is unreliable on their first interaction.
 *
 * **Deliberately no side-effectful suggestions.** `cancel_appointment`, `escalate_inquiry` and
 * `reschedule_appointment` are all real actions and all omitted: a starter chip is what someone
 * taps while still working out what this thing does, which is the worst possible moment to put a
 * cancellation one tap away. They remain reachable by typing, where the customer has already
 * decided what they want.
 *
 * Mirrors web `src/lib/chatSuggestions.ts`; ChatSuggestionsTest pins both the list and the rule.
 *
 * Kept short so they fit a phone's width without truncating mid-word.
 */
val CHAT_SUGGESTIONS = listOf(
    "Show me available properties",
    "Book a site visit",
    "What's my balance?",
    "View a property in AR",
    "Where is your office?"
)

/** Verbs a starter suggestion must never contain (web `FORBIDDEN_SUGGESTION_VERBS`). */
val FORBIDDEN_SUGGESTION_VERBS = listOf("cancel", "escalate", "reschedule", "delete", "submit")
