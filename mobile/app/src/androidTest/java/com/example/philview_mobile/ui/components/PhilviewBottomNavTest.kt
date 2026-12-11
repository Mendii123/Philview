package com.example.philview_mobile.ui.components

import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Home
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.requiredWidth
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.test.assertIsNotSelected
import androidx.compose.ui.test.assertWidthIsEqualTo
import androidx.compose.ui.test.assertIsSelected
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performSemanticsAction
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.text.TextLayoutResult
import androidx.compose.ui.unit.Density
import androidx.compose.ui.unit.dp
import com.example.philview_mobile.ui.theme.PhilViewMobileTheme
import org.junit.Rule
import org.junit.Test
import org.junit.Assert.assertTrue

class PhilviewBottomNavTest {
    @get:Rule
    val compose = createComposeRule()

    @Test
    fun fullLabelsFitAt360DpWithLargeText() {
        val labels = listOf("Home", "Properties", "Appointment", "Balance", "Activity")
        compose.setContent {
            val density = LocalDensity.current.density
            CompositionLocalProvider(LocalDensity provides Density(density, 1.3f)) {
                PhilViewMobileTheme(darkTheme = false) {
                    Box(Modifier.requiredWidth(360.dp)) {
                        PhilviewBottomNav(
                            currentRoute = "Appointment",
                            items = labels.map { BottomNavItem(it, it, Icons.Outlined.Home) },
                            onNavigate = {}
                        )
                    }
                }
            }
        }
        labels.forEach { label ->
            val tabWidth = compose.onNodeWithText(label).assertWidthIsEqualTo(72.dp)
                .fetchSemanticsNode().boundsInRoot.width
            compose.onNodeWithText(label, useUnmergedTree = true)
                .performSemanticsAction(SemanticsActions.GetTextLayoutResult) { getLayout ->
                    val layouts = mutableListOf<TextLayoutResult>()
                    assertTrue(getLayout(layouts))
                    val layout = layouts.single()
                    val first = layout.getBoundingBox(0)
                    val last = layout.getBoundingBox(label.lastIndex)
                    assertTrue("$label needs ${last.right - first.left}px inside a ${tabWidth}px tab",
                        last.right - first.left <= tabWidth + 0.5f)
                }
        }
    }

    @Test
    fun selectingTabExposesItsSelectedState() {
        compose.setContent {
            var route by remember { mutableStateOf("home") }
            PhilViewMobileTheme(darkTheme = false) {
                PhilviewBottomNav(
                    currentRoute = route,
                    items = listOf(
                        BottomNavItem("home", "Home", Icons.Outlined.Home),
                        BottomNavItem("properties", "Properties", Icons.Outlined.Home)
                    ),
                    onNavigate = { route = it }
                )
            }
        }
        compose.onNodeWithText("Home").assertIsSelected()
        compose.onNodeWithText("Properties").assertIsNotSelected().performClick()
        compose.onNodeWithText("Properties").assertIsSelected()
        compose.onNodeWithText("Home").assertIsNotSelected()
    }
}
