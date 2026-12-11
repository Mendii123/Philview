package com.example.philview_mobile.ui.components

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.IntrinsicSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.unit.dp
import com.example.philview_mobile.ui.theme.Amber50
import com.example.philview_mobile.ui.theme.PhilviewRule
import com.example.philview_mobile.ui.theme.PhilviewSpacing

enum class NoticeTone { Info, Warning, Error }

/**
 * A message banner: a solid surface, the standard hairline, and a 3 dp bar in the tone's hue --
 * colour as a mark, not a wash. Web's `Notice.tsx` is the same object (plan 2026-09-27, M3); the
 * banners it replaces here were `errorContainer` / `tertiaryContainer` fills, the tinted-box shape
 * both platforms' design direction removes. Text stays in `onSurface`, so it is legible in both
 * themes whatever the tone's hue.
 */
@Composable
fun PhilviewNotice(
    text: String,
    tone: NoticeTone,
    modifier: Modifier = Modifier,
    icon: ImageVector? = null
) {
    val colorScheme = MaterialTheme.colorScheme
    val hue: Color = when (tone) {
        NoticeTone.Info -> colorScheme.primary
        NoticeTone.Warning -> Amber50
        NoticeTone.Error -> colorScheme.error
    }
    Row(
        modifier = modifier
            .fillMaxWidth()
            .height(IntrinsicSize.Min)
            .background(colorScheme.surface)
            .border(BorderStroke(PhilviewRule.width, colorScheme.outlineVariant)),
        verticalAlignment = Alignment.CenterVertically
    ) {
        Spacer(
            modifier = Modifier
                .width(3.dp)
                .fillMaxHeight()
                .background(hue)
        )
        if (icon != null) {
            Icon(
                imageVector = icon,
                contentDescription = null,
                tint = hue,
                modifier = Modifier
                    .padding(start = PhilviewSpacing.md)
                    .size(18.dp)
            )
        }
        Text(
            text = text,
            style = MaterialTheme.typography.bodySmall,
            color = colorScheme.onSurface,
            // Weighted: a long message wraps rather than pushing the icon out (Q18/Q20/Q21).
            modifier = Modifier
                .weight(1f)
                .padding(PhilviewSpacing.md)
        )
    }
}
