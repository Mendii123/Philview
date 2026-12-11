package com.example.philview_mobile.ui.components

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.ui.graphics.RectangleShape
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import com.example.philview_mobile.ui.theme.PhilviewSpacing

/**
 * The fourth sibling of [ListLoadingIndicator] / [ListErrorBanner] / [ConfirmActionDialog],
 * and it exists for the same reason they do: the same situation was being drawn several
 * different ways at once. Every screen's "there is nothing here" was a bare [Text], which
 * reads as an error message rather than a resting state — a blank column with one grey
 * sentence in it looks like something failed to load.
 *
 * **The icon is decoration and is marked as such.** It carries no information the label
 * does not, so it is hidden from accessibility services via [clearAndSetSemantics] rather
 * than given a `contentDescription` that would make a screen reader announce a shape before
 * the sentence that actually explains the state. (`mergeDescendants` is documented in
 * `DEVELOPER_GUIDE.md` as silently doing nothing in this codebase, which is why this is
 * `clearAndSetSemantics` and not a merge.)
 *
 * **Use this only for a genuinely empty collection, never for a failed read.** An error goes
 * to [ListErrorBanner], which sits *above* the list and never replaces it — the distinction
 * matters because "you have saved nothing" and "we could not find out what you saved" are
 * different claims, and the second one must not be dressed up as the first. That is the same
 * line the `LayoutStore` seam draws between a `null` result and a thrown failure.
 *
 * @param icon a decorative glyph for the state — a heart for saved items, a calendar for
 *   appointments, and so on.
 * @param title the short statement of fact, e.g. "Nothing saved yet".
 * @param message the one line telling the customer how to change it. Optional, because some
 *   empty states have no action to offer and inventing one is worse than leaving it out.
 */
@Composable
fun ListEmptyState(
    icon: ImageVector,
    title: String,
    message: String? = null,
    modifier: Modifier = Modifier
) {
    Column(
        modifier = modifier
            .fillMaxWidth()
            .padding(vertical = PhilviewSpacing.xl, horizontal = PhilviewSpacing.lg),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.Center
    ) {
        Box(
            modifier = Modifier
                .size(72.dp)
                .background(
                    color = MaterialTheme.colorScheme.secondaryContainer,
                    shape = RectangleShape
                )
                .clearAndSetSemantics { },
            contentAlignment = Alignment.Center
        ) {
            Icon(
                imageVector = icon,
                contentDescription = null,
                tint = MaterialTheme.colorScheme.onSecondaryContainer,
                modifier = Modifier.size(34.dp)
            )
        }
        Spacer(modifier = Modifier.height(PhilviewSpacing.md))
        Text(
            text = title,
            style = MaterialTheme.typography.titleMedium,
            color = MaterialTheme.colorScheme.onSurface,
            textAlign = TextAlign.Center
        )
        if (message != null) {
            Spacer(modifier = Modifier.height(PhilviewSpacing.xs))
            Text(
                text = message,
                style = MaterialTheme.typography.bodyMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                textAlign = TextAlign.Center
            )
        }
    }
}
