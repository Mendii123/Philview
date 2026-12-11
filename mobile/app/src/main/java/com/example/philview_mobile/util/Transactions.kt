package com.example.philview_mobile.util

import com.example.philview_mobile.model.UserTransaction

/**
 * Newest ENTERED first, then by payment date (Bench, 2026-11-09: newest created on top, as web's
 * `newestFirst()` orders the ledger). A back-dated payment recorded today therefore lists on top.
 */
val TRANSACTIONS_NEWEST_FIRST: Comparator<UserTransaction> =
    compareByDescending<UserTransaction> { it.enteredAtMs }.thenByDescending { it.date }

/**
 * Which store the rows on screen actually came from.
 *
 * [LEGACY] is the `users/{uid}.transactions` array. Web **stopped writing it** deliberately
 * (web `f485435`) because the array grew unbounded toward Firestore's 1MB document limit, and a
 * regression test there now forbids re-adding the mirror. It survives here only so accounts that
 * still carry historical rows keep rendering them.
 */
enum class TransactionSource {
    /** The top-level `transactions` collection, keyed by `customerId`. The authoritative source. */
    COLLECTION,

    /** The legacy `users/{uid}.transactions` array. Historical rows only. */
    LEGACY,

    /** Both stores are loaded and both are empty. */
    NONE
}

/**
 * The complete answer to "what financial rows do we show, and are we ready to show them?".
 *
 * [credits] and [debits] travel with [rows] on purpose: the totals must describe the rows the
 * customer is looking at. Web couples them the same way (`ClientDashboard.tsx:159-174`) — a
 * "Total credits" figure summed over a different set of rows than the list below it is a new bug,
 * not a saving.
 */
data class TransactionsResult(
    /** The rows to render, already truncated to the caller's limit. */
    val rows: List<UserTransaction>,
    /** How many rows the chosen source holds *before* truncation. Drives the "See all" control. */
    val totalCount: Int,
    val source: TransactionSource,
    /** True while an empty list would be a claim we cannot yet support. Never render an empty state on this. */
    val isLoading: Boolean,
    val credits: Double,
    val debits: Double
)

/**
 * Picks between the top-level `transactions` collection and the legacy per-user array, and decides
 * whether we know enough to render an empty state yet.
 *
 * **Both decisions live here together on purpose (B54).** A loading flag written against the user
 * document goes silently wrong the moment the source is the collection: it clears when the *user
 * doc* arrives rather than the *collection*, so the empty state resumes claiming "no transactions"
 * with a spinner in front of it making the claim look deliberate. Keeping the fallback rule and the
 * loading rule in one function makes that mistake unrepresentable.
 *
 * The precedence mirrors web (`ClientDashboard.tsx:151-158`): prefer the collection, and fall back
 * to the legacy array **only when the collection is loaded and empty**.
 *
 * Neither list is re-sorted. The collection arrives sorted by [TRANSACTIONS_NEWEST_FIRST] from
 * `FirestoreRepository.listenTransactionsForUser`, and the legacy array keeps whatever order web
 * wrote — re-sorting here would silently reorder historical rows.
 *
 * @param collection rows from the top-level collection; meaningless unless [isCollectionLoaded]
 * @param isCollectionLoaded whether the collection listener has delivered a snapshot (or failed)
 * @param legacy rows from `users/{uid}.transactions`
 * @param isLegacyLoaded whether the user-document listener has delivered a snapshot (or failed)
 * @param legacyCredits credits as already resolved for the user document (stored, else derived)
 * @param legacyDebits debits as already resolved for the user document (stored, else derived)
 * @param limit maximum rows to return, or null for all
 */
fun selectTransactions(
    collection: List<UserTransaction>,
    isCollectionLoaded: Boolean,
    legacy: List<UserTransaction>,
    isLegacyLoaded: Boolean,
    legacyCredits: Double = 0.0,
    legacyDebits: Double = 0.0,
    limit: Int? = null
): TransactionsResult {
    val preferCollection = isCollectionLoaded && collection.isNotEmpty()

    val source = when {
        preferCollection -> TransactionSource.COLLECTION
        isCollectionLoaded && legacy.isNotEmpty() -> TransactionSource.LEGACY
        // The collection has not landed yet, so preferring it is still possible. Showing legacy
        // rows in the meantime beats showing nothing; they are replaced, not contradicted.
        !isCollectionLoaded && legacy.isNotEmpty() -> TransactionSource.LEGACY
        else -> TransactionSource.NONE
    }

    val selected = when (source) {
        TransactionSource.COLLECTION -> collection
        TransactionSource.LEGACY -> legacy
        TransactionSource.NONE -> emptyList()
    }

    val rows = if (limit != null && limit >= 0) selected.take(limit) else selected

    // Only claim emptiness once every store that could still supply a row has reported.
    val isLoading = selected.isEmpty() && (!isCollectionLoaded || !isLegacyLoaded)

    val credits = if (source == TransactionSource.COLLECTION) {
        // A voided or cancelled row stays listed but no longer counts (team QA batch 6, QF-11).
        collection.filter { it.status == "completed" && it.amount > 0 }.sumOf { it.amount }
    } else {
        legacyCredits
    }
    val debits = if (source == TransactionSource.COLLECTION) {
        collection.filter { it.status == "completed" && it.amount < 0 }.sumOf { it.amount }
    } else {
        legacyDebits
    }

    return TransactionsResult(
        rows = rows,
        totalCount = selected.size,
        source = source,
        isLoading = isLoading,
        credits = credits,
        debits = debits
    )
}
