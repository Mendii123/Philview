package com.example.philview_mobile.ui.components

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.rememberTextMeasurer
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.example.philview_mobile.ui.theme.PhilviewRadius

data class BottomNavItem(
    val route: String,
    val label: String,
    val icon: ImageVector
)

@Composable
fun PhilviewBottomNav(
    currentRoute: String,
    items: List<BottomNavItem>,
    onNavigate: (String) -> Unit,
    modifier: Modifier = Modifier
) {
    val colorScheme = MaterialTheme.colorScheme
    val containerColor = colorScheme.surface
    val outlineColor = colorScheme.outline.copy(alpha = 0.4f)
    val activeColor = colorScheme.primary
    val inactiveColor = colorScheme.onSurfaceVariant
    val textMeasurer = rememberTextMeasurer()

    BoxWithConstraints(
        modifier = modifier
            .fillMaxWidth()
            .navigationBarsPadding()
            // `.shadow(4.dp)` dropped 2026-09-14 -- rules, not blur. The `.border` below was
            // already drawing the separation; the shadow was a second, softer copy of the
            // same line, and on the one surface that sits against every screen in the app.
            .background(containerColor)
            .border(1.dp, outlineColor)
    ) {
        // Keep the full names at narrow widths and enlarged text. Reserving a small gutter
        // avoids clipping the last glyph without changing the tab's touch target or semantics.
        val labelWidthPx = with(LocalDensity.current) {
            (maxWidth / items.size.coerceAtLeast(1) - 4.dp).toPx().coerceAtLeast(1f)
        }
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .height(64.dp)
                .selectableGroup(),
            verticalAlignment = Alignment.CenterVertically
        ) {
            items.forEach { item ->
                val isActive = currentRoute == item.route
                Column(
                    modifier = Modifier
                        .weight(1f)
                        .fillMaxHeight()
                        .selectable(
                            selected = isActive,
                            role = Role.Tab,
                            onClick = { onNavigate(item.route) }
                        ),
                    horizontalAlignment = Alignment.CenterHorizontally,
                    verticalArrangement = Arrangement.Top
                ) {
                    // Active indicator at top -- a tick mark on the current tab, not a pill.
                    Box(
                        modifier = Modifier
                            .width(24.dp)
                            .height(3.dp)
                            // Was a raw 2.dp, deliberately outside the token set: the Q24 sweep
                            // skipped it because `xs` was 6.dp, twice this 3.dp-tall bar's own
                            // height. The 2026-09-14 squaring dissolved that reason -- `xs` is
                            // 0.dp now, so the token fits the bar exactly and the exception has
                            // stopped earning anything. On the token, a later softening reaches
                            // this indicator too instead of stranding it a second time.
                            .clip(RoundedCornerShape(PhilviewRadius.xs))
                            .background(if (isActive) activeColor else Color.Transparent)
                    )
                    Spacer(modifier = Modifier.height(6.dp))
                    Icon(
                        imageVector = item.icon,
                        contentDescription = null,
                        tint = if (isActive) activeColor else inactiveColor
                    )
                    Spacer(modifier = Modifier.height(2.dp))
                    val isLongLabel = item.label.length > 9
                    val baseStyle = (if (isLongLabel) {
                        MaterialTheme.typography.labelSmall.copy(fontSize = 10.sp, lineHeight = 12.sp)
                    } else {
                        MaterialTheme.typography.labelSmall
                    }).copy(fontWeight = if (isActive) FontWeight.SemiBold else FontWeight.Normal)
                    val labelStyle = remember(item.label, baseStyle, labelWidthPx, textMeasurer) {
                        val measuredWidth = textMeasurer.measure(
                            item.label, style = baseStyle, maxLines = 1, softWrap = false
                        ).size.width.coerceAtLeast(1)
                        val fit = (labelWidthPx / measuredWidth).coerceAtMost(1f)
                        baseStyle.copy(fontSize = baseStyle.fontSize * fit, letterSpacing = baseStyle.letterSpacing * fit)
                    }
                    Text(
                        text = item.label,
                        modifier = Modifier.fillMaxWidth().padding(horizontal = 2.dp),
                        style = labelStyle,
                        color = if (isActive) activeColor else inactiveColor,
                        maxLines = 1,
                        overflow = TextOverflow.Clip,
                        softWrap = false,
                        textAlign = TextAlign.Center
                    )
                }
            }
        }
    }
}
