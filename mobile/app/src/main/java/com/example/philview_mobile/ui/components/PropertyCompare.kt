package com.example.philview_mobile.ui.components

import androidx.compose.ui.graphics.RectangleShape

import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.toggleable
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Checkbox
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.window.DialogProperties
import com.example.philview_mobile.model.Property
import com.example.philview_mobile.ui.theme.PhilviewSpacing
import com.example.philview_mobile.ui.theme.figure
import com.example.philview_mobile.util.MAX_COMPARE
import com.example.philview_mobile.util.compareRows

/** The "Compare" tick under a listing (web `PropertySchedule` / `PropertyCard`), 48 dp tall. */
@Composable
fun CompareTick(checked: Boolean, enabled: Boolean, onToggle: () -> Unit, modifier: Modifier = Modifier) {
    Row(
        modifier = modifier
            .heightIn(min = 48.dp)
            .toggleable(value = checked, enabled = enabled, role = Role.Checkbox, onValueChange = { onToggle() }),
        verticalAlignment = Alignment.CenterVertically
    ) {
        Checkbox(checked = checked, onCheckedChange = null, enabled = enabled)
        Text(
            text = if (enabled || checked) "Compare" else "Compare (up to $MAX_COMPARE)",
            style = MaterialTheme.typography.bodyMedium,
            modifier = Modifier.padding(start = PhilviewSpacing.sm)
        )
    }
}

/** The bar once a listing is ticked (web `PropertyCompareBar`). */
@Composable
fun CompareBar(count: Int, onClear: () -> Unit, onCompare: () -> Unit, modifier: Modifier = Modifier) {
    PhilviewCard(modifier = modifier) {
        Row(
            modifier = Modifier.fillMaxWidth().padding(horizontal = PhilviewSpacing.md, vertical = PhilviewSpacing.xs),
            verticalAlignment = Alignment.CenterVertically
        ) {
            Text(
                text = "$count of $MAX_COMPARE selected to compare" + if (count < 2) " — pick one more" else "",
                style = MaterialTheme.typography.bodyMedium,
                modifier = Modifier.weight(1f)
            )
            TextButton(onClick = onClear, shape = RectangleShape) { Text("Clear") }
            TextButton(onClick = onCompare, enabled = count >= 2, shape = RectangleShape) { Text("Compare") }
        }
    }
}

/** Up to three listings side by side, one column each, from each listing's own record. */
@Composable
fun CompareDialog(selected: List<Property>, onRemove: (String) -> Unit, onOpenDetail: (Property) -> Unit, onDismiss: () -> Unit) {
    val rows = compareRows(selected)
    val labelWidth = 96.dp
    val columnWidth = 128.dp
    AlertDialog(
        onDismissRequest = onDismiss,
        // Full width: three columns need the room the default dialog width takes away.
        properties = DialogProperties(usePlatformDefaultWidth = false),
        modifier = Modifier.fillMaxWidth().padding(horizontal = PhilviewSpacing.md),
        title = { Text("Compare properties") },
        text = {
            Column(modifier = Modifier.verticalScroll(rememberScrollState())) {
                Text(
                    text = "Side by side, from each listing's own record. Prices and specifications are sample figures.",
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant
                )
                Column(modifier = Modifier.horizontalScroll(rememberScrollState()).padding(top = PhilviewSpacing.sm)) {
                    Row {
                        Text("", modifier = Modifier.width(labelWidth))
                        selected.forEach { property ->
                            Column(modifier = Modifier.width(columnWidth).padding(end = PhilviewSpacing.sm)) {
                                TextButton(onClick = { onOpenDetail(property) }, contentPadding = PaddingValues(0.dp), shape = RectangleShape) {
                                    Text(property.name, fontWeight = FontWeight.SemiBold)
                                }
                                TextButton(onClick = { onRemove(property.id) }, contentPadding = PaddingValues(0.dp), shape = RectangleShape) { Text("Remove") }
                            }
                        }
                    }
                    rows.forEach { row ->
                        HorizontalDivider()
                        Row(modifier = Modifier.padding(vertical = PhilviewSpacing.xs), verticalAlignment = Alignment.Top) {
                            Text(
                                text = row.label,
                                style = MaterialTheme.typography.bodySmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                                modifier = Modifier.width(labelWidth).padding(end = PhilviewSpacing.sm)
                            )
                            row.values.forEach { value ->
                                Text(
                                    text = value,
                                    style = if (row.numeric) MaterialTheme.typography.bodySmall.figure() else MaterialTheme.typography.bodySmall,
                                    modifier = Modifier.width(columnWidth).padding(end = PhilviewSpacing.sm)
                                )
                            }
                        }
                    }
                }
            }
        },
        confirmButton = { TextButton(onClick = onDismiss, shape = RectangleShape) { Text("Close") } },
        dismissButton = null
    )
}

/** Arranges a card and its tick (kept here so the screen stays one call per listing). */
@Composable
fun WithCompareTick(show: Boolean, checked: Boolean, enabled: Boolean, onToggle: () -> Unit, card: @Composable () -> Unit) {
    Column(verticalArrangement = Arrangement.spacedBy(0.dp)) {
        card()
        if (show) CompareTick(checked = checked, enabled = enabled, onToggle = onToggle)
    }
}
