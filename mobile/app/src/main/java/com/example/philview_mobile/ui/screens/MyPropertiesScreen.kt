package com.example.philview_mobile.ui.screens

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.ArrowBack
import androidx.compose.material.icons.outlined.Home
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import com.example.philview_mobile.ui.components.SquareIconButton as IconButton
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import com.example.philview_mobile.data.FirestoreRepository
import com.example.philview_mobile.model.PaymentSchedule
import com.example.philview_mobile.model.UserTransaction
import com.example.philview_mobile.util.buildMyPropertiesView
import com.example.philview_mobile.ui.components.PhilviewCard
import com.example.philview_mobile.ui.components.StatusBadge
import com.example.philview_mobile.util.MyPropertiesView
import com.example.philview_mobile.util.OwnedProperty
import com.example.philview_mobile.util.OwnedPropertyStatus
import com.example.philview_mobile.ui.theme.figure
import com.example.philview_mobile.util.formatMoney
import com.example.philview_mobile.util.MoneyVisibility
import com.example.philview_mobile.ui.components.AmountsToggle
import com.example.philview_mobile.util.ownedPropertyStatusColor
import com.example.philview_mobile.util.PURCHASE_STEPS
import com.example.philview_mobile.util.PurchaseProgress
import com.example.philview_mobile.util.purchaseStepStatusColor
import com.example.philview_mobile.util.purchaseStepStatusLabel
import com.example.philview_mobile.util.summarizePurchaseProgress
import com.example.philview_mobile.util.parseIsoMillis
import com.example.philview_mobile.util.formatDisplayDate
import com.example.philview_mobile.util.formatDisplayDateMillis
import com.example.philview_mobile.ui.components.PhilviewTopBar

/**
 * The customer's post-purchase screen -- one row per property they actually own.
 *
 * **Mirrors web's `MyPropertiesPage.tsx`.** Balance stays as it is and answers "what do I owe
 * PMDI?" from the single `accountBalances/{uid}` aggregate; this answers "how does THIS house
 * stand?", which that aggregate cannot express once a customer owns two.
 *
 * Figures go through `figure()` so amounts line up in a column, and status uses the same square
 * swatch `StatusBadge` draws everywhere else.
 */

private const val CURRENCY_CODE = "PHP"

/** Also drawn by DashboardScreen's Active Properties summary, so both say the same thing. */
internal fun statusLabel(status: OwnedPropertyStatus) = when (status) {
    OwnedPropertyStatus.PAID -> "Fully paid"
    OwnedPropertyStatus.OVERDUE -> "Overdue"
    OwnedPropertyStatus.ON_TRACK -> "On track"
}

internal fun statusKey(status: OwnedPropertyStatus) = when (status) {
    OwnedPropertyStatus.PAID -> "paid"
    OwnedPropertyStatus.OVERDUE -> "overdue"
    OwnedPropertyStatus.ON_TRACK -> "active"
}

/**
 * Stateful entry point, matching `BalanceScreen`'s shape: the screen owns its own subscriptions
 * rather than having PhilviewApp thread them down.
 *
 * **Two listeners, and one of them is new to this app.** `paymentSchedules` had no Android reader
 * at all before this -- Balance only ever read `accountBalances/{uid}` and `transactions/`.
 *
 * An error is held and shown rather than swallowed: an empty list and a denied read must stay
 * distinguishable, the same rule `FurnitureCatalogReader` follows.
 */
@Composable
fun MyPropertiesRoute(
    userId: String,
    onBack: () -> Unit,
    onOpenProperty: (String) -> Unit = {}
) {
    var schedules by remember { mutableStateOf<List<PaymentSchedule>>(emptyList()) }
    var transactions by remember { mutableStateOf<List<UserTransaction>>(emptyList()) }
    var progress by remember { mutableStateOf<List<PurchaseProgress>>(emptyList()) }
    var errorMessage by remember { mutableStateOf<String?>(null) }

    DisposableEffect(userId) {
        val scheduleReg = FirestoreRepository.listenPaymentSchedulesForUser(
            userId = userId,
            onUpdate = { schedules = it },
            onError = { errorMessage = "Could not load your payment schedules." }
        )
        val txReg = FirestoreRepository.listenTransactionsForUser(
            userId = userId,
            onUpdate = { transactions = it },
            onError = { errorMessage = "Could not load your payments." }
        )
        // QA #22: the purchase steps the accountant records on the website.
        val progressReg = FirestoreRepository.listenPurchaseProgressForUser(
            userId = userId,
            onUpdate = { progress = it },
            onError = { errorMessage = "Could not load your purchase progress." }
        )
        onDispose {
            scheduleReg.remove()
            txReg.remove()
            progressReg.remove()
        }
    }

    MyPropertiesScreen(
        view = buildMyPropertiesView(schedules, transactions),
        progress = progress,
        errorMessage = errorMessage,
        onBack = onBack,
        onOpenProperty = onOpenProperty
    )
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun MyPropertiesScreen(
    view: MyPropertiesView,
    progress: List<PurchaseProgress> = emptyList(),
    errorMessage: String? = null,
    onBack: () -> Unit,
    onOpenProperty: (String) -> Unit = {}
) {
    Scaffold(
        topBar = {
            // Plan 2026-09-27 (M2): was an M3 TopAppBar with NO colour override -- Material's default
            // light bar, the only non-navy app bar in the app.
            PhilviewTopBar(title = "My Properties", onBack = onBack, actions = { AmountsToggle() })
        }
    ) { padding ->
        val progressByProperty = progress.associateBy { it.propertyId }
        // A purchase can be under way before any payment schedule exists, so its steps get a card.
        val progressOnly = progress.filter { p -> view.owned.none { it.propertyId == p.propertyId } }
        if (view.owned.isEmpty() && progressOnly.isEmpty()) {
            EmptyOwnership(Modifier.fillMaxSize().padding(padding))
            return@Scaffold
        }

        LazyColumn(
            modifier = Modifier.fillMaxSize(),
            contentPadding = PaddingValues(
                start = 16.dp, end = 16.dp,
                top = padding.calculateTopPadding() + 16.dp,
                bottom = padding.calculateBottomPadding() + 24.dp
            ),
            verticalArrangement = Arrangement.spacedBy(16.dp)
        ) {
            if (errorMessage != null) {
                item {
                    Text(
                        text = errorMessage,
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.error
                    )
                }
            }

            if (view.owned.isNotEmpty()) item {
                Text(
                    text = if (view.count == 1) "1 property" else "${view.count} properties",
                    style = MaterialTheme.typography.bodyMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant
                )
                Text(
                    text = "Each has its own payment schedule. Your overall account total stays on Balance.",
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant
                )
            }

            items(view.owned, key = { it.propertyId }) { owned ->
                OwnedPropertyCard(owned, progressByProperty[owned.propertyId], onOpenProperty)
            }

            items(progressOnly, key = { "progress-" + it.id }) { p ->
                PhilviewCard(modifier = Modifier.fillMaxWidth()) {
                    Column(Modifier.padding(16.dp)) {
                        Text(
                            "Purchase in progress",
                            style = MaterialTheme.typography.labelMedium,
                            color = MaterialTheme.colorScheme.onSurfaceVariant
                        )
                        Text(p.propertyName.ifBlank { "Your property" }, style = MaterialTheme.typography.titleMedium)
                        Spacer(Modifier.height(8.dp))
                        PurchaseStepsList(p)
                    }
                }
            }

            if (view.unassignedTransactions.isNotEmpty()) {
                item {
                    // Never hidden: a transaction with no propertyId is real money, and this screen
                    // exists for transparency.
                    PhilviewCard(modifier = Modifier.fillMaxWidth()) {
                        Column(Modifier.padding(16.dp)) {
                            Text(
                                "Other payments on your account",
                                style = MaterialTheme.typography.titleSmall
                            )
                            Text(
                                "Recorded against your account rather than a specific property. " +
                                    "They are included in your Balance total.",
                                style = MaterialTheme.typography.bodySmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant
                            )
                            Spacer(Modifier.height(8.dp))
                            view.unassignedTransactions.take(8).forEach { t ->
                                AmountRow(t.label, formatMoney(t.amount, MoneyVisibility.shown, CURRENCY_CODE))
                            }
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun OwnedPropertyCard(owned: OwnedProperty, progress: PurchaseProgress?, onOpenProperty: (String) -> Unit) {
    PhilviewCard(modifier = Modifier.fillMaxWidth()) {
        Column(Modifier.padding(16.dp)) {
            Text(owned.propertyName, style = MaterialTheme.typography.titleMedium)
            if (owned.propertyType.isNotBlank()) {
                Text(
                    owned.propertyType,
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant
                )
            }
            Spacer(Modifier.height(8.dp))
            StatusBadge(
                text = statusLabel(owned.status),
                hue = ownedPropertyStatusColor(statusKey(owned.status))
            )

            if (owned.status == OwnedPropertyStatus.OVERDUE) {
                Spacer(Modifier.height(8.dp))
                Text(
                    text = if (owned.overduePeriods == 1) {
                        "1 payment is past its due date. Contact your accountant to settle it."
                    } else {
                        "${owned.overduePeriods} payments are past their due date. " +
                            "Contact your accountant to settle them."
                    },
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.error
                )
            }

            Spacer(Modifier.height(12.dp))
            HorizontalDivider()
            Spacer(Modifier.height(12.dp))

            AmountRow("Contract price", formatMoney(owned.totalPrice, MoneyVisibility.shown, CURRENCY_CODE))
            AmountRow("Down payment", formatMoney(owned.schedule.downPayment, MoneyVisibility.shown, CURRENCY_CODE))
            AmountRow("Monthly", formatMoney(owned.schedule.monthlyAmortization, MoneyVisibility.shown, CURRENCY_CODE))
            AmountRow("Paid to date", formatMoney(owned.totalPaid, MoneyVisibility.shown, CURRENCY_CODE))
            AmountRow(
                "Remaining",
                formatMoney(owned.remainingBalance, MoneyVisibility.shown, CURRENCY_CODE),
                emphasis = true
            )
            AmountRow("Payments made", "${owned.paidPeriods} of ${owned.totalPeriods}")
            AmountRow(
                "Next due",
                owned.nextDueDate?.let {
                    "${formatDisplayDate(it)} · ${formatMoney(owned.nextDueAmount ?: 0.0, MoneyVisibility.shown, CURRENCY_CODE)}"
                } ?: "Nothing outstanding"
            )

            Spacer(Modifier.height(12.dp))
            val percent = (owned.percentPaid / 100.0).toFloat().coerceIn(0f, 1f)
            LinearProgressIndicator(
                progress = { percent },
                modifier = Modifier
                    .fillMaxWidth()
                    .semantics {
                        contentDescription =
                            "${owned.propertyName} paid ${owned.percentPaid.toInt()} percent"
                    }
            )
            Text(
                text = "${"%.1f".format(owned.percentPaid)}% paid",
                style = MaterialTheme.typography.labelSmall.figure(),
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                modifier = Modifier.fillMaxWidth(),
                textAlign = TextAlign.End
            )

            Spacer(Modifier.height(12.dp))
            HorizontalDivider()
            Spacer(Modifier.height(8.dp))
            Text(
                "Purchase progress",
                style = MaterialTheme.typography.labelMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant
            )
            Spacer(Modifier.height(4.dp))
            if (progress != null) {
                PurchaseStepsList(progress)
            } else {
                Text(
                    "Steps appear here as our team records them.",
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant
                )
            }

            if (owned.transactions.isNotEmpty()) {
                Spacer(Modifier.height(12.dp))
                HorizontalDivider()
                Spacer(Modifier.height(8.dp))
                Text(
                    "Payments recorded against this property",
                    style = MaterialTheme.typography.labelMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant
                )
                Spacer(Modifier.height(4.dp))
                owned.transactions.take(6).forEach { t ->
                    AmountRow(t.label, formatMoney(t.amount, MoneyVisibility.shown, CURRENCY_CODE))
                }
            }
        }
    }
}

/** QA #22: the read-only step list, the same seven steps and wording as the website. */
@Composable
private fun PurchaseStepsList(progress: PurchaseProgress) {
    val summary = summarizePurchaseProgress(progress)
    Text(
        text = "${summary.done} of ${summary.applicable} steps done" +
            (summary.current?.let { " · Next: ${it.label}" } ?: " · All steps complete"),
        style = MaterialTheme.typography.bodySmall,
        color = MaterialTheme.colorScheme.onSurfaceVariant
    )
    Spacer(Modifier.height(4.dp))
    PURCHASE_STEPS.forEachIndexed { index, step ->
        val state = progress.steps[step.key]
        val status = state?.status ?: "pending"
        Row(
            modifier = Modifier.fillMaxWidth().padding(vertical = 6.dp),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.Top
        ) {
            Row(modifier = Modifier.weight(1f)) {
                Text(
                    "${index + 1}",
                    style = MaterialTheme.typography.labelSmall.figure(),
                    color = MaterialTheme.colorScheme.onSurfaceVariant
                )
                Spacer(Modifier.padding(start = 8.dp))
                Column {
                    Text(step.label, style = MaterialTheme.typography.bodyMedium)
                    Text(
                        step.detail,
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant
                    )
                    state?.note?.let {
                        Text(it, style = MaterialTheme.typography.bodySmall)
                    }
                }
            }
            Column(horizontalAlignment = Alignment.End) {
                StatusBadge(text = purchaseStepStatusLabel(status), hue = purchaseStepStatusColor(status))
                if (status == "done") {
                    state?.updatedAt?.let { parseIsoMillis(it) }?.let { formatDisplayDateMillis(it) }?.let {
                        Text(
                            it,
                            style = MaterialTheme.typography.labelSmall.figure(),
                            color = MaterialTheme.colorScheme.onSurfaceVariant
                        )
                    }
                }
            }
        }
    }
}

@Composable
private fun AmountRow(label: String, value: String, emphasis: Boolean = false) {
    Row(
        modifier = Modifier.fillMaxWidth().padding(vertical = 4.dp),
        horizontalArrangement = Arrangement.SpaceBetween,
        verticalAlignment = Alignment.CenterVertically
    ) {
        Text(
            label,
            style = MaterialTheme.typography.bodySmall,
            color = MaterialTheme.colorScheme.onSurfaceVariant
        )
        Text(
            value,
            style = if (emphasis) {
                MaterialTheme.typography.titleSmall.figure()
            } else {
                MaterialTheme.typography.bodySmall.figure()
            }
        )
    }
}

@Composable
private fun EmptyOwnership(modifier: Modifier = Modifier) {
    Box(modifier, contentAlignment = Alignment.Center) {
        Column(
            horizontalAlignment = Alignment.CenterHorizontally,
            modifier = Modifier.padding(32.dp)
        ) {
            Icon(
                Icons.Outlined.Home,
                contentDescription = null,
                tint = MaterialTheme.colorScheme.onSurfaceVariant
            )
            Spacer(Modifier.height(12.dp))
            Text("You have no properties yet.", style = MaterialTheme.typography.titleSmall)
            Spacer(Modifier.height(4.dp))
            Text(
                "Once PMDI records your purchase, the property and its payment schedule appear " +
                    "here with everything you have paid against it.",
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                textAlign = TextAlign.Center
            )
        }
    }
}
