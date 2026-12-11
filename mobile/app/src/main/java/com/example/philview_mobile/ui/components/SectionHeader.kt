package com.example.philview_mobile.ui.components

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import com.example.philview_mobile.ui.theme.PhilviewSpacing
import androidx.compose.material3.minimumInteractiveComponentSize
import androidx.compose.ui.semantics.Role

@Composable
fun SectionHeader(
    title: String,
    actionText: String? = null,
    onAction: (() -> Unit)? = null,
    modifier: Modifier = Modifier
) {
    Row(
        modifier = modifier.fillMaxWidth(),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.SpaceBetween
    ) {
        Text(
            text = title,
            style = MaterialTheme.typography.titleMedium,
            color = MaterialTheme.colorScheme.onBackground,
            // Without a weight the title absorbs the whole row and the action
            // link gets zero space -- it does not wrap, it disappears. Same
            // defect class as Q18/Q20/Q21, and this is a shared component, so
            // it would go missing everywhere at once.
            modifier = Modifier.weight(1f).padding(end = PhilviewSpacing.sm)
        )
        if (actionText != null && onAction != null) {
            Text(
                text = actionText,
                style = MaterialTheme.typography.labelLarge,
                color = MaterialTheme.colorScheme.primary,
                // A text link is still a tap target: 48 dp, not the height of one line of label
                // (47.6 dp on the emulator audit -- under by a rounding, on every home section).
                modifier = Modifier
                    .minimumInteractiveComponentSize()
                    .clickable(role = Role.Button) { onAction() }
            )
        }
    }
}
