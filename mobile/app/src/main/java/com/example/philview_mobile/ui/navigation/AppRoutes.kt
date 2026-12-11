package com.example.philview_mobile.ui.navigation

import android.net.Uri

sealed class AppRoute(val route: String) {
    data object Auth : AppRoute("auth")
    data object Dashboard : AppRoute("dashboard")
    data object Properties : AppRoute("properties")
    data object Appointments : AppRoute("appointments")
    data object Balance : AppRoute("balance")

    /**
     * What the customer owns after buying, with the payment schedule per property.
     *
     * A detail destination reached from Balance, not a sixth tab -- the five bottom-nav slots are
     * spent, and this belongs beside the financial screen it complements rather than replacing it.
     */
    data object MyProperties : AppRoute("my-properties")

    /**
     * The customer's own submissions and their status — inquiries, document
     * requests and interior designs — gathered into one destination.
     *
     * These were previously reachable only from inside [Menu], filed under a
     * "Support" heading next to Change Password and Logout, so nothing on the
     * screen suggested a customer had any of them.
     */
    data object Activity : AppRoute("activity")

    /** Profile and settings. Reached from the top-bar avatar, not the tab bar. */
    data object Menu : AppRoute("menu")
    data object ArViewer : AppRoute("ar-viewer") {
        const val ARG_PROPERTY_ID = "propertyId"
        const val ARG_FLOOR_KEY = "floorKey"
        const val ARG_REFRESH_TOKEN = "refreshToken"
        val routeWithArgs =
            "$route?$ARG_PROPERTY_ID={$ARG_PROPERTY_ID}&$ARG_FLOOR_KEY={$ARG_FLOOR_KEY}&$ARG_REFRESH_TOKEN={$ARG_REFRESH_TOKEN}"

        fun createRoute(
            propertyId: String?,
            floorKey: String? = null,
            refreshToken: String? = null
        ): String {
            val queryParts = buildList {
                if (!propertyId.isNullOrBlank()) add("$ARG_PROPERTY_ID=${Uri.encode(propertyId)}")
                if (!floorKey.isNullOrBlank()) add("$ARG_FLOOR_KEY=${Uri.encode(floorKey)}")
                if (!refreshToken.isNullOrBlank()) add("$ARG_REFRESH_TOKEN=${Uri.encode(refreshToken)}")
            }
            return if (queryParts.isEmpty()) route else "$route?${queryParts.joinToString("&")}"
        }
    }
    data object ImageSearch : AppRoute("image-search") {
        const val ARG_AUTO_LAUNCH_CAMERA = "autoLaunchCamera"
        val routeWithArgs = "$route?$ARG_AUTO_LAUNCH_CAMERA={$ARG_AUTO_LAUNCH_CAMERA}"
        fun createRoute(autoLaunchCamera: Boolean = false): String =
            if (autoLaunchCamera) "$route?$ARG_AUTO_LAUNCH_CAMERA=true" else route
    }
    data object Chatbot : AppRoute("chatbot")
    data object Faq : AppRoute("faq")
    data object Notifications : AppRoute("notifications")
    data object Inquiries : AppRoute("inquiries")
    data object DocumentRequests : AppRoute("document-requests")
    data object InteriorRequests : AppRoute("interior-requests")
    /**
     * The customer's saved properties (C33). A detail destination reached from the
     * Properties top bar, not a tab -- the five bottom-nav slots are all spent on
     * feature destinations, and this belongs beside the thing it saves.
     */
    data object Wishlist : AppRoute("wishlist")

    /**
     * The property's own page -- specs, description, features, payment scheme, nearby places.
     *
     * A **detail** destination, not a tab, so it is reached by a plain push. Do not add it to
     * `bottomNavItems` or route to it through `navigateToTab`: a tab navigation would pop it
     * with `saveState = true` and the next Home tap would restore it, stranding the customer
     * on this screen (B65).
     */
    data object PropertyDetail : AppRoute("property-detail") {
        const val ARG_PROPERTY_ID = "propertyId"
        val routeWithArgs = "$route/{$ARG_PROPERTY_ID}"

        fun createRoute(propertyId: String): String = "$route/$propertyId"
    }

    /**
     * Terms and Conditions / Privacy Policy (`documentId` = "terms" | "privacy"). A **detail**
     * destination reached by a plain push from the Profile menu — never through `navigateToTab`
     * (B65). The sign-up screen cannot use this route: AuthScreen renders outside the NavHost, so
     * it shows LegalDocumentScreen in a Dialog instead.
     */
    data object Legal : AppRoute("legal") {
        const val ARG_DOCUMENT_ID = "documentId"
        val routeWithArgs = "$route/{$ARG_DOCUMENT_ID}"

        fun createRoute(documentId: String): String = "$route/${Uri.encode(documentId)}"
    }
}
