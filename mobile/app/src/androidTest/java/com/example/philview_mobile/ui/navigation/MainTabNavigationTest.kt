package com.example.philview_mobile.ui.navigation

import androidx.compose.material3.Text
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithText
import androidx.navigation.NavHostController
import androidx.navigation.compose.NavHost
import androidx.navigation.compose.composable
import androidx.navigation.compose.rememberNavController
import org.junit.Rule
import org.junit.Test

/** Real NavController state transitions, offline; ordinary tab restoration is intentional. */
class MainTabNavigationTest {
    @get:Rule val compose = createComposeRule()
    private lateinit var nav: NavHostController

    private fun start() {
        compose.setContent {
            nav = rememberNavController()
            NavHost(navController = nav, startDestination = AppRoute.Dashboard.route) {
                composable(AppRoute.Dashboard.route) { Text("Home root") }
                composable(AppRoute.Properties.route) { Text("Properties root") }
                composable(AppRoute.Balance.route) { Text("Balance root") }
                composable(AppRoute.Menu.route) { Text("Profile") }
                composable(AppRoute.PropertyDetail.routeWithArgs) { entry ->
                    Text("Detail ${entry.arguments?.getString(AppRoute.PropertyDetail.ARG_PROPERTY_ID)}")
                }
            }
        }
        compose.waitForIdle()
        compose.runOnIdle {
            nav.navigateToMainTab(AppRoute.Properties.route)
            nav.navigate(AppRoute.PropertyDetail.createRoute("old"))
        }
        compose.onNodeWithText("Detail old").assertIsDisplayed()
    }

    private fun openNewDetailAfterRequest() {
        compose.runOnIdle { nav.navigateToRequestedProperties() }
        compose.onNodeWithText("Properties root").assertIsDisplayed()
        compose.runOnIdle { nav.navigate(AppRoute.PropertyDetail.createRoute("requested")) }
        compose.onNodeWithText("Detail requested").assertIsDisplayed()
    }

    @Test fun requestedPropertyPopsAnActiveOldDetail() {
        start()
        compose.runOnIdle { nav.navigate(AppRoute.Menu.route) }
        openNewDetailAfterRequest()
    }

    @Test fun requestedPropertyDiscardsASavedOldDetail() {
        start()
        compose.runOnIdle { nav.navigateToMainTab(AppRoute.Balance.route) }
        compose.onNodeWithText("Balance root").assertIsDisplayed()
        // Prove the old behavior: an ordinary tab tap resumes its old detail.
        compose.runOnIdle { nav.navigateToMainTab(AppRoute.Properties.route) }
        compose.onNodeWithText("Detail old").assertIsDisplayed()
        compose.runOnIdle { nav.navigateToMainTab(AppRoute.Balance.route) }
        openNewDetailAfterRequest()
    }
}
