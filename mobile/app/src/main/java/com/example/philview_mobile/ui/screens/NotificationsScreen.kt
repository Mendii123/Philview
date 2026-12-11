package com.example.philview_mobile.ui.screens

import androidx.compose.foundation.clickable
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.foundation.layout.IntrinsicSize
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.ui.draw.drawWithContent
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.semantics.Role
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.items
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.ChevronRight
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.example.philview_mobile.data.FirestoreRepository
import com.example.philview_mobile.model.NotificationItem
import com.example.philview_mobile.model.UserProfile
import com.example.philview_mobile.ui.components.ConfirmActionDialog
import com.example.philview_mobile.ui.components.ListErrorBanner
import com.example.philview_mobile.ui.components.PhilviewCard
import com.example.philview_mobile.ui.components.ListLoadingIndicator
import com.example.philview_mobile.ui.components.PhilviewTopBar
import com.example.philview_mobile.ui.navigation.AppRoute
import com.example.philview_mobile.ui.theme.PhilviewRadius
import com.example.philview_mobile.ui.theme.PhilviewSpacing
import com.example.philview_mobile.util.NOTIFICATION_KINDS
import com.example.philview_mobile.util.isImportantNotification
import com.example.philview_mobile.util.isMoneyNotification
import com.example.philview_mobile.util.notificationKind
import androidx.compose.foundation.layout.Box
import androidx.compose.material.icons.filled.Error
import androidx.compose.material.icons.outlined.AccountBalanceWallet
import androidx.compose.material.icons.outlined.Campaign
import androidx.compose.material.icons.outlined.Chair
import androidx.compose.material.icons.outlined.ChatBubbleOutline
import androidx.compose.material.icons.outlined.Description
import androidx.compose.material.icons.outlined.Event
import androidx.compose.material.icons.outlined.Info
import androidx.compose.material.icons.outlined.NotificationsActive
import androidx.compose.material.icons.outlined.Person
import androidx.compose.ui.graphics.vector.ImageVector

@Composable
fun NotificationsScreen(user: UserProfile, onBack: () -> Unit, onNavigate: (String) -> Unit) {
    val colorScheme = MaterialTheme.colorScheme
    var notifications by remember { mutableStateOf<List<NotificationItem>>(emptyList()) }
    var selectedTab by remember { mutableStateOf(0) }
    var errorMessage by remember { mutableStateOf<String?>(null) }
    // Q25: cleared in *both* callbacks. Clearing only on success would turn a failed
    // listener into a spinner that never stops.
    var isLoading by remember { mutableStateOf(true) }
    var showClearAll by remember { mutableStateOf(false) }
    val tabs = notificationTabs

    // Unlike one row's Delete (B49 deliberately does not confirm that), clearing the whole inbox
    // is worth one question. The delete is a batch the listener then reflects, so the dialog
    // closes at once and a failure lands on the screen's banner rather than in a closed dialog.
    if (showClearAll) {
        ConfirmActionDialog(
            title = "Clear all notifications?",
            message = "This deletes every notification in your inbox, here and on the website. It cannot be undone.",
            confirmLabel = "Clear all",
            isDestructive = true,
            onConfirm = {
                showClearAll = false
                FirestoreRepository.deleteNotifications(notifications.map { it.id })
                    .addOnFailureListener { ex ->
                        errorMessage = ex.localizedMessage ?: "Could not clear your notifications."
                    }
            },
            onDismiss = { showClearAll = false }
        )
    }

    DisposableEffect(user.id) {
        val listener = FirestoreRepository.listenNotificationsForUser(
            userId = user.id,
            onUpdate = { list ->
                notifications = list
                isLoading = false
            },
            onError = { error ->
                errorMessage = error.localizedMessage
                isLoading = false
            }
        )
        onDispose { listener.remove() }
    }

    // B48: one helper so both call sites (the explicit "Mark as read" label and the
    // implicit mark-on-open) report a rejected write the same way. Marking read is the
    // quieter of the two failures -- nothing visibly changes on screen when it fails --
    // so it needs the report more, not less.
    val markRead: (String) -> Unit = { notificationId ->
        FirestoreRepository.updateNotificationRead(notificationId, true)
            .addOnFailureListener { ex ->
                errorMessage = ex.localizedMessage ?: "Could not mark that notification as read."
            }
    }

    val filteredNotifications = when (selectedTab) {
        1 -> notifications.filter { !it.isRead }
        2 -> notifications.filter { it.type.equals("appointment", ignoreCase = true) }
        // Was `type == "payment"`, which nothing sends: the tab was always empty (found in the M2 pass).
        3 -> notifications.filter { isMoneyNotification(it.type) }
        else -> notifications
    }

    Column(modifier = Modifier.fillMaxSize()) {
        PhilviewTopBar(title = "Notifications", onBack = onBack)
        // The full-width filter bar keeps all four names visible at 320dp/font1.3.
        Row(Modifier.fillMaxWidth().height(IntrinsicSize.Min).selectableGroup()
            .background(colorScheme.surface).border(1.dp, colorScheme.outlineVariant)) {
            tabs.forEachIndexed { index, tab ->
                val selected = selectedTab == index
                Box(Modifier.weight(1f).fillMaxHeight().heightIn(min = 48.dp)
                    .background(if (selected) colorScheme.primary.copy(alpha = .08f) else Color.Transparent)
                    .drawWithContent {
                        drawContent()
                        if (selected) drawRect(colorScheme.primary, Offset(0f, size.height - 3.dp.toPx()), Size(size.width, 3.dp.toPx()))
                    }
                    .selectable(selected = selected, role = Role.Tab, onClick = { selectedTab = index })
                    .semantics { contentDescription = tab.fullName }
                    .padding(horizontal = 2.dp, vertical = 12.dp), contentAlignment = Alignment.Center) {
                    Text(text = tab.label, maxLines = 2, overflow = TextOverflow.Clip,
                        textAlign = androidx.compose.ui.text.style.TextAlign.Center,
                        color = colorScheme.primary, style = MaterialTheme.typography.labelMedium)
                }
            }
        }
        Column(
            modifier = Modifier
                .fillMaxSize()
                .padding(PhilviewSpacing.lg)
        ) {
            // Mark all read / Clear all (web's bell has the same two). They act on the whole inbox,
            // not just the open tab: the listener holds every notification of this user.
            if (notifications.isNotEmpty()) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.End
                ) {
                    if (notifications.any { !it.isRead }) {
                        NotificationAction(
                            label = "Mark all read",
                            color = colorScheme.primary,
                            onClick = {
                                FirestoreRepository.markNotificationsRead(
                                    notifications.filter { !it.isRead }.map { it.id }
                                ).addOnFailureListener { ex ->
                                    errorMessage = ex.localizedMessage
                                        ?: "Could not mark your notifications as read."
                                }
                            }
                        )
                    }
                    NotificationAction(
                        label = "Clear all",
                        color = colorScheme.onSurfaceVariant,
                        onClick = { showClearAll = true }
                    )
                }
            } else {
                Spacer(modifier = Modifier.height(PhilviewSpacing.lg))
            }
            // Mock defense 2026-10-21 (M2): the key to the icons.
            NotificationLegend()
            // Q27: above the list, and it never replaces it.
            ListErrorBanner(message = errorMessage)
            LazyColumn(
                modifier = Modifier
                    .weight(1f)
                    .fillMaxWidth(),
                contentPadding = PaddingValues(bottom = 16.dp),
                verticalArrangement = Arrangement.spacedBy(12.dp)
            ) {
                if (isLoading) {
                    item { ListLoadingIndicator() }
                } else if (filteredNotifications.isEmpty()) {
                    item {
                        Text(
                            text = "No notifications",
                            style = MaterialTheme.typography.bodyMedium,
                            color = colorScheme.onSurfaceVariant
                        )
                    }
                } else {
                    items(filteredNotifications, key = { it.id }) { notification ->
                        val targetRoute = resolveNotificationRoute(notification.type)
                        NotificationCard(
                            notification = notification,
                            onMarkRead = { markRead(notification.id) },
                            onDelete = {
                                // B48: the Task was previously discarded. Firestore applies a
                                // delete to its local cache first, so the row disappears and
                                // *then* the server can reject it -- which is exactly how B38
                                // stayed invisible. Report it instead of assuming success.
                                FirestoreRepository.deleteNotification(notification.id)
                                    .addOnFailureListener { ex ->
                                        errorMessage = ex.localizedMessage
                                            ?: "Could not delete that notification."
                                    }
                            },
                            onOpen = targetRoute?.let {
                                {
                                    if (!notification.isRead) {
                                        markRead(notification.id)
                                    }
                                    onNavigate(it)
                                }
                            }
                        )
                    }
                }
            }
        }
    }
}

@Composable
private fun NotificationCard(
    notification: NotificationItem,
    onMarkRead: () -> Unit,
    onDelete: () -> Unit,
    onOpen: (() -> Unit)? = null
) {
    val colorScheme = MaterialTheme.colorScheme
    PhilviewCard(
        modifier = Modifier
            .fillMaxWidth()
            .heightIn(min = 72.dp)
            .then(if (onOpen != null) Modifier.clickable { onOpen() } else Modifier),
        backgroundColor = if (notification.isRead) {
            colorScheme.surface
        } else {
            colorScheme.primary.copy(alpha = 0.10f)
        }
    ) {
        Column(modifier = Modifier.padding(16.dp)) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                val important = isImportantNotification(notification.type, notification.title)
                NotificationKindIcon(type = notification.type, important = important)
                Spacer(modifier = Modifier.width(PhilviewSpacing.sm))
                Text(
                    text = notification.title,
                    color = colorScheme.onSurface,
                    style = MaterialTheme.typography.bodyLarge,
                    modifier = Modifier
                        .weight(1f)
                        .padding(end = 8.dp)
                        .then(
                            if (important) Modifier.semantics { contentDescription = "Needs attention: ${notification.title}" }
                            else Modifier
                        )
                )
                // B47: a card that opens something and a card that does nothing used to
                // be visually identical, so the only way to find out was to tap. The
                // chevron is the affordance; `general` notifications correctly show none.
                if (onOpen != null) {
                    Spacer(modifier = Modifier.width(PhilviewSpacing.xs))
                    Icon(
                        imageVector = Icons.Outlined.ChevronRight,
                        contentDescription = null,
                        tint = colorScheme.onSurfaceVariant,
                        modifier = Modifier.size(18.dp)
                    )
                }
            }
            Spacer(modifier = Modifier.height(4.dp))
            Text(text = notification.message, color = colorScheme.onSurfaceVariant)
            Spacer(modifier = Modifier.height(4.dp))
            Text(text = notification.timestamp, style = MaterialTheme.typography.labelSmall, color = colorScheme.onSurfaceVariant)
            Spacer(modifier = Modifier.height(PhilviewSpacing.sm))
            Row(horizontalArrangement = Arrangement.spacedBy(PhilviewSpacing.sm)) {
                // Q26: these carried `.width(100.dp)` / `.width(60.dp)`. A fixed box around
                // text that grows with the system font scale is the same class of defect as
                // the uGUI `minWidth` trap -- at font_scale 2.0 "Delete" wrapped mid-word to
                // "Dele / te". Let the label size itself; hold the *touch target* instead,
                // which is the thing that actually needs a floor.
                if (!notification.isRead) {
                    NotificationAction(
                        label = "Mark as read",
                        color = colorScheme.primary,
                        onClick = onMarkRead
                    )
                }
                NotificationAction(
                    label = "Delete",
                    color = colorScheme.onSurfaceVariant,
                    onClick = onDelete
                )
            }
        }
    }
}

/**
 * A text action inside a notification card.
 *
 * `clickable` is applied *before* the padding so the padded area is part of the touch
 * target rather than dead space around it, and `heightIn` holds the Material 48dp
 * minimum however the label reflows.
 */
@Composable
private fun NotificationAction(
    label: String,
    color: Color,
    onClick: () -> Unit
) {
    Text(
        text = label,
        color = color,
        modifier = Modifier
            .clip(RoundedCornerShape(PhilviewRadius.xs))
            .clickable { onClick() }
            .heightIn(min = 48.dp)
            .padding(horizontal = PhilviewSpacing.sm, vertical = PhilviewSpacing.md)
    )
}

/**
 * A notification filter tab: what the row shows, and what it means.
 *
 * `label` is what fits a quarter of the screen; `fullName` is the unabbreviated name, used as the
 * content description so shortening the visible text costs nothing in accessibility.
 *
 * The ORDER of this list is load-bearing: `filteredNotifications` selects by tab *index*, so
 * `Appts` filtering to `appointment` and `Payments` to `payment` is positional and nothing checks
 * it. Reorder the list and the labels keep working while silently applying each other's filter.
 */
private data class NotificationTab(val label: String, val fullName: String)

private val notificationTabs = listOf(
    NotificationTab("All", "All notifications"),
    NotificationTab("Unread", "Unread notifications"),
    NotificationTab("Appts", "Appointments"),
    NotificationTab("Payments", "Payments")
)

/**
 * B47: this list must stay in step with the two other places that enumerate
 * notification types — the tab filters above, and `notificationTypeColor()` in
 * `util/StatusColors.kt`. It previously covered only three of the six, so
 * `appointment` and `payment` notifications rendered a card that looked
 * identical to a tappable one and did nothing.
 *
 * `general` returns null deliberately: it has no destination. That is the only
 * type that should.
 */
private fun resolveNotificationRoute(type: String): String? =
    when (type.lowercase()) {
        "inquiry" -> AppRoute.Inquiries.route
        "document_request" -> AppRoute.DocumentRequests.route
        "interior_request" -> AppRoute.InteriorRequests.route
        "appointment" -> AppRoute.Appointments.route
        // Was only "payment", which nothing sends, so money notices opened nothing.
        "payment", "financial", "payment_reminder" -> AppRoute.Balance.route
        else -> null
    }

private fun notificationKindIcon(type: String): ImageVector =
    when (notificationKind(type)) {
        "appointment" -> Icons.Outlined.Event
        "inquiry" -> Icons.Outlined.ChatBubbleOutline
        "financial" -> Icons.Outlined.AccountBalanceWallet
        "payment_reminder" -> Icons.Outlined.NotificationsActive
        "document_request" -> Icons.Outlined.Description
        "interior_request" -> Icons.Outlined.Chair
        "account" -> Icons.Outlined.Person
        "marketing_event" -> Icons.Outlined.Campaign
        else -> Icons.Outlined.Info
    }

/** One icon per type (mock defense M2; web `NotificationIcon.tsx`), with a mark when it needs attention. */
@Composable
private fun NotificationKindIcon(type: String, important: Boolean = false) {
    Box(modifier = Modifier.size(24.dp)) {
        Icon(
            imageVector = notificationKindIcon(type),
            contentDescription = null,
            tint = MaterialTheme.colorScheme.onSurfaceVariant,
            modifier = Modifier.size(20.dp).align(Alignment.Center)
        )
        if (important) {
            Icon(
                imageVector = Icons.Filled.Error,
                contentDescription = null,
                tint = MaterialTheme.colorScheme.error,
                modifier = Modifier.size(12.dp).align(Alignment.TopEnd)
            )
        }
    }
}

/** "What the icons mean", folded by default so it never pushes the list down. */
@Composable
private fun NotificationLegend() {
    var open by remember { mutableStateOf(false) }
    val colorScheme = MaterialTheme.colorScheme
    Column(modifier = Modifier.fillMaxWidth()) {
        Text(
            text = if (open) "Hide what the icons mean" else "What the icons mean",
            color = colorScheme.primary,
            style = MaterialTheme.typography.labelMedium,
            modifier = Modifier
                .clickable { open = !open }
                .heightIn(min = 48.dp)
                .padding(vertical = PhilviewSpacing.md)
        )
        if (open) {
            NOTIFICATION_KINDS.forEach { kind ->
                Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.padding(vertical = 2.dp)) {
                    NotificationKindIcon(type = kind.type)
                    Spacer(modifier = Modifier.width(PhilviewSpacing.sm))
                    Text(text = kind.label, style = MaterialTheme.typography.bodySmall, color = colorScheme.onSurfaceVariant)
                }
            }
            Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.padding(vertical = 2.dp)) {
                Box(modifier = Modifier.size(24.dp)) {
                    Icon(
                        imageVector = Icons.Filled.Error,
                        contentDescription = null,
                        tint = colorScheme.error,
                        modifier = Modifier.size(16.dp).align(Alignment.Center)
                    )
                }
                Spacer(modifier = Modifier.width(PhilviewSpacing.sm))
                Text(text = "Needs attention", style = MaterialTheme.typography.bodySmall, color = colorScheme.onSurfaceVariant)
            }
            Spacer(modifier = Modifier.height(PhilviewSpacing.sm))
        }
    }
}
