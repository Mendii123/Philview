package com.example.philview_mobile.ui.components

import androidx.compose.ui.graphics.RectangleShape

import androidx.compose.material3.AlertDialog
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable

/**
 * Confirmation gate for an action the customer cannot undo (B49).
 *
 * The sweep that produced this found the confirmations were distributed backwards:
 * **Logout** — which costs nothing, you just sign back in — asked "Are you sure?",
 * while cancelling an appointment, deleting a notification and *accepting a price
 * quotation* all fired on a single tap and could not be reversed. On the demo account
 * that quotation is ₱9,000,000. `BalanceScreen` even carried a comment noting that
 * declining "is genuinely destructive", and still did not ask.
 *
 * Deliberately **not** applied to deleting a notification. That one is irreversible in
 * the strict sense but costs the customer nothing real, and a confirmation on every
 * row-level tidy-up is the kind of friction that trains people to dismiss dialogs
 * without reading them — which then weakens the two prompts that genuinely matter.
 *
 * `isDestructive` colours the confirm action with `error`. That role is used sparingly
 * in this app precisely so it still means something when it appears.
 */
@Composable
fun ConfirmActionDialog(
    title: String,
    message: String,
    confirmLabel: String,
    onConfirm: () -> Unit,
    onDismiss: () -> Unit,
    isDestructive: Boolean = false,
    dismissLabel: String = "Go back"
) {
    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text(text = title) },
        text = { Text(text = message) },
        confirmButton = {
            TextButton(onClick = onConfirm, shape = RectangleShape) {
                Text(
                    text = confirmLabel,
                    color = if (isDestructive) {
                        MaterialTheme.colorScheme.error
                    } else {
                        MaterialTheme.colorScheme.primary
                    }
                )
            }
        },
        dismissButton = {
            TextButton(onClick = onDismiss, shape = RectangleShape) {
                Text(text = dismissLabel)
            }
        }
    )
}
