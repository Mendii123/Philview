package com.example.philview_mobile.ui.components

import androidx.compose.foundation.layout.padding
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.ErrorOutline
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import com.example.philview_mobile.ui.theme.PhilviewSpacing

/**
 * The one way a list screen reports that its Firestore listener failed (Q27).
 *
 * Before this existed the same situation was drawn three different ways across four
 * sibling screens, and two of them were wrong in opposite directions:
 *
 * + **Error as the last `LazyColumn` item** (Inquiries, Notifications, DocumentRequests).
 *   Fine while the list is empty — which is the common case, since a listener that
 *   fails immediately never delivers a snapshot. But once a snapshot *has* arrived and
 *   the listener fails later, the message sits below every row, off the bottom of the
 *   screen, and the user never sees it.
 * + **Error replacing the content** (InteriorRequests). The opposite failure: a late or
 *   transient error blanks out data the user could still read perfectly well.
 *
 * So this banner goes **above** the list and **never replaces it**. An error is
 * additional information about the data, not a substitute for it — stale rows the
 * customer can still act on beat an empty screen.
 *
 * Raw `error.localizedMessage` is passed straight through on purpose. That is the
 * existing convention across every sibling screen (see the "Deliberate decisions that
 * look like bugs" note on B28 in DEVELOPER_GUIDE.md); changing it should be one deliberate
 * codebase-wide sweep, not a drive-by inside an unrelated fix.
 */
@Composable
fun ListErrorBanner(message: String?, modifier: Modifier = Modifier) {
    if (message.isNullOrBlank()) return

    // Plan 2026-09-27 (M3): the shared notice (solid surface + hairline + error bar), not an
    // `errorContainer` wash -- the same object as web's Notice.
    PhilviewNotice(
        text = message,
        tone = NoticeTone.Error,
        icon = Icons.Outlined.ErrorOutline,
        modifier = modifier.padding(bottom = PhilviewSpacing.md)
    )
}
