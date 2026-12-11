package com.example.philview_mobile.ui.screens

import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.assertTextEquals
import androidx.activity.compose.setContent
import androidx.compose.ui.test.junit4.createAndroidComposeRule
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import androidx.compose.ui.test.performTextInput
import com.example.philview_mobile.MainActivity
import com.example.philview_mobile.ui.theme.PhilViewMobileTheme
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import androidx.test.ext.junit.runners.AndroidJUnit4

@RunWith(AndroidJUnit4::class)
class AuthScreenValidationTest {

    @get:Rule
    val compose = createAndroidComposeRule<MainActivity>()

    @Test
    fun signIn_requires_email_and_password() {
        compose.activityRule.scenario.onActivity { activity ->
            activity.setContent {
                PhilViewMobileTheme(darkTheme = false) { AuthScreen(onLogin = {}) }
            }
        }

        compose.onNodeWithTag("auth_primary").performScrollTo().performClick()
        compose.onNodeWithTag("auth_error")
            .assertIsDisplayed()
            .assertTextEquals("Email and password are required.")
    }

    @Test
    fun signUp_password_mismatch_shows_error() {
        compose.activityRule.scenario.onActivity { activity ->
            activity.setContent {
                PhilViewMobileTheme(darkTheme = false) { AuthScreen(onLogin = {}) }
            }
        }

        compose.onNodeWithTag("auth_toggle_mode").performScrollTo().performClick()

        compose.onNodeWithTag("auth_email")
            .performScrollTo()
            .performTextInput("user@example.com")
        compose.onNodeWithTag("auth_first_name")
            .performScrollTo()
            .performTextInput("Test")
        compose.onNodeWithTag("auth_last_name")
            .performScrollTo()
            .performTextInput("User")
        compose.onNodeWithTag("auth_password")
            .performScrollTo()
            .performTextInput("QaPassword123!")
        compose.onNodeWithTag("auth_confirm_password")
            .performScrollTo()
            .performTextInput("QaPassword124!")

        compose.onNodeWithTag("auth_primary").performScrollTo().assertIsDisplayed().performClick()
        compose.onNodeWithTag("auth_error")
            .assertIsDisplayed()
            .assertTextEquals("Passwords do not match.")
    }
}
