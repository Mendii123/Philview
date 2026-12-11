package com.example.philview_mobile.ui.screens

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.ChevronRight
import androidx.compose.material.icons.outlined.Description
import androidx.compose.material.icons.outlined.QuestionAnswer
import androidx.compose.material.icons.outlined.Weekend
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.example.philview_mobile.data.FirestoreRepository
import com.example.philview_mobile.model.UserProfile
import com.example.philview_mobile.ui.components.PhilviewCard
import com.example.philview_mobile.ui.components.PhilviewTopBar
import com.example.philview_mobile.ui.theme.PhilviewRadius
import com.example.philview_mobile.ui.theme.PhilviewSpacing
import com.example.philview_mobile.util.ActivitySummary
import com.example.philview_mobile.util.summarizeDocumentRequests
import com.example.philview_mobile.util.summarizeInquiries
import com.example.philview_mobile.util.summarizeInteriorRequests

/**
 * The customer's own submissions, in one place.
 *
 * Inquiries, document requests and interior designs used to live inside
 * Profile & Settings under a "Support" heading, alongside Change Password and
 * Logout — so a customer had no way to discover they existed, and no way to see
 * their status without opening each one.
 *
 * Follows the project's screen pattern deliberately: no ViewModel, state held
 * in `remember`, one `DisposableEffect` per listener keyed on the user id, and
 * `UserProfile` passed in. See DEVELOPER_GUIDE.md, "Screen & Data Pattern".
 */
@Composable
fun ActivityScreen(
    user: UserProfile,
    onOpenInquiries: () -> Unit,
    onOpenDocumentRequests: () -> Unit,
    onOpenInteriorRequests: () -> Unit
) {
    // Q25: `null` means "not loaded yet", which is distinct from a loaded-and-empty
    // summary. Previously all three started at `ActivitySummary(0, null)`, so a customer
    // with six inquiries was told "No inquiries yet" until the first snapshot landed.
    // One shared flag would be wrong here — the three listeners resolve independently,
    // so each row tracks its own state.
    var inquiries by remember { mutableStateOf<ActivitySummary?>(null) }
    var documents by remember { mutableStateOf<ActivitySummary?>(null) }
    var interiors by remember { mutableStateOf<ActivitySummary?>(null) }

    // Q32: a failed listener is its own state, not "loaded and empty".
    // These three rows previously resolved an error to `ActivitySummary(0, null)`,
    // which rendered exactly like a genuinely empty section — so a PERMISSION_DENIED
    // told the customer "No inquiries yet" about inquiries they had actually filed.
    // That is the same false claim Q25 was raised to stop, one level up.
    var inquiriesFailed by remember { mutableStateOf(false) }
    var documentsFailed by remember { mutableStateOf(false) }
    var interiorsFailed by remember { mutableStateOf(false) }

    // Three independent listeners rather than one combined load: each section
    // renders as soon as its own data arrives, and one failing collection does
    // not blank the other two.
    DisposableEffect(user.id) {
        val listener = FirestoreRepository.listenInquiriesByUserId(
            userId = user.id,
            onUpdate = { list ->
                inquiriesFailed = false
                inquiries = summarizeInquiries(list.map { it.status })
            },
            // Marks the row as failed rather than faking an empty result. `inquiries`
            // stays null so the count stays hidden — a "0" here would be the quieter
            // version of the same lie.
            onError = { inquiriesFailed = true }
        )
        onDispose { listener.remove() }
    }

    DisposableEffect(user.id) {
        val listener = FirestoreRepository.listenDocumentRequestsByUserId(
            userId = user.id,
            onUpdate = { list ->
                documentsFailed = false
                documents = summarizeDocumentRequests(list.map { it.status })
            },
            onError = { documentsFailed = true }
        )
        onDispose { listener.remove() }
    }

    DisposableEffect(user.id) {
        val listener = FirestoreRepository.listenInteriorRequestsByUserId(
            userId = user.id,
            onUpdate = { list ->
                interiorsFailed = false
                interiors = summarizeInteriorRequests(list.map { it.status })
            },
            onError = { interiorsFailed = true }
        )
        onDispose { listener.remove() }
    }

    Column(modifier = Modifier.fillMaxSize()) {
        PhilviewTopBar(title = "Activity")
        Column(
            modifier = Modifier
                .fillMaxSize()
                .verticalScroll(rememberScrollState())
                .padding(PhilviewSpacing.lg),
            verticalArrangement = Arrangement.spacedBy(PhilviewSpacing.md)
        ) {
            Text(
                text = "Everything you have asked us for, and where it stands.",
                style = MaterialTheme.typography.bodyMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant
            )

            ActivityRow(
                icon = Icons.Outlined.QuestionAnswer,
                title = "My Inquiries",
                emptyText = "No inquiries yet",
                summary = inquiries,
                failed = inquiriesFailed,
                onClick = onOpenInquiries
            )
            ActivityRow(
                icon = Icons.Outlined.Description,
                title = "My Documents",
                emptyText = "No document requests yet",
                summary = documents,
                failed = documentsFailed,
                onClick = onOpenDocumentRequests
            )
            ActivityRow(
                icon = Icons.Outlined.Weekend,
                title = "My Interior Requests",
                emptyText = "No design submissions yet",
                summary = interiors,
                failed = interiorsFailed,
                onClick = onOpenInteriorRequests
            )
        }
    }
}

@Composable
private fun ActivityRow(
    icon: ImageVector,
    title: String,
    emptyText: String,
    summary: ActivitySummary?,
    failed: Boolean,
    onClick: () -> Unit
) {
    // Order matters: `failed` is checked before everything else, because the whole
    // point is that a failure must never be reported as an empty section (Q32).
    // A null summary has not loaded yet, so it says so rather than claiming emptiness.
    val subtitle = when {
        failed -> "Couldn't load right now"
        summary == null -> "Loading…"
        summary.highlight != null -> summary.highlight
        summary.total > 0 -> "Nothing needs your attention"
        else -> emptyText
    }
    // The row stays tappable when it fails: the detail screen behind it runs its own
    // listener and shows a ListErrorBanner with the real message, so opening it is
    // the useful next step rather than a dead end.

    PhilviewCard(
        modifier = Modifier
            .fillMaxWidth()
            .clickable(onClick = onClick)
            // `semantics(mergeDescendants = true)` is documented as not working
            // in this codebase — the clickable node keeps an empty content-desc.
            .clearAndSetSemantics { contentDescription = "$title. $subtitle" }
    ) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(PhilviewSpacing.lg),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.SpaceBetween
        ) {
            Surface(
                shape = RoundedCornerShape(PhilviewRadius.sm),
                color = MaterialTheme.colorScheme.primaryContainer
            ) {
                Box(modifier = Modifier.padding(PhilviewSpacing.sm)) {
                    Icon(
                        imageVector = icon,
                        contentDescription = null,
                        tint = MaterialTheme.colorScheme.onPrimaryContainer
                    )
                }
            }

            Column(
                // Weighted so a long title or summary truncates rather than
                // squeezing the count and chevron out of the row entirely.
                modifier = Modifier
                    .weight(1f)
                    .padding(horizontal = PhilviewSpacing.md)
            ) {
                Text(
                    text = title,
                    style = MaterialTheme.typography.titleSmall,
                    color = MaterialTheme.colorScheme.onSurface,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis
                )
                Text(
                    text = subtitle,
                    style = MaterialTheme.typography.bodySmall,
                    // The highlight is the actionable bit, so it gets the
                    // accent; the fallback copy stays quiet. A failure gets `error`
                    // so it does not read as just another quiet empty state.
                    color = when {
                        failed -> MaterialTheme.colorScheme.error
                        summary?.highlight != null -> MaterialTheme.colorScheme.primary
                        else -> MaterialTheme.colorScheme.onSurfaceVariant
                    },
                    maxLines = 2,
                    overflow = TextOverflow.Ellipsis
                )
            }

            Row(verticalAlignment = Alignment.CenterVertically) {
                // No count until the summary is actually known — a "0" while loading
                // would be another false claim, quieter than the wrong empty text but
                // the same mistake.
                if (summary != null && summary.total > 0) {
                    Text(
                        text = summary.total.toString(),
                        style = MaterialTheme.typography.titleSmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant
                    )
                }
                Icon(
                    imageVector = Icons.Outlined.ChevronRight,
                    contentDescription = null,
                    tint = MaterialTheme.colorScheme.onSurfaceVariant,
                    modifier = Modifier
                        .padding(start = PhilviewSpacing.xs)
                        .size(24.dp)
                )
            }
        }
    }
}
