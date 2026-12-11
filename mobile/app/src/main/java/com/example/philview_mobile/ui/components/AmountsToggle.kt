package com.example.philview_mobile.ui.components

import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Visibility
import androidx.compose.material.icons.outlined.VisibilityOff
import androidx.compose.material3.Icon
import com.example.philview_mobile.ui.components.SquareIconButton as IconButton
import androidx.compose.material3.LocalContentColor
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import com.example.philview_mobile.util.MoneyVisibility

/** The eye that shows or hides the customer's amounts (web `AmountsToggle.tsx`). */
@Composable
fun AmountsToggle(modifier: Modifier = Modifier, tint: Color = LocalContentColor.current) {
    val shown = MoneyVisibility.shown
    IconButton(onClick = MoneyVisibility::toggle, modifier = modifier) {
        Icon(
            imageVector = if (shown) Icons.Outlined.VisibilityOff else Icons.Outlined.Visibility,
            contentDescription = if (shown) "Hide amounts" else "Show amounts",
            tint = tint
        )
    }
}
