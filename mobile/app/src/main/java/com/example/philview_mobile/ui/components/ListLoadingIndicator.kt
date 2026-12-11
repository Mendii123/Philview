package com.example.philview_mobile.ui.components

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import com.example.philview_mobile.ui.theme.PhilviewSpacing

/**
 * Shown while a Firestore listener has not yet delivered its first snapshot (Q25).
 *
 * The screens used to render their empty state immediately, so a customer with six
 * inquiries was briefly told "No inquiries yet" before the list appeared. Claiming
 * an emptiness that is not true is the same defect as B39 (FAQ reporting no entries
 * when a *search* found none) and Q16 (the map looking broken before its first tile
 * pass) — the app should say "I don't know yet" rather than "there is nothing".
 *
 * Every `listenXxx` in `FirestoreRepository` takes an `onError` as well as an
 * `onUpdate`, and callers must clear their loading flag in **both**. A flag cleared
 * only on success turns a permission failure into a spinner that never stops, which
 * is a worse outcome than the wrong empty state this replaces.
 *
 * Usually invisible: Firestore serves a warm cache almost immediately, so this
 * mostly matters on a genuinely cold start.
 */
@Composable
fun ListLoadingIndicator(modifier: Modifier = Modifier) {
    Box(
        modifier = modifier
            .fillMaxWidth()
            .padding(vertical = PhilviewSpacing.xl),
        contentAlignment = Alignment.Center
    ) {
        CircularProgressIndicator(
            modifier = Modifier.size(28.dp),
            strokeWidth = 3.dp,
            color = MaterialTheme.colorScheme.primary
        )
    }
}
