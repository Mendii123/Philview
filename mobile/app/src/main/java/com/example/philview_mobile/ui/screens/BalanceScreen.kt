package com.example.philview_mobile.ui.screens

import androidx.compose.ui.graphics.RectangleShape

import android.widget.Toast
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyListState
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.AccountBalanceWallet
import androidx.compose.material.icons.outlined.ArrowDownward
import androidx.compose.material.icons.outlined.ArrowUpward
import androidx.compose.material.icons.outlined.ReceiptLong
import androidx.compose.material.icons.outlined.TrendingDown
import androidx.compose.material.icons.outlined.TrendingUp
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.ListItem
import androidx.compose.material3.ListItemDefaults
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.runtime.snapshotFlow
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.luminance
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.tooling.preview.Preview
import androidx.compose.ui.unit.dp
import androidx.compose.foundation.shape.RoundedCornerShape
import com.example.philview_mobile.R
import com.example.philview_mobile.data.FirebaseProvider
import com.example.philview_mobile.data.FirestoreRepository
import com.example.philview_mobile.model.AccountBalance
import com.example.philview_mobile.model.Quotation
import com.example.philview_mobile.model.UserAccountProfile
import com.example.philview_mobile.model.UserTransaction
import com.example.philview_mobile.ui.components.ConfirmActionDialog
import com.example.philview_mobile.ui.components.ListErrorBanner
import com.example.philview_mobile.ui.components.ListLoadingIndicator
import com.example.philview_mobile.ui.components.StatusBadge
import com.example.philview_mobile.ui.theme.PhilViewMobileTheme
import com.example.philview_mobile.ui.theme.PhilviewRadius
import com.example.philview_mobile.ui.theme.PhilviewElevation
import com.example.philview_mobile.ui.theme.PhilviewStatus
import com.example.philview_mobile.util.canRespondToQuotation
import com.example.philview_mobile.util.formatCurrency
import com.example.philview_mobile.util.formatMoney
import com.example.philview_mobile.util.MoneyVisibility
import com.example.philview_mobile.ui.components.AmountsToggle
import com.example.philview_mobile.util.StatementBalance
import com.example.philview_mobile.util.buildStatement
import com.example.philview_mobile.ui.components.ExportStatementButton
import com.example.philview_mobile.model.PaymentSchedule
import com.example.philview_mobile.util.TransactionsResult
import com.example.philview_mobile.util.isQuotationExpired
import com.example.philview_mobile.util.quotationStatusColor
import com.example.philview_mobile.util.selectTransactions
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.collectLatest
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.launch
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlinx.coroutines.withContext
import kotlin.coroutines.resume
import kotlin.math.abs
import java.net.HttpURLConnection
import java.net.URL
import java.time.Instant
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import org.json.JSONObject
import com.example.philview_mobile.ui.theme.figure
import com.example.philview_mobile.ui.theme.PhilviewRule
import com.example.philview_mobile.util.formatDisplayDateMillis
import com.example.philview_mobile.ui.components.PhilviewTopBar

private const val DEFAULT_CURRENCY_CODE = "PHP"

/** How many rows the "Recent transactions" section shows before "See all" expands it. */
private const val RECENT_TRANSACTION_LIMIT = 5

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun BalanceScreen(
    userId: String,
    /** The statement export's customer line and watermark (web uses the profile name). */
    customerName: String = "",
    customerEmail: String = "",
    onFabExpandedChange: (Boolean) -> Unit = {},
    /**
     * Opens My Properties. Balance answers "what do I owe PMDI?" from one aggregate; that screen
     * answers it per property, which this number structurally cannot once a customer owns two.
     */
    onOpenMyProperties: () -> Unit = {}
) {
    var profile by remember { mutableStateOf(UserAccountProfile()) }
    var accountBalance by remember { mutableStateOf(AccountBalance()) }
    var quotations by remember { mutableStateOf<List<Quotation>>(emptyList()) }
    var respondingQuotationId by remember { mutableStateOf<String?>(null) }
    var errorMessage by remember { mutableStateOf<String?>(null) }
    // B54: the top-level `transactions` collection, which is the only place web writes payments.
    var transactionRows by remember { mutableStateOf<List<UserTransaction>>(emptyList()) }
    // Respondent item 19: the statement export lists the customer's schedules too (web buildStatement).
    var schedules by remember { mutableStateOf<List<PaymentSchedule>>(emptyList()) }
    // Q34: one flag per store, cleared in `onError` too, or a rejected read is a permanent spinner.
    var isTransactionsLoaded by remember { mutableStateOf(false) }
    var isProfileLoaded by remember { mutableStateOf(false) }
    // Keyed on userId so switching account collapses the list again, matching the
    // `remember(user.id)` convention the other screens use for per-user view state.
    var showAllTransactions by rememberSaveable(userId) { mutableStateOf(false) }
    val listState = rememberLazyListState()
    val fabExpandedChange by rememberUpdatedState(onFabExpandedChange)
    val context = LocalContext.current
    val coroutineScope = rememberCoroutineScope()
    val baseUrl = remember { context.getString(R.string.philview_web_base_url).trim().trimEnd('/') }

    DisposableEffect(userId) {
        val profileReg = FirestoreRepository.listenUserAccountProfile(
            userId = userId,
            onUpdate = {
                isProfileLoaded = true
                profile = it
            },
            onError = { error ->
                isProfileLoaded = true
                errorMessage = error.localizedMessage
            }
        )
        // B54: this listener had never been called from anywhere -- `listenTransactionsForUser`
        // existed but had zero call sites, so Balance read payments only from the legacy
        // `users/{uid}.transactions` array. Web deleted the write that populated that array
        // (web `f485435`, because it grew unbounded toward the 1MB document limit) and now writes
        // only the top-level collection, so every web-recorded payment was invisible here.
        val transactionsReg = FirestoreRepository.listenTransactionsForUser(
            userId = userId,
            onUpdate = {
                isTransactionsLoaded = true
                transactionRows = it
            },
            onError = { error ->
                isTransactionsLoaded = true
                errorMessage = error.localizedMessage
            }
        )
        // Q32: these two swallowed their errors with `onError = {}` while the profile
        // listener above reported its own. On the one screen showing money that is the
        // worst place to be silent — a rejected `accountBalances` or `quotations` read
        // left the customer looking at a blank balance with no indication anything had
        // gone wrong. `onError` carries a `= {}` default, so this stayed invisible.
        val balanceReg = FirestoreRepository.listenAccountBalance(
            userId = userId,
            onUpdate = { accountBalance = it },
            onError = { error -> errorMessage = error.localizedMessage }
        )
        val quotationsReg = FirestoreRepository.listenQuotationsForUser(
            userId = userId,
            onUpdate = { quotations = it },
            onError = { error -> errorMessage = error.localizedMessage }
        )
        val schedulesReg = FirestoreRepository.listenPaymentSchedulesForUser(
            userId = userId,
            onUpdate = { schedules = it },
            onError = { error -> errorMessage = error.localizedMessage }
        )
        onDispose {
            profileReg.remove()
            transactionsReg.remove()
            balanceReg.remove()
            quotationsReg.remove()
            schedulesReg.remove()
        }
    }

    // B49: accepting or declining is irreversible -- `canRespondToQuotation()` refuses a
    // second response -- and it is the largest number in the app. Tapping now only *asks*;
    // the request is sent from the dialog's confirm button.
    var pendingResponse by remember { mutableStateOf<Pair<Quotation, String>?>(null) }

    val onRespondToQuotation: (Quotation, String) -> Unit = { quotation, status ->
        if (respondingQuotationId == null) {
            pendingResponse = quotation to status
        }
    }

    val sendQuotationResponse: (Quotation, String) -> Unit = { quotation, status ->
        if (respondingQuotationId == null) {
            respondingQuotationId = quotation.id
            coroutineScope.launch {
                val resultMessage = runCatching {
                    respondToQuotation(baseUrl, quotation.id, status)
                }.fold(
                    onSuccess = {
                        if (status == "accepted") "Quotation accepted." else "Quotation declined."
                    },
                    onFailure = { error -> error.message ?: "Failed to respond to quotation." }
                )
                respondingQuotationId = null
                Toast.makeText(context, resultMessage, Toast.LENGTH_SHORT).show()
            }
        }
    }

    LaunchedEffect(listState) {
        var previousIndex = 0
        var previousOffset = 0
        var lastExpanded = true
        var hasEmitted = false
        snapshotFlow { listState.firstVisibleItemIndex to listState.firstVisibleItemScrollOffset }
            .map { (index, offset) ->
                if (index != previousIndex) {
                    index < previousIndex
                } else {
                    offset < previousOffset
                }.also {
                    previousIndex = index
                    previousOffset = offset
                }
            }
            .distinctUntilChanged()
            .collectLatest { scrollingUp ->
                if (!hasEmitted) {
                    hasEmitted = true
                    return@collectLatest
                }
                if (scrollingUp != lastExpanded) {
                    lastExpanded = scrollingUp
                    fabExpandedChange(scrollingUp)
                }
            }
    }

    DisposableEffect(Unit) {
        fabExpandedChange(true)
        onDispose { fabExpandedChange(true) }
    }

    val transactionsResult = selectTransactions(
        collection = transactionRows,
        isCollectionLoaded = isTransactionsLoaded,
        legacy = profile.transactions,
        isLegacyLoaded = isProfileLoaded,
        legacyCredits = profile.credits,
        legacyDebits = profile.debits,
        limit = if (showAllTransactions) null else RECENT_TRANSACTION_LIMIT
    )
    val uiState = remember(profile, accountBalance, transactionsResult) {
        profile.toUiState(DEFAULT_CURRENCY_CODE, accountBalance, transactionsResult)
    }

    BalanceContent(
        uiState = uiState,
        errorMessage = errorMessage,
        listState = listState,
        onOpenMyProperties = onOpenMyProperties,
        onSeeAll = { showAllTransactions = !showAllTransactions },
        showingAllTransactions = showAllTransactions,
        quotations = quotations,
        respondingQuotationId = respondingQuotationId,
        onRespondToQuotation = onRespondToQuotation,
        isProfileLoaded = isProfileLoaded,
        topActions = {
            val authUser = FirebaseProvider.auth.currentUser
            val name = customerName.ifBlank { authUser?.email.orEmpty() }
            ExportStatementButton(
                exportedBy = name,
                buildStatement = {
                    buildStatement(
                        customerName = name,
                        customerEmail = customerEmail.ifBlank { authUser?.email.orEmpty() },
                        balance = StatementBalance(
                            availableBalance = uiState.availableBalance,
                            reservedAmount = uiState.reservedAmount,
                            totalPaid = uiState.totalPaid,
                            totalDue = uiState.totalDue,
                            monthlyDue = uiState.monthlyDue,
                            nextPaymentDate = uiState.nextPaymentDate
                        ),
                        // Every row, not the screen's first five.
                        transactions = transactionRows.ifEmpty { profile.transactions },
                        schedules = schedules
                    )
                }
            )
        }
    )

    pendingResponse?.let { (quotation, status) ->
        val accepting = status == "accepted"
        val property = quotation.propertyName.ifBlank { "this property" }
        ConfirmActionDialog(
            title = if (accepting) "Accept this quotation?" else "Decline this quotation?",
            message = if (accepting) {
                "You are accepting the quotation for $property at " +
                    "${formatCurrency(quotation.totalPrice, DEFAULT_CURRENCY_CODE)}. " +
                    "This is sent to Philstar and cannot be undone from the app."
            } else {
                "You are declining the quotation for $property. " +
                    "A new one would have to be issued by staff, so this cannot be undone from the app."
            },
            confirmLabel = if (accepting) "Accept" else "Decline",
            isDestructive = !accepting,
            onConfirm = {
                pendingResponse = null
                sendQuotationResponse(quotation, status)
            },
            onDismiss = { pendingResponse = null }
        )
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun BalanceContent(
    uiState: BalanceUiState,
    errorMessage: String?,
    listState: LazyListState,
    onSeeAll: () -> Unit,
    showingAllTransactions: Boolean = false,
    quotations: List<Quotation> = emptyList(),
    respondingQuotationId: String? = null,
    onRespondToQuotation: (Quotation, String) -> Unit = { _, _ -> },
    // B79: defaults to true so both @Preview call sites (which pass no profile data at all)
    // keep rendering the hero card rather than a permanent spinner.
    isProfileLoaded: Boolean = true,
    onOpenMyProperties: () -> Unit = {},
    topActions: @Composable () -> Unit = {},
    modifier: Modifier = Modifier
) {
    val colorScheme = MaterialTheme.colorScheme
    val isDarkTheme = colorScheme.background.luminance() < 0.5f
    val secondaryText = colorScheme.onSurfaceVariant

    Column(
        modifier = modifier
            .fillMaxSize()
            .background(colorScheme.background)
    ) {
        // Plan 2026-09-27 (M2): the shared bar, not a hand-rolled M3 TopAppBar -- those four left-aligned
        // their titles where every other screen centres them, and each had to opt into the B45 colours.
        PhilviewTopBar(title = "Balance", actions = { topActions(); AmountsToggle() })

        // Q32: above the list, never replacing it. Was previously the last item in the
        // LazyColumn, so a listener failure appeared below every transaction — the
        // anti-pattern ListErrorBanner exists to end.
        ListErrorBanner(
            message = errorMessage,
            modifier = Modifier.padding(start = 16.dp, end = 16.dp, top = 16.dp)
        )

        LazyColumn(
            state = listState,
            modifier = Modifier
                .weight(1f)
                .fillMaxWidth(),
            contentPadding = PaddingValues(16.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp)
        ) {
            item {
                // B79: `currentBalance`/`availableBalance` come straight from the profile
                // listener (`UserAccountProfile()` defaults both to 0), so rendering the hero
                // card before that listener answers prints a confident "₱0.00" -- the exact
                // failure `DashboardScreen`'s own balance card comment warns against, committed
                // here on the one screen whose whole purpose is showing money. A spinner is the
                // honest stand-in, matching every other gated section in this app.
                if (isProfileLoaded) {
                    BalanceHeroCard(
                        currentBalance = uiState.currentBalance,
                        availableBalance = uiState.availableBalance,
                        currencyCode = uiState.currencyCode
                    )
                } else {
                    ListLoadingIndicator()
                }
            }
            item {
                // The way in to the per-property view. This figure is ONE aggregate across
                // everything owed, so it cannot say how any single house stands.
                OutlinedButton(
                    onClick = onOpenMyProperties,
                    modifier = Modifier.fillMaxWidth(), shape = RectangleShape
                ) {
                    Text("View my properties")
                }
            }
            item {
                // Stacked, not side by side (2026-10-18): half a phone's width left a seven-figure
                // amount ~85 dp beside its icon, so "₱3,051,729.42" wrapped onto two lines.
                Column(
                    modifier = Modifier.fillMaxWidth(),
                    verticalArrangement = Arrangement.spacedBy(12.dp)
                ) {
                    SummaryStatCard(
                        label = "Total credits",
                        amount = uiState.credits,
                        currencyCode = uiState.currencyCode,
                        icon = Icons.Outlined.TrendingUp,
                        deltaIcon = Icons.Outlined.ArrowUpward,
                        containerColor = PhilviewStatus.colors.success.copy(alpha = 0.12f),
                        contentColor = PhilviewStatus.colors.success,
                        labelColor = secondaryText,
                        modifier = Modifier.fillMaxWidth()
                    )
                    SummaryStatCard(
                        label = "Total debits",
                        amount = abs(uiState.debits),
                        currencyCode = uiState.currencyCode,
                        icon = Icons.Outlined.TrendingDown,
                        deltaIcon = Icons.Outlined.ArrowDownward,
                        // tertiary, not error: money going out is a normal part
                        // of a payment plan, not a failure. Reserving red for
                        // things that actually went wrong is the point of
                        // having split the two colours apart.
                        containerColor = MaterialTheme.colorScheme.tertiary.copy(alpha = 0.12f),
                        contentColor = MaterialTheme.colorScheme.tertiary,
                        labelColor = secondaryText,
                        modifier = Modifier.fillMaxWidth()
                    )
                }
            }
            if (uiState.hasPaymentSchedule) {
                item {
                    PaymentDetailsCard(uiState = uiState)
                }
            }

            if (quotations.isNotEmpty()) {
                item {
                    Text(
                        text = "Quotations",
                        style = MaterialTheme.typography.titleMedium,
                        color = colorScheme.onBackground
                    )
                }
                items(quotations, key = { it.id }) { quotation ->
                    QuotationCard(
                        quotation = quotation,
                        currencyCode = uiState.currencyCode,
                        isResponding = respondingQuotationId == quotation.id,
                        onAccept = { onRespondToQuotation(quotation, "accepted") },
                        onDecline = { onRespondToQuotation(quotation, "declined") }
                    )
                }
            }

            item {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.SpaceBetween
                ) {
                    Text(
                        text = "Recent transactions",
                        // B54 turned this into a visibly broken control: the list caps at
                        // RECENT_TRANSACTION_LIMIT and `onSeeAll` was an empty lambda, which was
                        // invisible only because there were never any transactions to hide. It now
                        // expands in place, and is hidden entirely when nothing is being withheld.
                        modifier = Modifier.weight(1f),
                        style = MaterialTheme.typography.titleMedium,
                        color = colorScheme.onBackground
                    )
                    if (uiState.totalTransactionCount > RECENT_TRANSACTION_LIMIT) {
                        TextButton(onClick = onSeeAll, shape = RectangleShape) {
                            Text(
                                text = if (showingAllTransactions) {
                                    "Show less"
                                } else {
                                    "See all (${uiState.totalTransactionCount})"
                                }
                            )
                        }
                    }
                }
            }

            // Q34: an empty state here used to be unconditional, so a customer saw "no
            // transactions yet" before the first snapshot and permanently after a rejected read.
            if (uiState.isLoadingTransactions) {
                item {
                    ListLoadingIndicator()
                }
            } else if (uiState.transactions.isEmpty()) {
                item {
                    EmptyTransactionsState()
                }
            } else {
                item {
                    TransactionsList(
                        transactions = uiState.transactions,
                        currencyCode = uiState.currencyCode
                    )
                }
            }

        }
    }
}

@Composable
private fun BalanceHeroCard(
    currentBalance: Double,
    availableBalance: Double,
    currencyCode: String,
    modifier: Modifier = Modifier
) {
    val colorScheme = MaterialTheme.colorScheme
    val isDarkTheme = colorScheme.background.luminance() < 0.5f
    val secondaryText = colorScheme.onSurfaceVariant
    val gradient = Brush.linearGradient(
        colors = listOf(
            MaterialTheme.colorScheme.primary.copy(alpha = 0.16f),
            MaterialTheme.colorScheme.onSurface.copy(alpha = 0.08f)
        )
    )
    val amountStyle = MaterialTheme.typography.headlineMedium
        .figure()
        .copy(fontWeight = FontWeight.SemiBold)
    val availableStyle = MaterialTheme.typography.bodyMedium.figure()

    Card(
        modifier = modifier.fillMaxWidth(),
        shape = RoundedCornerShape(PhilviewRadius.md),
        colors = CardDefaults.cardColors(containerColor = colorScheme.surface),
        // `PhilviewElevation` is 0.dp at every step since 2026-09-14, so the outline is what
        // separates this card from the page. Hand-rolled `Card(...)`, so it does not inherit
        // `PhilviewCard`'s border.
        border = BorderStroke(PhilviewRule.width, colorScheme.outlineVariant),
        elevation = CardDefaults.cardElevation(defaultElevation = PhilviewElevation.level1)
    ) {
        Box(
            modifier = Modifier
                .fillMaxWidth()
                .clip(RoundedCornerShape(PhilviewRadius.md))
                .background(gradient)
                .padding(16.dp)
        ) {
            Column(
                modifier = Modifier.fillMaxWidth()
            ) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    verticalAlignment = Alignment.Top
                ) {
                    Column(modifier = Modifier.weight(1f)) {
                        Text(
                            text = "Current balance",
                            style = MaterialTheme.typography.labelLarge,
                            color = MaterialTheme.colorScheme.primary
                        )
                        Spacer(modifier = Modifier.height(8.dp))
                        Text(
                            text = formatMoney(currentBalance, MoneyVisibility.shown, currencyCode),
                            style = amountStyle,
                            color = colorScheme.onSurface
                        )
                        Spacer(modifier = Modifier.height(6.dp))
                        Text(
                            text = "Available: ${formatMoney(availableBalance, MoneyVisibility.shown, currencyCode)}",
                            style = availableStyle,
                            color = secondaryText
                        )
                    }
                    Icon(
                        imageVector = Icons.Outlined.AccountBalanceWallet,
                        contentDescription = "Wallet",
                        tint = MaterialTheme.colorScheme.primary.copy(alpha = 0.5f),
                        modifier = Modifier.size(36.dp)
                    )
                }
            }
        }
    }
}

@Composable
private fun SummaryStatCard(
    label: String,
    amount: Double,
    currencyCode: String,
    icon: androidx.compose.ui.graphics.vector.ImageVector,
    deltaIcon: androidx.compose.ui.graphics.vector.ImageVector,
    containerColor: Color,
    contentColor: Color,
    labelColor: Color,
    modifier: Modifier = Modifier
) {
    val amountStyle = MaterialTheme.typography.titleMedium.figure()
    Card(
        modifier = modifier,
        colors = CardDefaults.cardColors(containerColor = containerColor),
        // Flat, because both call sites pass a translucent [containerColor]
        // (`success`/`error` at 12% alpha). An elevated card with a translucent
        // container shows its own drop shadow *through* the surface, turning the
        // tint into a grey slab — that is B44. Same rule as `PhilviewCard`.
        elevation = CardDefaults.cardElevation(defaultElevation = PhilviewElevation.level0),
        shape = RoundedCornerShape(PhilviewRadius.md)
    ) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(16.dp),
            verticalAlignment = Alignment.CenterVertically
        ) {
            Box(
                modifier = Modifier
                    .size(36.dp)
                    .background(contentColor.copy(alpha = 0.15f), MaterialTheme.shapes.small),
                contentAlignment = Alignment.Center
            ) {
                Icon(
                    imageVector = icon,
                    contentDescription = null,
                    tint = contentColor
                )
            }
            Spacer(modifier = Modifier.width(12.dp))
            Column {
                Text(
                    text = label,
                    style = MaterialTheme.typography.labelMedium,
                    color = labelColor
                )
                Spacer(modifier = Modifier.height(4.dp))
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Icon(
                        imageVector = deltaIcon,
                        contentDescription = null,
                        tint = contentColor,
                        modifier = Modifier.size(14.dp)
                    )
                    Spacer(modifier = Modifier.width(6.dp))
                    Text(
                        text = formatMoney(amount, MoneyVisibility.shown, currencyCode),
                        style = amountStyle,
                        color = contentColor
                    )
                }
            }
        }
    }
}

@Composable
private fun TransactionRow(
    transaction: TransactionUiModel,
    currencyCode: String,
    modifier: Modifier = Modifier
) {
    val colorScheme = MaterialTheme.colorScheme
    val isDarkTheme = colorScheme.background.luminance() < 0.5f
    val secondaryText = colorScheme.onSurfaceVariant
    val amountColor = if (transaction.isCredit) {
        PhilviewStatus.colors.success
    } else {
        MaterialTheme.colorScheme.tertiary
    }
    val amountText = buildString {
        append(if (transaction.isCredit) "+" else "-")
        append(formatMoney(abs(transaction.amount), MoneyVisibility.shown, currencyCode))
    }
    val rowDescription = "${transaction.title}, ${transaction.subtitle}, $amountText"

    ListItem(
        modifier = modifier
            .fillMaxWidth()
            .heightIn(min = 56.dp)
            .semantics { contentDescription = rowDescription },
        headlineContent = {
            Text(
                text = transaction.title,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis
            )
        },
        supportingContent = {
            Text(
                text = transaction.subtitle,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
                style = MaterialTheme.typography.bodySmall,
                color = secondaryText
            )
        },
        leadingContent = {
            val initials = transactionInitials(transaction.title)
            Box(
                modifier = Modifier
                    .size(40.dp)
                    .background(MaterialTheme.colorScheme.primary.copy(alpha = 0.12f), MaterialTheme.shapes.small),
                contentAlignment = Alignment.Center
            ) {
                Text(
                    text = initials,
                    style = MaterialTheme.typography.labelMedium,
                    color = colorScheme.onSurface
                )
            }
        },
        trailingContent = {
            Text(
                text = amountText,
                style = MaterialTheme.typography.bodyMedium.figure(),
                color = amountColor,
                textAlign = TextAlign.End,
                modifier = Modifier.widthIn(min = 96.dp)
            )
        },
        colors = ListItemDefaults.colors(containerColor = Color.Transparent)
    )
}

@Composable
private fun TransactionsList(
    transactions: List<TransactionUiModel>,
    currencyCode: String,
    modifier: Modifier = Modifier
) {
    Column(modifier = modifier.fillMaxWidth()) {
        transactions.forEachIndexed { index, transaction ->
            TransactionRow(
                transaction = transaction,
                currencyCode = currencyCode
            )
            if (index < transactions.lastIndex) {
                HorizontalDivider()
            }
        }
    }
}

@Composable
private fun EmptyTransactionsState(modifier: Modifier = Modifier) {
    val colorScheme = MaterialTheme.colorScheme
    // onSurfaceVariant is now defined for both schemes, so the luminance sniff
    // this used to do is unnecessary -- the token already knows the theme.
    val secondaryText = colorScheme.onSurfaceVariant
    Column(
        modifier = modifier
            .fillMaxWidth()
            .padding(vertical = 12.dp),
        horizontalAlignment = Alignment.CenterHorizontally
    ) {
        Icon(
            imageVector = Icons.Outlined.ReceiptLong,
            contentDescription = "No transactions",
            tint = secondaryText,
            modifier = Modifier.size(32.dp)
        )
        Spacer(modifier = Modifier.height(8.dp))
        Text(
            text = "No transactions yet.",
            style = MaterialTheme.typography.bodyMedium,
            color = secondaryText
        )
    }
}

@Composable
private fun PaymentDetailsCard(uiState: BalanceUiState, modifier: Modifier = Modifier) {
    val colorScheme = MaterialTheme.colorScheme
    val isDarkTheme = colorScheme.background.luminance() < 0.5f
    val secondaryText = colorScheme.onSurfaceVariant

    Card(
        modifier = modifier.fillMaxWidth(),
        shape = RoundedCornerShape(PhilviewRadius.md),
        colors = CardDefaults.cardColors(containerColor = colorScheme.surface),
        // `PhilviewElevation` is 0.dp at every step since 2026-09-14, so the outline is what
        // separates this card from the page. Hand-rolled `Card(...)`, so it does not inherit
        // `PhilviewCard`'s border.
        border = BorderStroke(PhilviewRule.width, colorScheme.outlineVariant),
        elevation = CardDefaults.cardElevation(defaultElevation = PhilviewElevation.level1)
    ) {
        Column(modifier = Modifier.padding(16.dp)) {
            Text(
                text = if (uiState.propertyName.isNotBlank()) "Payment Schedule — ${uiState.propertyName}" else "Payment Schedule",
                style = MaterialTheme.typography.titleSmall,
                color = colorScheme.onSurface
            )
            Spacer(modifier = Modifier.height(12.dp))

            PaymentDetailRow(
                label = "Monthly Due",
                value = formatMoney(uiState.monthlyDue, MoneyVisibility.shown, uiState.currencyCode),
                valueColor = MaterialTheme.colorScheme.primary
            )
            if (uiState.nextPaymentDate.isNotBlank()) {
                PaymentDetailRow(label = "Next Payment", value = uiState.nextPaymentDate, valueColor = colorScheme.onSurface)
            }
            HorizontalDivider(modifier = Modifier.padding(vertical = 8.dp))
            PaymentDetailRow(label = "Total Paid", value = formatMoney(uiState.totalPaid, MoneyVisibility.shown, uiState.currencyCode), valueColor = PhilviewStatus.colors.success)
            PaymentDetailRow(label = "Reserved Amount", value = formatMoney(uiState.reservedAmount, MoneyVisibility.shown, uiState.currencyCode), valueColor = colorScheme.onSurface)
            PaymentDetailRow(
                label = "Total Due",
                value = formatMoney(uiState.totalDue, MoneyVisibility.shown, uiState.currencyCode),
                valueColor = MaterialTheme.colorScheme.tertiary
            )
            if (uiState.totalContractPrice > 0) {
                PaymentDetailRow(label = "Contract Price", value = formatMoney(uiState.totalContractPrice, MoneyVisibility.shown, uiState.currencyCode), valueColor = colorScheme.onSurface)
                Spacer(modifier = Modifier.height(8.dp))
                val progress = if (uiState.totalContractPrice > 0) {
                    (uiState.totalPaid / uiState.totalContractPrice).coerceIn(0.0, 1.0).toFloat()
                } else 0f
                androidx.compose.material3.LinearProgressIndicator(
                    progress = { progress },
                    modifier = Modifier.fillMaxWidth(),
                    color = MaterialTheme.colorScheme.primary,
                    trackColor = MaterialTheme.colorScheme.primary.copy(alpha = 0.12f)
                )
                Spacer(modifier = Modifier.height(4.dp))
                Text(
                    text = "${(progress * 100).toInt()}% paid",
                    style = MaterialTheme.typography.labelSmall,
                    color = secondaryText
                )
            }
        }
    }
}

@Composable
private fun PaymentDetailRow(label: String, value: String, valueColor: Color) {
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .padding(vertical = 4.dp),
        horizontalArrangement = Arrangement.SpaceBetween
    ) {
        Text(
            text = label,
            style = MaterialTheme.typography.bodyMedium,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
            modifier = Modifier.weight(1f).padding(end = 8.dp)
        )
        Text(text = value, style = MaterialTheme.typography.bodyMedium.figure(), color = valueColor, fontWeight = FontWeight.Medium)
    }
}

@Composable
private fun QuotationCard(
    quotation: Quotation,
    currencyCode: String,
    isResponding: Boolean,
    onAccept: () -> Unit,
    onDecline: () -> Unit,
    modifier: Modifier = Modifier
) {
    val colorScheme = MaterialTheme.colorScheme
    val displayStatus = if (isQuotationExpired(quotation)) "expired" else quotation.status
    val statusColor = quotationStatusColor(displayStatus)
    val canRespond = canRespondToQuotation(quotation) == null

    Card(
        modifier = modifier.fillMaxWidth(),
        shape = RoundedCornerShape(PhilviewRadius.md),
        colors = CardDefaults.cardColors(containerColor = colorScheme.surface),
        // `PhilviewElevation` is 0.dp at every step since 2026-09-14, so the outline is what
        // separates this card from the page. Hand-rolled `Card(...)`, so it does not inherit
        // `PhilviewCard`'s border.
        border = BorderStroke(PhilviewRule.width, colorScheme.outlineVariant),
        elevation = CardDefaults.cardElevation(defaultElevation = PhilviewElevation.level1)
    ) {
        Column(modifier = Modifier.padding(16.dp)) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.Top
            ) {
                Text(
                    text = quotation.propertyName.ifBlank { "Property quotation" },
                    style = MaterialTheme.typography.titleSmall,
                    color = colorScheme.onSurface,
                    modifier = Modifier
                        .weight(1f)
                        .padding(end = 8.dp)
                )
                StatusBadge(
                    text = displayStatus.replaceFirstChar { it.uppercaseChar() },
                    hue = statusColor
                )
            }
            Spacer(modifier = Modifier.height(12.dp))
            PaymentDetailRow(
                label = "Total Price",
                value = formatMoney(quotation.totalPrice, MoneyVisibility.shown, currencyCode),
                valueColor = colorScheme.onSurface
            )
            PaymentDetailRow(
                label = "Down Payment (${quotation.downPaymentPercentage.toInt()}%)",
                value = formatMoney(quotation.downPayment, MoneyVisibility.shown, currencyCode),
                valueColor = colorScheme.onSurface
            )
            PaymentDetailRow(
                label = "Est. Monthly Amortization",
                value = formatMoney(quotation.estimatedMonthlyAmortization, MoneyVisibility.shown, currencyCode),
                valueColor = MaterialTheme.colorScheme.primary
            )
            // Q19: `estimatedTotalPayable` is the loan plus its interest (see the web
            // repo's quotations.ts) — it is the total of the monthly payments and excludes the
            // down payment entirely. Labelled "Est. Total Payable" it read as a contradiction,
            // showing a figure *below* the total price. Naming it alongside the amortization
            // line above makes the relationship, and the exclusion, self-evident.
            PaymentDetailRow(
                label = "Est. Total Amortization",
                value = formatMoney(quotation.estimatedTotalPayable, MoneyVisibility.shown, currencyCode),
                valueColor = colorScheme.onSurface
            )
            PaymentDetailRow(
                label = "Valid Until",
                value = formatQuotationDate(quotation.validUntil),
                valueColor = colorScheme.onSurfaceVariant
            )
            if (quotation.notes.isNotBlank()) {
                Spacer(modifier = Modifier.height(8.dp))
                Text(
                    text = quotation.notes,
                    style = MaterialTheme.typography.bodySmall,
                    color = colorScheme.onSurfaceVariant
                )
            }
            if (canRespond) {
                Spacer(modifier = Modifier.height(12.dp))
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(12.dp)
                ) {
                    OutlinedButton(
                        onClick = onDecline,
                        enabled = !isResponding,
                        modifier = Modifier.weight(1f),
                        // Declining a quotation is genuinely destructive, so
                        // this one does get `error` -- which now means something
                        // specific, since it is no longer the same colour as
                        // every accent on the screen.
                        colors = ButtonDefaults.outlinedButtonColors(
                            contentColor = MaterialTheme.colorScheme.error
                        ), shape = RectangleShape
                    ) {
                        if (isResponding) {
                            CircularProgressIndicator(
                                modifier = Modifier.size(18.dp),
                                strokeWidth = 2.dp,
                                color = MaterialTheme.colorScheme.error
                            )
                        } else {
                            Text("Decline")
                        }
                    }
                    Button(
                        onClick = onAccept,
                        enabled = !isResponding,
                        modifier = Modifier.weight(1f),
                        colors = ButtonDefaults.buttonColors(
                            containerColor = MaterialTheme.colorScheme.primary,
                            contentColor = MaterialTheme.colorScheme.onPrimary
                        ), shape = RectangleShape
                    ) {
                        if (isResponding) {
                            CircularProgressIndicator(
                                modifier = Modifier.size(18.dp),
                                strokeWidth = 2.dp,
                                color = MaterialTheme.colorScheme.onPrimary
                            )
                        } else {
                            Text("Accept")
                        }
                    }
                }
            }
        }
    }
}

private fun formatQuotationDate(epochMillis: Long): String {
    return runCatching { formatDisplayDateMillis(epochMillis) }.getOrElse { "-" }
}

private suspend fun fetchQuotationIdToken(): String? = suspendCancellableCoroutine { continuation ->
    val firebaseUser = FirebaseProvider.auth.currentUser
    if (firebaseUser == null) {
        continuation.resume(null)
        return@suspendCancellableCoroutine
    }
    firebaseUser.getIdToken(false)
        .addOnSuccessListener { result -> continuation.resume(result.token) }
        .addOnFailureListener { continuation.resume(null) }
}

private suspend fun respondToQuotation(baseUrl: String, quotationId: String, status: String) {
    val idToken = fetchQuotationIdToken() ?: throw IllegalStateException("Not authenticated.")
    withContext(Dispatchers.IO) {
        val connection = (URL("$baseUrl/api/respond-quotation").openConnection() as HttpURLConnection).apply {
            requestMethod = "POST"
            connectTimeout = 15000
            readTimeout = 45000
            doOutput = true
            setRequestProperty("Content-Type", "application/json")
        }
        val payload = JSONObject().apply {
            put("idToken", idToken)
            put("quotationId", quotationId)
            put("status", status)
        }
        connection.outputStream.use { stream -> stream.write(payload.toString().toByteArray()) }

        val responseCode = connection.responseCode
        val stream = if (responseCode in 200..299) connection.inputStream else connection.errorStream
        val responseText = stream?.bufferedReader()?.use { it.readText() }.orEmpty()
        connection.disconnect()

        if (responseCode !in 200..299) {
            val message = runCatching { JSONObject(responseText).optString("error") }
                .getOrNull()
                ?.takeIf { it.isNotBlank() }
                ?: "Failed to respond to quotation."
            throw IllegalStateException(message)
        }
    }
}

data class BalanceUiState(
    val currencyCode: String,
    val currentBalance: Double,
    val availableBalance: Double,
    val credits: Double,
    val debits: Double,
    val transactions: List<TransactionUiModel>,
    val monthlyDue: Double = 0.0,
    val nextPaymentDate: String = "",
    val totalDue: Double = 0.0,
    val totalPaid: Double = 0.0,
    val reservedAmount: Double = 0.0,
    val totalContractPrice: Double = 0.0,
    val propertyName: String = "",
    val hasPaymentSchedule: Boolean = false,
    /** Rows the chosen source holds before truncation — drives the "See all" control. */
    val totalTransactionCount: Int = 0,
    val isLoadingTransactions: Boolean = false
)

data class TransactionUiModel(
    val id: String,
    val title: String,
    val subtitle: String,
    val amount: Double,
    val isCredit: Boolean
)

private fun UserAccountProfile.toUiState(
    currencyCode: String,
    accountBalance: AccountBalance,
    transactionsResult: TransactionsResult
): BalanceUiState {
    // B54: the rows, the credit total and the debit total all come from `transactionsResult` so
    // they always describe the same source. Reading rows from the collection while summing the
    // user document's stored credits would put a total on screen that the list below contradicts.
    val transactions = transactionsResult.rows.mapIndexed { index, transaction ->
        TransactionUiModel(
            id = transaction.id.ifBlank { "${transaction.label}-$index" },
            title = transaction.label.ifBlank { "Transaction" },
            subtitle = buildString {
                if (transaction.date.isNotBlank()) append(transaction.date)
                if (transaction.paymentMethod.isNotBlank()) {
                    if (isNotEmpty()) append(" · ")
                    append(transaction.paymentMethod)
                }
                if (transaction.referenceNumber.isNotBlank()) {
                    if (isNotEmpty()) append(" · ")
                    append(transaction.referenceNumber)
                }
                if (transaction.status == "voided") {
                    if (isNotEmpty()) append(" · ")
                    append("Voided")
                }
            }.ifBlank { "Date unavailable" },
            amount = transaction.amount,
            isCredit = transaction.amount >= 0
        )
    }
    val hasSchedule = accountBalance.monthlyDue > 0 || accountBalance.totalContractPrice > 0
    return BalanceUiState(
        currencyCode = currencyCode,
        // The website's Current Balance is the available balance; `balance` is only the legacy
        // base figure and read "₱0.00" here for a customer with payments on record.
        currentBalance = available,
        availableBalance = available,
        credits = transactionsResult.credits,
        debits = transactionsResult.debits,
        transactions = transactions,
        monthlyDue = accountBalance.monthlyDue,
        nextPaymentDate = accountBalance.nextPaymentDate,
        totalDue = accountBalance.totalDue,
        totalPaid = accountBalance.totalPaid,
        reservedAmount = accountBalance.reservedAmount,
        totalContractPrice = accountBalance.totalContractPrice,
        propertyName = accountBalance.propertyName,
        hasPaymentSchedule = hasSchedule,
        totalTransactionCount = transactionsResult.totalCount,
        isLoadingTransactions = transactionsResult.isLoading
    )
}

private fun transactionInitials(label: String): String {
    val parts = label.trim().split("\\s+".toRegex()).filter { it.isNotBlank() }
    val initials = parts.take(2).joinToString("") { it.first().uppercaseChar().toString() }
    return initials.ifBlank { "TX" }
}

@Preview(showBackground = true, widthDp = 360, heightDp = 640)
@Composable
private fun BalanceScreenPreview() {
    val previewState = BalanceUiState(
        currencyCode = "PHP",
        currentBalance = 67.0,
        availableBalance = 4400.0,
        credits = 5000.0,
        debits = 600.0,
        transactions = listOf(
            TransactionUiModel(
                id = "1",
                title = "Reservation Payment",
                subtitle = "Jan 12 - Online",
                amount = -600.0,
                isCredit = false
            ),
            TransactionUiModel(
                id = "2",
                title = "Monthly Credit",
                subtitle = "Jan 08 - Auto",
                amount = 2500.0,
                isCredit = true
            ),
            TransactionUiModel(
                id = "3",
                title = "Referral Bonus",
                subtitle = "Dec 30 - Rewards",
                amount = 2500.0,
                isCredit = true
            )
        )
    )
    PhilViewMobileTheme {
        BalanceContent(
            uiState = previewState,
            errorMessage = null,
            listState = rememberLazyListState(),
            onSeeAll = {}
        )
    }
}

@Preview(showBackground = true, widthDp = 360, heightDp = 640)
@Composable
private fun BalanceScreenDarkPreview() {
    val previewState = BalanceUiState(
        currencyCode = "PHP",
        currentBalance = 67.0,
        availableBalance = 4400.0,
        credits = 5000.0,
        debits = 600.0,
        transactions = emptyList()
    )
    PhilViewMobileTheme(darkTheme = true) {
        BalanceContent(
            uiState = previewState,
            errorMessage = null,
            listState = rememberLazyListState(),
            onSeeAll = {}
        )
    }
}
