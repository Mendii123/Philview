package com.example.philview_mobile.ui.screens

import com.example.philview_mobile.util.isListingRestricted
import com.example.philview_mobile.ui.components.rememberHeldPropertyIds
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.defaultMinSize
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.ui.graphics.RectangleShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.AccountBalanceWallet
import androidx.compose.material.icons.outlined.CalendarMonth
import androidx.compose.material.icons.outlined.Notifications
import androidx.compose.material.icons.outlined.TrendingUp
import androidx.compose.material3.BadgedBox
import androidx.compose.material3.Icon
import com.example.philview_mobile.ui.components.SquareIconButton as IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import coil.compose.AsyncImage
import com.example.philview_mobile.R
import com.example.philview_mobile.data.FirebaseProvider
import com.example.philview_mobile.data.FirestoreRepository
import com.example.philview_mobile.model.AccountBalance
import com.example.philview_mobile.model.Appointment
import com.example.philview_mobile.model.Inquiry
import com.example.philview_mobile.model.PaymentSchedule
import com.example.philview_mobile.model.Property
import com.example.philview_mobile.model.UserAccountProfile
import com.example.philview_mobile.model.UserProfile
import com.example.philview_mobile.model.WishlistEntry
import com.example.philview_mobile.model.UserTransaction
import com.example.philview_mobile.ui.components.ListErrorBanner
import com.example.philview_mobile.ui.components.ListLoadingIndicator
import com.example.philview_mobile.ui.components.PhilviewCard
import com.example.philview_mobile.ui.components.PhilviewLogo
import com.example.philview_mobile.ui.components.PrimaryButton
import com.example.philview_mobile.ui.components.PropertyCard
import com.example.philview_mobile.ui.components.SectionHeader
import com.example.philview_mobile.ui.components.StatusBadge
import com.example.philview_mobile.ui.navigation.AppRoute
import com.example.philview_mobile.ui.theme.PhilviewStatus
import com.example.philview_mobile.util.appointmentStatusColor
import com.example.philview_mobile.util.buildMyPropertiesView
import com.example.philview_mobile.util.inquiryStatusColor
import com.example.philview_mobile.util.ownedPropertyStatusColor
import com.example.philview_mobile.util.summarizeInquiries
import com.example.philview_mobile.util.formatMoney
import com.example.philview_mobile.util.MoneyVisibility
import com.example.philview_mobile.ui.components.AmountsToggle
import com.example.philview_mobile.util.formatDisplayDate
import com.example.philview_mobile.util.formatDisplayTime
import com.example.philview_mobile.util.containsProperty
import com.example.philview_mobile.util.hasAnyArModel
import com.example.philview_mobile.util.initials
import com.example.philview_mobile.util.isAppointmentPast
import com.example.philview_mobile.util.selectPreviousAppointment
import com.example.philview_mobile.util.selectTransactions
import kotlin.math.abs

@Composable
fun DashboardScreen(
    user: UserProfile,
    onNavigate: (String) -> Unit,
    onOpenNotifications: () -> Unit
) {
    // One buyer per house: another customer's house shows photo, name and status only.
    val heldIds = rememberHeldPropertyIds()
    val colorScheme = MaterialTheme.colorScheme
    val resolvedProfilePhotoUrl = user.photoUrl.ifBlank {
        FirebaseProvider.auth.currentUser?.photoUrl?.toString().orEmpty()
    }
    var accountProfile by remember { mutableStateOf(UserAccountProfile()) }
    var accountBalance by remember { mutableStateOf(AccountBalance()) }
    // Q34: one flag per listener, not one shared flag. The four listeners resolve
    // independently and feed different sections, so a shared flag would either hold
    // every section hostage to the slowest, or clear early and let the rest lie.
    // ActivityScreen makes the same argument for the same reason.
    //
    // Without these, the defaults above (UserAccountProfile()/AccountBalance()) render
    // a confident ₱0.00 and "No upcoming appointments yet." before anything has loaded,
    // and permanently after a rejected read — `onUpdate` never fires on a failed listener.
    var isLoadingProfile by remember { mutableStateOf(true) }
    var isLoadingBalance by remember { mutableStateOf(true) }
    var isLoadingAppointments by remember { mutableStateOf(true) }
    var isLoadingProperties by remember { mutableStateOf(true) }
    // B54: "Due Soon" falls back to the most recent debit when `accountBalance` carries no
    // schedule, and that fallback read the legacy `users/{uid}.transactions` array — which web
    // no longer writes. It now goes through the same source selection Balance uses.
    var transactionRows by remember { mutableStateOf<List<UserTransaction>>(emptyList()) }
    var isLoadingTransactions by remember { mutableStateOf(true) }
    val appointments = remember { mutableStateListOf<Appointment>() }
    val properties = remember { mutableStateListOf<Property>() }
    var errorMessage by remember { mutableStateOf<String?>(null) }
    // The heart on a featured card reads from this. No loading flag on purpose: an
    // absent heart makes no claim while it is missing, the same reasoning that keeps the
    // notification badge flagless. It briefly renders unsaved and then fills, which is
    // honest -- unlike an empty balance card, it never asserts something false.
    var wishlist by remember { mutableStateOf<List<WishlistEntry>>(emptyList()) }
    // Drives the count on the bell. Deliberately NOT given a loading flag like the five above:
    // those exist because their sections make a positive claim before data arrives ("₱0.00", "no
    // appointments"). A badge makes no claim while it is absent -- it simply is not drawn -- so
    // there is no early lie to prevent, and a spinner on a bell would be worse than nothing.
    var unreadNotifications by remember { mutableStateOf(0) }
    // Scope audit 2026-10-18 (thesis §7.6/7.7): the dashboard overviews the customer's active
    // properties and inquiries. Each section owns a flag, for the reason the Q34 note above gives.
    var schedules by remember { mutableStateOf<List<PaymentSchedule>>(emptyList()) }
    var isLoadingSchedules by remember { mutableStateOf(true) }
    var inquiries by remember { mutableStateOf<List<Inquiry>>(emptyList()) }
    var isLoadingInquiries by remember { mutableStateOf(true) }

    // B42: this filtered on status alone, so a Jul 28 appointment still sat under "Upcoming
    // Appointments" on Aug 11. The section claims to be upcoming, so it now means it. Nothing
    // is hidden — past-dated pending appointments are still listed on the Appointments screen,
    // flagged as awaiting confirmation.
    val upcomingAppointments = appointments.filter {
        val status = it.status.lowercase()
        (status == "confirmed" || status == "pending") && !isAppointmentPast(it)
    }
    val featuredProperties = properties
        .filter { it.status.equals("available", ignoreCase = true) }
        .ifEmpty { properties }
        .sortedWith(
            // AR first (it is a 3D teaser), then the repository's newest-first order (sortedWith is stable).
            compareByDescending<Property> { it.hasAnyArModel() }
        )

    // Left unwrapped for the same reason `featuredProperties` is: a `remember` keyed on these
    // would be the staleness trap this file already documents.
    val dueSoonTransactions = selectTransactions(
        collection = transactionRows,
        isCollectionLoaded = !isLoadingTransactions,
        legacy = accountProfile.transactions,
        isLegacyLoaded = !isLoadingProfile,
        legacyCredits = accountProfile.credits,
        legacyDebits = accountProfile.debits
    )

    DisposableEffect(user.id, user.email) {
        val profileListener = FirestoreRepository.listenUserAccountProfile(
            userId = user.id,
            onUpdate = {
                isLoadingProfile = false
                accountProfile = it
            },
            onError = { error ->
                isLoadingProfile = false
                errorMessage = error.localizedMessage
            }
        )
        val transactionsListener = FirestoreRepository.listenTransactionsForUser(
            userId = user.id,
            onUpdate = {
                isLoadingTransactions = false
                transactionRows = it
            },
            onError = { error ->
                isLoadingTransactions = false
                errorMessage = error.localizedMessage
            }
        )
        // Q32: this swallowed its error with `onError = {}` while both sibling listeners
        // here report theirs. The balance card would simply stay blank on a rejected read.
        val balanceListener = FirestoreRepository.listenAccountBalance(
            userId = user.id,
            onUpdate = {
                isLoadingBalance = false
                accountBalance = it
            },
            onError = { error ->
                isLoadingBalance = false
                errorMessage = error.localizedMessage
            }
        )
        val appointmentListener = FirestoreRepository.listenAppointmentsForUser(
            userId = user.id,
            onUpdate = { list ->
                isLoadingAppointments = false
                appointments.clear()
                appointments.addAll(list)
            },
            onError = { error ->
                isLoadingAppointments = false
                errorMessage = error.localizedMessage
            }
        )
        val propertiesListener = FirestoreRepository.listenProperties(
            onUpdate = { list ->
                isLoadingProperties = false
                properties.clear()
                properties.addAll(list)
            },
            onError = { error ->
                isLoadingProperties = false
                errorMessage = error.localizedMessage
            }
        )
        val notificationsListener = FirestoreRepository.listenNotificationsForUser(
            userId = user.id,
            onUpdate = { list -> unreadNotifications = list.count { !it.isRead } },
            // Deliberately quiet rather than writing `errorMessage`. The five listeners above own
            // visible sections, so a failed read there has to say so. This one only decides whether
            // a badge is drawn, and the customer can neither act on the failure nor even tell which
            // control it refers to -- an app-wide red banner reading "PERMISSION_DENIED" because a
            // badge count could not load is a worse outcome than a bell with no number. The count
            // stays 0, which is what it already was, and Notifications reports the failure properly
            // when opened. Same log-don't-surface reasoning as B51/B55.
            onError = { unreadNotifications = 0 }
        )
        // Same shape as PropertiesScreen's. The listener drives the icon, so a write is
        // never mirrored into local state -- one source, and the heart cannot disagree
        // with the collection.
        val wishlistListener = FirestoreRepository.listenWishlist(
            userId = user.id,
            onUpdate = { entries -> wishlist = entries },
            onError = { error -> errorMessage = error.localizedMessage }
        )
        // The same per-customer queries My Properties and My Inquiries run (rules: customerId /
        // userId must be the signed-in uid), so the summary cannot disagree with either screen.
        val schedulesListener = FirestoreRepository.listenPaymentSchedulesForUser(
            userId = user.id,
            onUpdate = {
                isLoadingSchedules = false
                schedules = it
            },
            onError = { error ->
                isLoadingSchedules = false
                errorMessage = error.localizedMessage
            }
        )
        val inquiriesListener = FirestoreRepository.listenInquiriesByUserId(
            userId = user.id,
            onUpdate = {
                isLoadingInquiries = false
                inquiries = it
            },
            onError = { error ->
                isLoadingInquiries = false
                errorMessage = error.localizedMessage
            }
        )
        onDispose {
            schedulesListener.remove()
            inquiriesListener.remove()
            wishlistListener.remove()
            profileListener.remove()
            transactionsListener.remove()
            balanceListener.remove()
            appointmentListener.remove()
            propertiesListener.remove()
            notificationsListener.remove()
        }
    }

    Column(
        modifier = Modifier
            .fillMaxWidth()
            .verticalScroll(rememberScrollState())
            .background(colorScheme.background)
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .background(PhilviewStatus.colors.appBar)
                .statusBarsPadding()
                .padding(horizontal = 24.dp, vertical = 12.dp)
        ) {
            Box(
                modifier = Modifier.fillMaxWidth(),
                contentAlignment = Alignment.Center
            ) {
                PhilviewLogo(
                    onBackground = PhilviewStatus.colors.appBar,
                    modifier = Modifier.height(48.dp)
                )
            }

            Spacer(modifier = Modifier.height(16.dp))
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    modifier = Modifier
                        .clickable { onNavigate(AppRoute.Menu.route) }
                        .clearAndSetSemantics {
                            contentDescription = "Profile. Welcome, ${user.firstName} ${user.lastName}."
                        }
                ) {
                    Box(
                        modifier = Modifier
                            .size(48.dp)
                            .clip(RectangleShape)
                            .background(PhilviewStatus.colors.onAppBar.copy(alpha = 0.2f)),
                        contentAlignment = Alignment.Center
                    ) {
                        if (resolvedProfilePhotoUrl.isNotBlank()) {
                            AsyncImage(
                                model = resolvedProfilePhotoUrl,
                                contentDescription = "Profile Photo",
                                modifier = Modifier.matchParentSize(),
                                contentScale = ContentScale.Crop
                            )
                        } else {
                            Text(
                                text = initials(user.firstName, user.lastName),
                                color = PhilviewStatus.colors.onAppBar,
                                fontWeight = FontWeight.SemiBold
                            )
                        }
                    }
                    Spacer(modifier = Modifier.width(12.dp))
                    Column {
                        Text(
                            text = "Welcome,",
                            style = MaterialTheme.typography.bodyMedium,
                            color = PhilviewStatus.colors.onAppBar.copy(alpha = 0.8f)
                        )
                        Text(
                            text = "${user.firstName} ${user.lastName}",
                            style = MaterialTheme.typography.titleSmall,
                            color = PhilviewStatus.colors.onAppBar
                        )
                    }
                }
                // The count is announced through the button's own content description rather than
                // left to the Badge, because a bare "5" read out on its own says nothing.
                val notificationsLabel = when {
                    unreadNotifications == 0 -> "Notifications"
                    unreadNotifications == 1 -> "Notifications, 1 unread"
                    else -> "Notifications, $unreadNotifications unread"
                }
                BadgedBox(
                    badge = {
                        // No badge at zero -- an empty badge is a claim that something is waiting.
                        if (unreadNotifications > 0) {
                            // Material Badge has a fixed full-corner shape, independent of theme.
                            Box(
                                modifier = Modifier.defaultMinSize(minWidth = 16.dp, minHeight = 16.dp)
                                    .background(MaterialTheme.colorScheme.error, RectangleShape)
                                    .padding(horizontal = 4.dp),
                                contentAlignment = Alignment.Center
                            ) {
                                Text(
                                    text = if (unreadNotifications > 99) "99+" else "$unreadNotifications",
                                    color = MaterialTheme.colorScheme.onError,
                                    style = MaterialTheme.typography.labelSmall
                                )
                            }
                        }
                    }
                ) {
                    IconButton(
                        onClick = onOpenNotifications,
                        modifier = Modifier
                            .size(40.dp)
                            .clip(RectangleShape)
                            .background(PhilviewStatus.colors.onAppBar.copy(alpha = 0.2f))
                            .semantics { contentDescription = notificationsLabel }
                    ) {
                        Icon(
                            imageVector = Icons.Outlined.Notifications,
                            contentDescription = null,
                            tint = PhilviewStatus.colors.onAppBar,
                            modifier = Modifier.size(20.dp)
                        )
                    }
                }
            }

            // Team QA 2026-10-28 (nesties): the "Image Search a Property" tile is gone; a photo is
            // attached in the Philip chat instead, which still sends it only to the image model.
        }

        Column(modifier = Modifier.padding(24.dp)) {
            // Q32: first thing in the content column, not the last. This screen scrolls,
            // and the message used to sit after every card — below the balance, the
            // appointments and the property list — so a failed read was reported
            // somewhere the customer would only reach by scrolling to the very bottom.
            ListErrorBanner(message = errorMessage)

            // Mock defense 2026-10-21 (M20): the scope's §7.7 order -- scheduled viewings, account
            // balance (with the next due payment), active properties, inquiries, featured properties.
            SectionHeader(
                title = "Upcoming Appointments",
                actionText = "View All",
                onAction = { onNavigate(AppRoute.Appointments.route) }
            )
            Spacer(modifier = Modifier.height(12.dp))
            if (isLoadingAppointments) {
                ListLoadingIndicator()
            } else if (upcomingAppointments.isEmpty()) {
                // "No upcoming appointments yet." was accurate and still read as though the app had
                // forgotten the customer: "yet" is first-run language, and this account had 14
                // appointments behind it. Nothing is upcoming, so the section says so plainly and
                // then shows what actually happened last instead of stopping at a dead end.
                Text(
                    text = "Nothing coming up.",
                    style = MaterialTheme.typography.bodyMedium,
                    color = colorScheme.onSurfaceVariant
                )
                // Null for a genuinely first-time customer, and for one whose whole history is
                // cancellations — both get the plain line above with nothing appended.
                val previousAppointment = selectPreviousAppointment(appointments)
                if (previousAppointment != null) {
                    Spacer(modifier = Modifier.height(12.dp))
                    Text(
                        text = "Last appointment",
                        style = MaterialTheme.typography.labelMedium,
                        color = colorScheme.onSurfaceVariant
                    )
                    Spacer(modifier = Modifier.height(8.dp))
                    PhilviewCard(modifier = Modifier.fillMaxWidth()) {
                        Column(modifier = Modifier.padding(16.dp)) {
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.SpaceBetween
                            ) {
                                // weight(1f) is not optional next to the badge -- without it the
                                // text is measured against the full width and the badge silently
                                // gets none (Q18/Q20/Q21).
                                Column(modifier = Modifier.weight(1f).padding(end = 8.dp)) {
                                    Text(
                                        text = previousAppointment.propertyName,
                                        style = MaterialTheme.typography.bodyLarge,
                                        color = colorScheme.onSurface
                                    )
                                    Spacer(modifier = Modifier.height(4.dp))
                                    Row(verticalAlignment = Alignment.CenterVertically) {
                                        Icon(
                                            imageVector = Icons.Outlined.CalendarMonth,
                                            contentDescription = null,
                                            tint = colorScheme.onSurfaceVariant,
                                            modifier = Modifier.size(14.dp)
                                        )
                                        Spacer(modifier = Modifier.width(6.dp))
                                        Text(
                                            text = "${formatDisplayDate(previousAppointment.date)} at ${formatDisplayTime(previousAppointment.time)}",
                                            style = MaterialTheme.typography.bodyMedium,
                                            color = colorScheme.onSurfaceVariant
                                        )
                                    }
                                    if (previousAppointment.type.isNotBlank()) {
                                        Spacer(modifier = Modifier.height(4.dp))
                                        Text(
                                            text = previousAppointment.type,
                                            style = MaterialTheme.typography.bodySmall,
                                            color = colorScheme.onSurfaceVariant
                                        )
                                    }
                                }
                                // No contentColor -- StatusBadge derives a readable one from the
                                // background, and passing white is what broke eight badges before.
                                StatusBadge(
                                    text = previousAppointment.status,
                                    hue = appointmentStatusColor(previousAppointment.status)
                                )
                            }
                        }
                    }
                    // There is no Spacer between this whole block and the "Schedule New
                    // Appointment" button below it -- the upcoming-appointments branch gets away
                    // with that because each of its cards carries `.padding(bottom = 12.dp)`, so
                    // the last one supplies the gap itself. This card has to bring its own.
                    // 16 rather than 12: that branch is separating repeated list rows, whereas this
                    // is a labelled sub-block ending against a primary CTA.
                    Spacer(modifier = Modifier.height(16.dp))
                }
            } else {
                upcomingAppointments.forEach { appointment ->
                    PhilviewCard(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(bottom = 12.dp)
                    ) {
                        Column(modifier = Modifier.padding(16.dp)) {
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.SpaceBetween
                            ) {
                                Column(modifier = Modifier.weight(1f).padding(end = 8.dp)) {
                                    Text(
                                        text = appointment.propertyName,
                                        style = MaterialTheme.typography.bodyLarge,
                                        color = colorScheme.onSurface
                                    )
                                    Spacer(modifier = Modifier.height(4.dp))
                                    Row(verticalAlignment = Alignment.CenterVertically) {
                                        Icon(
                                            imageVector = Icons.Outlined.CalendarMonth,
                                            contentDescription = null,
                                            tint = colorScheme.onSurfaceVariant,
                                            modifier = Modifier.size(14.dp)
                                        )
                                        Spacer(modifier = Modifier.width(6.dp))
                                        Text(
                                            text = "${formatDisplayDate(appointment.date)} at ${formatDisplayTime(appointment.time)}",
                                            style = MaterialTheme.typography.bodyMedium,
                                            color = colorScheme.onSurfaceVariant
                                        )
                                    }
                                }
                                StatusBadge(
                                    text = appointment.status,
                                    hue = appointmentStatusColor(appointment.status)
                                )
                            }
                        }
                    }
                }
            }
            // The only boundary on this screen that had no spacer at all: the button's top edge sat
            // exactly on the previous element's bottom edge -- measured at 0 px on `rubypro`, with
            // "Nothing coming up." ending at y=1192 and the button starting at y=1192. It reads as
            // the text being part of the button. This sits AFTER the if/else deliberately, so it
            // covers both branches: the empty state *and* the appointment list, whose last card
            // touched the button the same way. 12.dp is this section's own within-section rhythm
            // (the same gap already used under the section header); 24.dp is the screen's
            // between-section gap and would wrongly read as a section break before the section's
            // own action.
            Spacer(modifier = Modifier.height(12.dp))
            PrimaryButton(
                text = "Schedule New Appointment",
                modifier = Modifier.fillMaxWidth(),
                onClick = { onNavigate(AppRoute.Appointments.route) }
            )

            Spacer(modifier = Modifier.height(24.dp))
            // Q34: the financial section's lie is not an empty-state string — it is a
            // confident ₱0.00 rendered from the `UserAccountProfile()`/`AccountBalance()`
            // defaults before either listener has answered. A spinner is the honest
            // stand-in; "Due Soon"'s "No upcoming payments" is covered by the same guard.
            // B54 added a third store to this guard: "Due Soon" falls back to the latest debit
            // from the transactions collection, so answering before it lands would print
            // "No upcoming payments" to a customer who has one.
            if (isLoadingProfile || isLoadingBalance || dueSoonTransactions.isLoading) {
                ListLoadingIndicator()
            } else {
            Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                PhilviewCard(
                    modifier = Modifier.weight(1f),
                    // Plan 2026-09-27 (M3): appBar/onAppBar, not primary/onPrimary (B45) -- in dark mode `primary` is a
                    // light accent, so this Balance card was a pale slab on the dark page.
                    backgroundColor = PhilviewStatus.colors.appBar
                ) {
                    val onCard = PhilviewStatus.colors.onAppBar
                    Column(modifier = Modifier.padding(16.dp)) {
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            Icon(
                                imageVector = Icons.Outlined.AccountBalanceWallet,
                                contentDescription = null,
                                tint = onCard
                            )
                            Spacer(modifier = Modifier.width(8.dp))
                            Text(
                                text = "Balance",
                                style = MaterialTheme.typography.bodyMedium,
                                color = onCard.copy(alpha = 0.85f),
                                modifier = Modifier.weight(1f)
                            )
                            // One switch for every amount on the customer's screens (web AmountsToggle).
                            AmountsToggle(modifier = Modifier.size(32.dp), tint = onCard)
                        }
                        Spacer(modifier = Modifier.height(8.dp))
                        Text(
                            text = formatMoney(accountProfile.available, MoneyVisibility.shown),
                            style = MaterialTheme.typography.titleMedium,
                            color = onCard
                        )
                        Text(
                            text = "Available ${formatMoney(accountProfile.available, MoneyVisibility.shown)}",
                            style = MaterialTheme.typography.labelSmall,
                            color = onCard.copy(alpha = 0.75f)
                        )
                    }
                }
                PhilviewCard(
                    modifier = Modifier.weight(1f),
                    // secondaryContainer, not the brand gold. White text on
                    // #F4C542 sits near 1.7:1 -- the amount and due date on
                    // this card were effectively unreadable.
                    backgroundColor = MaterialTheme.colorScheme.secondaryContainer
                ) {
                    val latestDebit = dueSoonTransactions.rows.firstOrNull { it.amount < 0 }
                    val dueAmount = if (accountBalance.monthlyDue > 0) {
                        accountBalance.monthlyDue
                    } else {
                        latestDebit?.let { abs(it.amount) } ?: 0.0
                    }
                    val dueDate = accountBalance.nextPaymentDate.ifBlank {
                        latestDebit?.date ?: "No upcoming payments"
                    }
                    val onCard = MaterialTheme.colorScheme.onSecondaryContainer
                    Column(modifier = Modifier.padding(16.dp)) {
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            Icon(
                                imageVector = Icons.Outlined.TrendingUp,
                                contentDescription = null,
                                tint = onCard
                            )
                            Spacer(modifier = Modifier.width(8.dp))
                            Text(
                                text = "Due Soon",
                                style = MaterialTheme.typography.bodyMedium,
                                color = onCard.copy(alpha = 0.85f)
                            )
                        }
                        Spacer(modifier = Modifier.height(8.dp))
                        Text(
                            text = formatMoney(dueAmount, MoneyVisibility.shown),
                            style = MaterialTheme.typography.titleMedium,
                            color = onCard
                        )
                        Text(
                            text = dueDate,
                            style = MaterialTheme.typography.labelSmall,
                            color = onCard.copy(alpha = 0.75f)
                        )
                    }
                }
            }
            }

            Spacer(modifier = Modifier.height(24.dp))
            SectionHeader(
                title = "Active Properties",
                actionText = "View All",
                onAction = { onNavigate(AppRoute.MyProperties.route) }
            )
            Spacer(modifier = Modifier.height(12.dp))
            // Transactions do not change what is owned or its status, so schedules alone decide it.
            val ownedProperties = buildMyPropertiesView(schedules).owned
            if (isLoadingSchedules) {
                ListLoadingIndicator()
            } else if (ownedProperties.isEmpty()) {
                Text(
                    text = "No properties yet. Purchases recorded by PMDI appear here.",
                    style = MaterialTheme.typography.bodyMedium,
                    color = colorScheme.onSurfaceVariant
                )
            } else {
                ownedProperties.forEach { owned ->
                    DashboardSummaryRow(
                        title = owned.propertyName,
                        detail = "${owned.percentPaid.toInt()}% paid",
                        status = statusLabel(owned.status),
                        hue = ownedPropertyStatusColor(statusKey(owned.status)),
                        onClick = { onNavigate(AppRoute.MyProperties.route) }
                    )
                }
            }

            Spacer(modifier = Modifier.height(24.dp))
            SectionHeader(
                title = "Inquiries",
                actionText = "View All",
                onAction = { onNavigate(AppRoute.Inquiries.route) }
            )
            Spacer(modifier = Modifier.height(12.dp))
            if (isLoadingInquiries) {
                ListLoadingIndicator()
            } else if (inquiries.isEmpty()) {
                Text(
                    text = "No inquiries yet.",
                    style = MaterialTheme.typography.bodyMedium,
                    color = colorScheme.onSurfaceVariant
                )
            } else {
                val summary = summarizeInquiries(inquiries.map { it.status })
                val answered = inquiries.count { !it.response.isNullOrBlank() }
                // The repository delivers them newest created first, the order My Inquiries lists them in.
                val latest = inquiries.first()
                DashboardSummaryRow(
                    title = latest.propertyName,
                    detail = listOfNotNull(
                        if (summary.total == 1) "1 inquiry" else "${summary.total} inquiries",
                        summary.highlight,
                        "$answered answered"
                    ).joinToString(" · "),
                    status = latest.status,
                    hue = inquiryStatusColor(latest.status),
                    onClick = { onNavigate(AppRoute.Inquiries.route) }
                )
            }

            Spacer(modifier = Modifier.height(24.dp))
            SectionHeader(
                title = "Featured Properties",
                actionText = "View All",
                // "View All" under Featured Properties means *all the properties*, so it goes to
                // the Properties tab. It pointed at Image Search since the initial commit, which
                // sent the customer to a camera/gallery picker from a button that promised a
                // catalog -- and Image Search has its own entry (since team QA 2026-10-28, the photo
                // button in the Philip chat), so nothing lost a route by this changing.
                onAction = { onNavigate(AppRoute.Properties.route) }
            )
            Spacer(modifier = Modifier.height(12.dp))
            if (isLoadingProperties) {
                ListLoadingIndicator()
            } else if (featuredProperties.isEmpty()) {
                Text(
                    text = "No featured properties yet.",
                    style = MaterialTheme.typography.bodyMedium,
                    color = colorScheme.onSurfaceVariant
                )
            } else {
                // Third copy of this rule, and the last place it was missing: the customer
                // could save from the Properties list and the map but not from the Dashboard,
                // which is the first properties surface they see. The Task is observed rather
                // than discarded (B38/B48) -- a rejected write must not leave a filled heart.
                val toggleSave: (Property) -> Unit = { property ->
                    val write = if (wishlist.containsProperty(property.id)) {
                        FirestoreRepository.removeFromWishlist(user.id, property.id)
                    } else {
                        FirestoreRepository.saveToWishlist(user.id, property.id)
                    }
                    write.addOnFailureListener { error -> errorMessage = error.localizedMessage }
                }
                featuredProperties.take(3).forEach { property ->
                    val hasArModel = property.hasAnyArModel()
                    val openArRoute = AppRoute.ArViewer.createRoute(property.id)
                    PropertyCard(
                        property = property,
                        restricted = isListingRestricted(property.id, property.status, heldIds ?: emptySet()),
                        modifier = Modifier.padding(bottom = 16.dp),
                        // The card tap opens the detail page, matching PropertiesScreen and the map
                        // tab -- this card was missed when the detail screen replaced the editor as
                        // the tap target everywhere else (PR #52, 2026-09-04).
                        onClick = { onNavigate(AppRoute.PropertyDetail.createRoute(property.id)) },
                        onPrimaryAction = if (hasArModel) ({ onNavigate(openArRoute) }) else null,
                        onSecondaryAction = { onNavigate(AppRoute.Appointments.route) },
                        isSaved = wishlist.containsProperty(property.id),
                        onToggleSave = { toggleSave(property) }
                    )
                }
            }

        }
    }
}

/** One tappable summary card: a title, a muted detail line and a status badge, in the appointment cards' layout. */
@Composable
private fun DashboardSummaryRow(
    title: String,
    detail: String,
    status: String,
    hue: Color,
    onClick: () -> Unit
) {
    val colorScheme = MaterialTheme.colorScheme
    PhilviewCard(
        modifier = Modifier
            .fillMaxWidth()
            .padding(bottom = 12.dp)
            .clickable(onClick = onClick)
    ) {
        Column(modifier = Modifier.padding(16.dp)) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween
            ) {
                // weight(1f) beside the badge, or a long name takes the row and the badge gets none (Q18).
                Column(modifier = Modifier.weight(1f).padding(end = 8.dp)) {
                    Text(
                        text = title,
                        style = MaterialTheme.typography.bodyLarge,
                        color = colorScheme.onSurface
                    )
                    Spacer(modifier = Modifier.height(4.dp))
                    Text(
                        text = detail,
                        style = MaterialTheme.typography.bodyMedium,
                        color = colorScheme.onSurfaceVariant
                    )
                }
                StatusBadge(text = status, hue = hue)
            }
        }
    }
}
