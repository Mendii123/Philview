package com.example.philview_mobile.ui.screens

import androidx.activity.compose.setContent
import androidx.compose.runtime.mutableStateOf
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.hasScrollAction
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.junit4.createAndroidComposeRule
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performScrollToNode
import androidx.test.ext.junit.runners.AndroidJUnit4
import com.example.philview_mobile.MainActivity
import com.example.philview_mobile.data.FirebaseProvider
import com.example.philview_mobile.model.PropertyIntent
import com.example.philview_mobile.model.UserProfile
import com.example.philview_mobile.ui.theme.PhilViewMobileTheme
import com.example.philview_mobile.util.chatPropertyIntent
import com.google.android.gms.tasks.Tasks
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicReference
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith

/** Read-only real-screen check; install/run directly so the existing demo login is preserved. */
@RunWith(AndroidJUnit4::class)
class ChatPropertyNavigationTest {
    @get:Rule val compose = createAndroidComposeRule<MainActivity>()

    @Test fun filtersClearAndNamedDetailReachTheRealPropertyScreen() {
        val auth = FirebaseProvider.auth.currentUser
        assertNotNull("Requires the existing signed-in demo client", auth)
        val snapshot = Tasks.await(FirebaseProvider.firestore.collection("properties").get(), 20, TimeUnit.SECONDS)
        val property = snapshot.documents.first { it.getString("status").equals("Available", ignoreCase = true) }
        val name = property.getString("name")!!
        val intent = mutableStateOf<PropertyIntent?>(chatPropertyIntent("filter_properties", mapOf("query" to name, "status" to "Available")))
        val opened = AtomicReference<String?>(null)
        val user = UserProfile(id = auth!!.uid, firstName = "Demo", lastName = "Client", email = auth.email.orEmpty())
        compose.activityRule.scenario.onActivity { activity ->
            activity.setContent {
                PhilViewMobileTheme(darkTheme = false) {
                    PropertiesScreen(user, onOpenAr = {}, onSchedule = {}, onOpenImageSearch = {}, onOpenWishlist = {},
                        onOpenDetail = { opened.set(it.id) }, intent = intent.value, onIntentConsumed = { intent.value = null })
                }
            }
        }
        compose.waitUntil(20_000) { compose.onAllNodesWithText(name).fetchSemanticsNodes().isNotEmpty() }
        compose.onNodeWithText(name).assertIsDisplayed()
        compose.runOnIdle { intent.value = chatPropertyIntent("filter_properties", mapOf("query" to name, "status" to "Sold")) }
        compose.waitUntil(10_000) { compose.onAllNodesWithText(name).fetchSemanticsNodes().isEmpty() }
        compose.runOnIdle { intent.value = chatPropertyIntent("clear_property_filters", null) }
        compose.waitForIdle()
        compose.onNode(hasScrollAction()).performScrollToNode(hasText(name))
        compose.waitUntil(10_000) { compose.onAllNodesWithText(name).fetchSemanticsNodes().isNotEmpty() }
        compose.runOnIdle { intent.value = chatPropertyIntent("show_property", mapOf("propertyId" to property.id)) }
        compose.waitUntil(10_000) { opened.get() != null }
        assertEquals(property.id, opened.get())
    }
}
