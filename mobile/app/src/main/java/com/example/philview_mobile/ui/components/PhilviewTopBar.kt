package com.example.philview_mobile.ui.components

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.RowScope
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.material3.Icon
import com.example.philview_mobile.ui.components.SquareIconButton as IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.dp
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.ArrowBack
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import com.example.philview_mobile.ui.theme.PhilviewSpacing
import com.example.philview_mobile.ui.theme.PhilviewStatus
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.material3.LocalContentColor

@Composable
fun PhilviewTopBar(
    title: String,
    modifier: Modifier = Modifier,
    onBack: (() -> Unit)? = null,
    backIcon: (@Composable () -> Unit)? = null,
    actions: @Composable RowScope.() -> Unit = {}
) {
    val barColor = PhilviewStatus.colors.appBar
    val onBarColor = PhilviewStatus.colors.onAppBar

    Row(
        modifier = modifier
            .fillMaxWidth()
            .background(barColor)
            .statusBarsPadding()
            .padding(horizontal = PhilviewSpacing.sm, vertical = PhilviewSpacing.sm),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.SpaceBetween
    ) {
        if (onBack != null) {
            IconButton(onClick = onBack) {
                if (backIcon != null) {
                    backIcon()
                } else {
                    Icon(
                        imageVector = Icons.Outlined.ArrowBack,
                        contentDescription = "Back",
                        tint = onBarColor
                    )
                }
            }
        } else {
            Box(modifier = Modifier.size(48.dp))
        }
        Text(
            text = title,
            style = MaterialTheme.typography.titleMedium,
            color = onBarColor,
            textAlign = TextAlign.Center,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
            // Weighted so a long screen title truncates instead of shoving the
            // action icons off the end of the bar (the Q18/Q20/Q21 shape).
            modifier = Modifier.weight(1f).padding(horizontal = PhilviewSpacing.xs)
        )
        // Actions inherit the bar's ink, so an icon a caller did not tint can never fall through to
        // a dark default above the navy bar (B45's shape, one layer down).
        CompositionLocalProvider(LocalContentColor provides onBarColor) {
            Row(
                verticalAlignment = Alignment.CenterVertically,
                content = actions
            )
        }
    }
}
