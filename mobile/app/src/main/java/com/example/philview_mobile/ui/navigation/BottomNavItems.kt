package com.example.philview_mobile.ui.navigation

import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.AccountBalanceWallet
import androidx.compose.material.icons.outlined.CalendarMonth
import androidx.compose.material.icons.outlined.Home
import androidx.compose.material.icons.outlined.Inbox
import androidx.compose.material.icons.outlined.LocationOn
import com.example.philview_mobile.ui.components.BottomNavItem

/**
 * Five feature destinations.
 *
 * The last slot used to be "Menu", which meant a navigation slot was spent on
 * account settings while five actual features — inquiries, document requests,
 * interior designs, notifications and FAQ — were hidden inside it. Profile now
 * lives behind the top-bar avatar, freeing the slot for Activity.
 */
val bottomNavItems = listOf(
    BottomNavItem(
        route = AppRoute.Dashboard.route,
        label = "Home",
        icon = Icons.Outlined.Home
    ),
    BottomNavItem(
        route = AppRoute.Properties.route,
        label = "Properties",
        icon = Icons.Outlined.LocationOn
    ),
    BottomNavItem(
        route = AppRoute.Appointments.route,
        label = "Appointment",
        icon = Icons.Outlined.CalendarMonth
    ),
    BottomNavItem(
        route = AppRoute.Balance.route,
        label = "Balance",
        icon = Icons.Outlined.AccountBalanceWallet
    ),
    BottomNavItem(
        route = AppRoute.Activity.route,
        label = "Activity",
        icon = Icons.Outlined.Inbox
    )
)
