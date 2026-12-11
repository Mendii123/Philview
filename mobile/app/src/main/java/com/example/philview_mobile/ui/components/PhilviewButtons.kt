package com.example.philview_mobile.ui.components

import androidx.compose.ui.graphics.RectangleShape

import androidx.compose.foundation.layout.RowScope
import androidx.compose.foundation.layout.defaultMinSize
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.dp

/**
 * Buttons read their colours from the theme rather than from brand constants.
 *
 * They previously hard-coded `PhilviewBlue`/`PhilviewYellow`/`Color.White`, so
 * they rendered identically in dark mode — where the scheme wants the lighter
 * primary — and could not respond to the theme at all.
 *
 * Weight comes from `labelLarge` in the type scale now, rather than a local
 * `FontWeight.Medium` override, so button text matches every other label.
 */

@Composable
fun PrimaryButton(
    text: String,
    modifier: Modifier = Modifier,
    onClick: () -> Unit,
    enabled: Boolean = true,
    leadingIcon: (@Composable RowScope.() -> Unit)? = null
) {
    Button(
        modifier = modifier.defaultMinSize(minHeight = 48.dp),
        onClick = onClick,
        enabled = enabled,
        colors = ButtonDefaults.buttonColors(
            containerColor = MaterialTheme.colorScheme.primary,
            contentColor = MaterialTheme.colorScheme.onPrimary,
            disabledContainerColor = MaterialTheme.colorScheme.onSurface.copy(alpha = 0.12f),
            disabledContentColor = MaterialTheme.colorScheme.onSurface.copy(alpha = 0.38f)
        ),
        content = {
            if (leadingIcon != null) {
                leadingIcon()
            }
            Text(text = text, style = MaterialTheme.typography.labelLarge)
        }, shape = RectangleShape
    )
}

@Composable
fun SecondaryButton(
    text: String,
    modifier: Modifier = Modifier,
    onClick: () -> Unit,
    leadingIcon: (@Composable RowScope.() -> Unit)? = null
) {
    Button(
        modifier = modifier.defaultMinSize(minHeight = 48.dp),
        onClick = onClick,
        // secondaryContainer keeps the gold identity while staying readable:
        // a dark label on soft gold, rather than the brand gold behind text.
        colors = ButtonDefaults.buttonColors(
            containerColor = MaterialTheme.colorScheme.secondaryContainer,
            contentColor = MaterialTheme.colorScheme.onSecondaryContainer
        ),
        content = {
            if (leadingIcon != null) {
                leadingIcon()
            }
            Text(text = text, style = MaterialTheme.typography.labelLarge)
        }, shape = RectangleShape
    )
}

@Composable
fun OutlineButton(
    text: String,
    modifier: Modifier = Modifier,
    onClick: () -> Unit,
    enabled: Boolean = true,
    leadingIcon: (@Composable RowScope.() -> Unit)? = null,
    contentColor: Color = MaterialTheme.colorScheme.primary
) {
    OutlinedButton(
        modifier = modifier.defaultMinSize(minHeight = 48.dp),
        onClick = onClick,
        enabled = enabled,
        colors = ButtonDefaults.outlinedButtonColors(contentColor = contentColor),
        content = {
            if (leadingIcon != null) {
                leadingIcon()
            }
            Text(text = text, style = MaterialTheme.typography.labelLarge)
        }, shape = RectangleShape
    )
}
