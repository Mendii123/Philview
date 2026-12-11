package com.example.philview_mobile.ui.components

import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.test.assertHasClickAction
import androidx.compose.ui.test.assertHeightIsAtLeast
import androidx.compose.ui.test.assertIsNotEnabled
import androidx.compose.ui.test.assertWidthIsAtLeast
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.performClick
import androidx.compose.ui.unit.dp
import org.junit.Assert.assertEquals
import org.junit.Rule
import org.junit.Test

class SquareIconButtonTest {
    @get:Rule val compose = createComposeRule()

    @Test fun squareIconRetainsAccessibleHitTargetAndClick() {
        var clicks = 0
        compose.setContent {
            MaterialTheme { SquareIconButton(onClick = { clicks++ }, modifier = Modifier.testTag("icon")) { Text("Open") } }
        }
        compose.onNodeWithTag("icon").assertHasClickAction()
            .assertWidthIsAtLeast(48.dp).assertHeightIsAtLeast(48.dp).performClick()
        compose.runOnIdle { assertEquals(1, clicks) }
    }

    @Test fun disabledTonalIconDoesNotRunAction() {
        var clicks = 0
        compose.setContent {
            MaterialTheme { SquareFilledTonalIconButton(onClick = { clicks++ }, enabled = false, modifier = Modifier.testTag("icon")) { Text("Save") } }
        }
        compose.onNodeWithTag("icon").assertIsNotEnabled().performClick()
        compose.runOnIdle { assertEquals(0, clicks) }
    }
}
