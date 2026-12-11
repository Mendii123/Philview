package com.example.philview_mobile.ui.navigation

import androidx.navigation.NavController
import androidx.navigation.NavGraph.Companion.findStartDestination

/** Ordinary tab taps retain that tab's previous content and scroll state. */
internal fun NavController.navigateToMainTab(route: String) {
    navigate(route) {
        popUpTo(graph.findStartDestination().id) { saveState = true }
        launchSingleTop = true
        restoreState = true
    }
}

/** An explicit listing/filter request must reach Properties, never an older detail above it. */
internal fun NavController.navigateToRequestedProperties() {
    if (!popBackStack(AppRoute.Properties.route, inclusive = false)) {
        clearBackStack(AppRoute.Properties.route)
        navigateToMainTab(AppRoute.Properties.route)
    }
}
