package com.example.philview_mobile.ui.screens

import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.test.assertCountEquals
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performTextInput
import androidx.compose.ui.test.performTextReplacement
import androidx.test.ext.junit.runners.AndroidJUnit4
import com.example.philview_mobile.ui.theme.PhilViewMobileTheme
import com.example.philview_mobile.util.lotOptionId
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith

/**
 * The booking dialog's picker (2026-11-05): searching by property type finds houses or estate lots.
 *
 * Tapping an option is checked by hand on the emulator, not here: Compose's test click never reaches
 * this ExposedDropdownMenu popup's items (a tap with no typing fails the same way), while the real
 * app selects the lot and switches the type to Viewing.
 */
@RunWith(AndroidJUnit4::class)
class BookingPickerTest {
    @get:Rule val compose = createComposeRule()

    private val options = listOf(
        DropdownOption("none", "No specific property (Consultation)"),
        DropdownOption("faq", "Villa Hasen", "House and Lot - Block 8, Lot 9, Malolos Heights Estate"),
        DropdownOption(lotOptionId("blk5-lot2"), "Block 5, Lot 2", "Lot Only - 365 sqm, Malolos Heights Estate"),
    )

    @Test fun typeSearchFindsHousesOrLots() {
        compose.setContent {
            PhilViewMobileTheme {
                var selected by remember { mutableStateOf("none") }
                SearchablePropertyField(
                    label = "Property or lot (optional)",
                    options = options,
                    selectedId = selected,
                    onSelect = { selected = it.id },
                )
            }
        }
        val field = compose.onNodeWithText("Property or lot (optional)")
        field.performClick()
        field.performTextInput("Lot Only")
        compose.onAllNodesWithText("Block 5, Lot 2").assertCountEquals(1)
        compose.onAllNodesWithText("Villa Hasen").assertCountEquals(0)

        field.performTextReplacement("House and Lot")
        compose.onAllNodesWithText("Villa Hasen").assertCountEquals(1)
        compose.onAllNodesWithText("Block 5, Lot 2").assertCountEquals(0)
    }
}
