package com.example.philview_mobile.ui.screens

import android.os.SystemClock
import android.provider.Settings
import androidx.compose.foundation.layout.requiredWidth
import androidx.compose.ui.unit.dp
import androidx.activity.compose.setContent
import androidx.compose.foundation.layout.Column
import androidx.compose.ui.test.*
import androidx.compose.ui.test.junit4.createAndroidComposeRule
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.test.ext.junit.runners.AndroidJUnit4
import com.example.philview_mobile.MainActivity
import com.example.philview_mobile.data.FirebaseProvider
import com.example.philview_mobile.model.Property
import com.example.philview_mobile.ui.components.PhilipReply
import com.example.philview_mobile.ui.components.PropertyCard
import com.example.philview_mobile.ui.theme.PhilViewMobileTheme
import org.junit.Assert.*
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith

/** Run directly with am instrument: no installer cleanup, account changes, or model calls. */
@RunWith(AndroidJUnit4::class)
class PhilipPresentationTest {
    @get:Rule val compose = createAndroidComposeRule<MainActivity>()

    @Test fun launcherReservesNoStripAndExpandedButtonKeepsTheViewport() {
        assertNotNull("Requires the preserved demo login", FirebaseProvider.auth.currentUser)
        compose.waitUntil(20_000) { compose.onAllNodesWithTag("philview-bottom-nav").fetchSemanticsNodes().isNotEmpty() }
        val tab = hasText("Properties") and SemanticsMatcher.expectValue(SemanticsProperties.Role, Role.Tab)
        compose.onNode(tab).performClick()
        fun noStrip() {
            val content = compose.onNodeWithTag("philview-content").fetchSemanticsNode().boundsInRoot
            val nav = compose.onNodeWithTag("philview-bottom-nav").fetchSemanticsNode().boundsInRoot
            assertEquals("No 72dp launcher row above navigation", nav.top.toDouble(), content.bottom.toDouble(), 2.0)
        }
        compose.waitForIdle(); noStrip()
        compose.onNodeWithContentDescription("Show Ask Philip").performClick()
        // The action is visible immediately; its text is animated. A separate real-tap PNG
        // verifies the complete label after reveal without relying on Compose clock/layout timing.
        compose.onNodeWithContentDescription("Ask Philip").assertIsDisplayed()
        noStrip()
    }

    @Test fun realLotCardsShowCalculatedAndMissingAreaLabels() {
        val lot = Property(id = "qa-lot", name = "QA lot", location = "Malolos", price = 0.0,
            type = "Lot Only", status = "Available", imageUrl = "", lotArea = 96.0)
        compose.activityRule.scenario.onActivity { activity -> activity.setContent {
            PhilViewMobileTheme { Column {
                PropertyCard(property = lot, showActions = false)
                PropertyCard(property = lot.copy(id = "missing", lotArea = null), showActions = false)
            } }
        } }
        compose.onNodeWithText("3,264,000.00", substring = true).assertExists()
        compose.onNodeWithText("Lot area not yet listed").assertExists()
    }

    @Test fun newReplyOffersSkipThenCompletesWithoutChangingStoredText() {
        val text = "A complete answer is retained while words appear on screen. ".repeat(30)
        compose.activityRule.scenario.onActivity { activity -> activity.setContent {
            PhilViewMobileTheme { PhilipReply(text, SystemClock.elapsedRealtime()) }
        } }
        compose.onNodeWithText("Show full reply").assertIsDisplayed().performClick()
        compose.onNodeWithText("Show full reply").assertDoesNotExist()
        compose.onNodeWithContentDescription(text).assertExists()
    }

    @Test fun restoredReplyAppearsCompleteWithoutAnimation() {
        val text = "Your saved conversation appears in full."
        compose.activityRule.scenario.onActivity { activity -> activity.setContent {
            PhilViewMobileTheme { PhilipReply(text, null) }
        } }
        compose.onNodeWithText("Show full reply").assertDoesNotExist()
        compose.onNodeWithContentDescription(text).assertExists()
    }
    @Test fun newReplyCompletesNaturally() {
        val text = "The full answer is saved and revealed word by word. ".repeat(80)
        val started = SystemClock.elapsedRealtime()
        compose.activityRule.scenario.onActivity { activity -> activity.setContent {
            PhilViewMobileTheme { PhilipReply(text, started) }
        } }
        compose.onNodeWithText("Show full reply").assertIsDisplayed()
        compose.waitUntil(9_000) { compose.onAllNodesWithText("Show full reply").fetchSemanticsNodes().isEmpty() }
        compose.onNodeWithContentDescription(text).assertExists()
    }

    @Test fun reducedMotionShowsTheWholeReplyImmediately() {
        val automation = androidx.test.platform.app.InstrumentationRegistry.getInstrumentation().uiAutomation
        val resolver = compose.activity.contentResolver
        val original = Settings.Global.getString(resolver, Settings.Global.ANIMATOR_DURATION_SCALE)
        require(original == null || original.matches(Regex("[0-9.eE+-]+")))
        fun shell(command: String) {
            android.os.ParcelFileDescriptor.AutoCloseInputStream(automation.executeShellCommand(command)).use { it.readBytes() }
        }
        try {
            shell("settings put global animator_duration_scale 0")
            val text = "Reduced motion leaves this reply complete."
            val started = SystemClock.elapsedRealtime()
            compose.activityRule.scenario.onActivity { activity -> activity.setContent {
                PhilViewMobileTheme { PhilipReply(text, started) }
            } }
            compose.waitForIdle()
            compose.onNodeWithText("Show full reply").assertDoesNotExist()
            compose.onNodeWithContentDescription(text).assertExists()
        } finally {
            shell(if (original == null) "settings delete global animator_duration_scale" else "settings put global animator_duration_scale $original")
        }
    }

    @Test fun notificationFiltersFitNarrowWidthAndLargerText() {
        val auth = FirebaseProvider.auth.currentUser!!
        val user = com.example.philview_mobile.model.UserProfile(id = auth.uid, firstName = "Demo", lastName = "Client", email = auth.email.orEmpty())
        compose.activityRule.scenario.onActivity { activity -> activity.setContent {
            val density = androidx.compose.ui.platform.LocalDensity.current.density
            androidx.compose.runtime.CompositionLocalProvider(
                androidx.compose.ui.platform.LocalDensity provides androidx.compose.ui.unit.Density(density, 1.3f)
            ) {
                PhilViewMobileTheme {
                    androidx.compose.foundation.layout.Box(androidx.compose.ui.Modifier.requiredWidth(320.dp)) { NotificationsScreen(user, onBack = {}, onNavigate = {}) }
                }
            }
        } }
        val layouts = mutableListOf<androidx.compose.ui.text.TextLayoutResult>()
        compose.onNodeWithText("Payments", useUnmergedTree = true).performSemanticsAction(
            androidx.compose.ui.semantics.SemanticsActions.GetTextLayoutResult
        ) { it(layouts) }
        assertTrue("Payment label was laid out", layouts.isNotEmpty())
        val measured = layouts.single()
        println("PAYMENTS: size=${measured.size}, widthOverflow=${measured.didOverflowWidth}, heightOverflow=${measured.didOverflowHeight}, lines=${measured.lineCount}, constraints=${measured.layoutInput.constraints}, font=${measured.layoutInput.style.fontSize}, lineHeight=${measured.layoutInput.style.lineHeight}")
        val clipped = measured.didOverflowHeight || measured.lineCount != 1 || measured.getLineRight(0) > measured.layoutInput.constraints.maxWidth + 1f
        if (clipped) {
            val bitmap = androidx.test.platform.app.InstrumentationRegistry.getInstrumentation().uiAutomation.takeScreenshot()
            java.io.File(compose.activity.cacheDir, "qa-notifications-filter.png").outputStream().use {
                bitmap.compress(android.graphics.Bitmap.CompressFormat.PNG, 100, it)
            }
        }
        // TextLayoutResult may report width overflow for a fractional-pixel rounding difference.
        // Assert the actual line width, complete character range, height and ellipsis instead.
        assertFalse("Full label fits at 320dp/font1.3", clipped)
        assertEquals("Payments".length, measured.getLineEnd(0, visibleEnd = true))
        assertFalse(measured.isLineEllipsized(0))
    }

}
