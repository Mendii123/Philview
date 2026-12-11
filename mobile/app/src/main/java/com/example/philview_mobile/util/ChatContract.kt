package com.example.philview_mobile.util

/**
 * Philip's action vocabulary, as this app DECLARES it to `/api/mobile-agent`.
 *
 * The route builds its allowlists as `capabilities?.actions ?? CLIENT_ACTIONS` and
 * `capabilities?.navTargets ?? NAV_TARGETS` (web repo, `src/app/api/mobile-agent/route.ts`), so the
 * lists sent from here are the real contract for the phone: anything missing is never offered to the
 * model and never reaches `ChatbotScreen`.
 *
 * Mirrored from the web repo with no build-time link: [ACTION_NAMES] is `CLIENT_ACTION_NAMES`
 * (`src/types/actions.ts`), [NAV_TARGETS] is the mobile route's `NAV_TARGETS` minus `faqs`. The SAME
 * literals are pinned in `ChatContractTest` and in web's `src/__tests__/clientActionLists.test.ts` —
 * change a list and both tests change in the same pass. Before this file the two lists lived inline in
 * `ChatbotScreen.kt`'s `buildChatPayload`, where nothing could test them.
 */
object ChatContract {

    val ACTION_NAMES: List<String> = listOf(
        "filter_properties",
        "clear_property_filters",
        "set_view_mode",
        "show_property",
        "close_property",
        "schedule_appointment",
        "submit_appointment",
        "reset_appointment_form",
        "toggle_appointment_form",
        "cancel_appointment",
        "dismiss_appointment",
        "view_confirmed_property",
        "open_ar_view",
        "show_balance",
        "show_responses",
        "show_company_details",
        "escalate_inquiry",
        "reschedule_appointment"
    )

    /**
     * The route's targets minus `faqs`: the phone reaches its FAQ screen under `company`, so offering
     * `faqs` as well would give the model two names for one screen.
     */
    val NAV_TARGETS: List<String> = listOf(
        "dashboard",
        "properties",
        "appointments",
        "balance",
        "company",
        "menu",
        "notifications",
        "image_search",
        "ar_viewer",
        // The customer's own screens (2026-10-05, Q84): before these, "Open my documents" opened
        // Company. The ids match the website's page ids, so one name means one screen on both.
        "inquiries",
        "documents",
        "interiors",
        "myProperties",
        "wishlist"
    )

    /**
     * What Philip's CODE may send this app (web `src/lib/philip/instant.ts`, 2026-10-31). Declared
     * apart from the two lists above because those are printed into the model's prompt, and these
     * are never shown to it. Web's `INSTANT_ACTION_NAMES`; pinned on both sides.
     */
    val INSTANT_ACTION_NAMES: List<String> = listOf(
        "save_property",
        "unsave_property",
        "request_document",
        "mark_notifications_read"
    )

    val INSTANT_NAV_TARGETS: List<String> = listOf("activity", "terms", "privacy", "chat_history")

    /**
     * Photo search v2 (2026-11-10): `capabilities.photoMatch = true` tells the route this app may send
     * a `photoMatch` field (the last photo result in this conversation) on its turns; the route reads
     * that field only from an app that declared it, so an older APK is never asked about one.
     */
    const val PHOTO_MATCH_CAPABILITY = "photoMatch"

    /**
     * The `photoMatch` request field: `{ verdict, matches: [{ propertyId, score }] }`. A listing the
     * route sent without an id is left out (the server checks every id itself). Plain maps so the shape
     * is testable on the JVM; `JSONObject(map)` wraps the nested list and maps.
     */
    fun photoMatchPayload(result: PhotoSearchResult): Map<String, Any> = mapOf(
        "verdict" to result.verdict,
        "matches" to result.matches.mapNotNull { match ->
            val id = match.propertyId ?: return@mapNotNull null
            buildMap<String, Any> {
                put("propertyId", id)
                match.score?.let { put("score", it) }
            }
        }
    )

    /**
     * Every screen a `navigate` action can open. `ChatbotScreen` dispatches with a `when` over this
     * enum, which Kotlin requires to be exhaustive — so a destination added here without a branch there
     * is a compile error, not the silent no-op the old string `when` (no `else`) allowed.
     */
    enum class Destination {
        DASHBOARD,
        PROPERTIES,
        APPOINTMENTS,
        BALANCE,
        FAQ,
        MENU,
        NOTIFICATIONS,
        IMAGE_SEARCH,
        AR_VIEWER,
        INQUIRIES,
        DOCUMENTS,
        INTERIORS,
        MY_PROPERTIES,
        WISHLIST,
        ACTIVITY,
        TERMS,
        PRIVACY,
        CHAT_HISTORY
    }

    /**
     * The screen a model-supplied target opens, or null when the phone has no such screen. Accepts the
     * hyphenated spellings the old dispatch accepted, and ignores case and surrounding spaces.
     */
    fun destination(target: String?): Destination? = when (target?.trim()?.lowercase()) {
        "dashboard" -> Destination.DASHBOARD
        "properties" -> Destination.PROPERTIES
        "appointments" -> Destination.APPOINTMENTS
        "balance" -> Destination.BALANCE
        "company" -> Destination.FAQ
        "menu" -> Destination.MENU
        "notifications" -> Destination.NOTIFICATIONS
        "image_search", "image-search" -> Destination.IMAGE_SEARCH
        "ar_viewer", "ar-viewer" -> Destination.AR_VIEWER
        "inquiries" -> Destination.INQUIRIES
        "documents", "document_requests", "document-requests" -> Destination.DOCUMENTS
        "interiors", "interior_requests", "interior-requests" -> Destination.INTERIORS
        "myproperties", "my_properties", "my-properties" -> Destination.MY_PROPERTIES
        "wishlist", "saved_properties" -> Destination.WISHLIST
        "activity" -> Destination.ACTIVITY
        "terms" -> Destination.TERMS
        "privacy" -> Destination.PRIVACY
        "chat_history" -> Destination.CHAT_HISTORY
        else -> null
    }
}
