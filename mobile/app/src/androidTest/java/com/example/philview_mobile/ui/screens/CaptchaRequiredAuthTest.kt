package com.example.philview_mobile.ui.screens

import android.view.View
import android.view.ViewGroup
import android.webkit.WebView
import androidx.activity.compose.setContent
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.assertTextContains
import androidx.compose.ui.test.assertTextEquals
import androidx.compose.ui.test.junit4.createAndroidComposeRule
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import androidx.compose.ui.test.performTextInput
import com.example.philview_mobile.MainActivity
import com.example.philview_mobile.ui.theme.PhilViewMobileTheme
import org.junit.Assert.assertEquals
import org.junit.Rule
import org.junit.Test

/** Real form and production JS bridge; provider failure is isolated, no new account is created. */
class CaptchaRequiredAuthTest {
    @get:Rule val compose = createAndroidComposeRule<MainActivity>()
    private var logins = 0

    private fun start(signup: Boolean = false) {
        compose.activityRule.scenario.onActivity { activity ->
            activity.setContent { PhilViewMobileTheme(darkTheme = false) { AuthScreen(onLogin = { logins++ }) } }
        }
        if (signup) compose.onNodeWithTag("auth_toggle_mode").performScrollTo().performClick()
        compose.onNodeWithTag("auth_email").performScrollTo().performTextInput("demo+client@philview.local")
        if (signup) {
            compose.onNodeWithTag("auth_first_name").performScrollTo().performTextInput("Demo")
            compose.onNodeWithTag("auth_last_name").performScrollTo().performTextInput("Customer")
        }
        compose.onNodeWithTag("auth_password").performScrollTo().performTextInput("PhilviewDemoClient123!")
        if (signup) compose.onNodeWithTag("auth_confirm_password").performScrollTo().performTextInput("PhilviewDemoClient123!")
    }

    private fun webView(): WebView {
        var found: WebView? = null
        compose.waitUntil(10_000) {
            compose.runOnUiThread { found = findWebView(compose.activity.window.decorView) }
            found != null
        }
        return requireNotNull(found)
    }

    private fun sendStatus(status: String) {
        val view = webView()
        compose.runOnUiThread {
            view.stopLoading()
            view.settings.blockNetworkLoads = true
            view.visibility = View.VISIBLE
            view.loadDataWithBaseURL(
                "https://philview.org/__qa__",
                "<html><script>PhilviewTurnstile.onToken('');PhilviewTurnstile.onStatus('$status');</script></html>",
                "text/html", "UTF-8", null
            )
        }
    }

    private fun failedWidget() {
        sendStatus("failed")
        compose.waitUntil(10_000) {
            compose.onAllNodesWithText("Retry security check").fetchSemanticsNodes().isNotEmpty()
        }
        compose.onNodeWithText("Retry security check").performScrollTo().assertIsDisplayed()
    }

    private fun uncheckedWidget() {
        failedWidget()
        sendStatus("ready")
        compose.waitUntil(10_000) { compose.onAllNodesWithText("Retry security check").fetchSemanticsNodes().isEmpty() }
    }

    private fun expectBlocked(message: String) {
        compose.onNodeWithTag("auth_error").performScrollTo().assertIsDisplayed().assertTextEquals(message)
        compose.runOnIdle { assertEquals(0, logins) }
    }

    @Test fun uncheckedSignInCannotContinue() {
        start(); uncheckedWidget()
        compose.onNodeWithTag("auth_primary").performScrollTo().performClick()
        expectBlocked("Please complete the security check.")
    }

    @Test fun uncheckedRegistrationCannotContinue() {
        start(signup = true); uncheckedWidget()
        compose.onNodeWithTag("auth_primary").performScrollTo().performClick()
        expectBlocked("Please complete the security check.")
    }

    @Test fun failedWidgetCannotAuthorizeSignIn() {
        start(); failedWidget()
        compose.onNodeWithTag("auth_primary").performScrollTo().performClick()
        expectBlocked("The security check could not load. Retry the security check to continue.")
    }

    @Test fun failedWidgetCannotAuthorizeRegistration() {
        start(signup = true); failedWidget()
        compose.onNodeWithTag("auth_primary").performScrollTo().performClick()
        expectBlocked("The security check could not load. Retry the security check to continue.")
    }

    @Test fun googleEntryAlsoRequiresVerification() {
        start(); uncheckedWidget()
        compose.onNodeWithText("Sign in with Google").performScrollTo().performClick()
        expectBlocked("Please complete the security check.")
    }

    @Test fun retryRecreatesTheWidgetAndPreservesTheForm() {
        start(); failedWidget()
        val original = webView()
        compose.onNodeWithText("Retry security check").performScrollTo().performClick()
        compose.waitUntil(10_000) {
            var changed = false
            compose.runOnUiThread { changed = findWebView(compose.activity.window.decorView)?.let { it !== original } == true }
            changed
        }
        compose.onNodeWithTag("auth_email").assertTextContains("demo+client@philview.local")
        compose.runOnIdle { assertEquals(0, logins) }
    }

    private fun findWebView(view: View): WebView? {
        if (view is WebView) return view
        if (view is ViewGroup) for (i in 0 until view.childCount) findWebView(view.getChildAt(i))?.let { return it }
        return null
    }
}
