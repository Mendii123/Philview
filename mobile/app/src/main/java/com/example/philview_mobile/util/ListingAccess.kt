package com.example.philview_mobile.util

/**
 * One buyer per house (Bench, 2026-10-25, QA-8). Mirror of web `src/lib/listingAccess.ts`; the tests on
 * each side pin the notice. A house is TAKEN once its status is not Available (Reserved or Sold) or a
 * customer already holds it (a payment schedule, or a reservation/payment transaction). Every other
 * customer sees only its photo, name and status with [TAKEN_LISTING_NOTICE]: no price, specs, AR,
 * editor, booking or inquiry. The holder keeps the full listing. The server half lives on the web.
 */
const val TAKEN_LISTING_NOTICE = "This property is no longer available. For details, contact the Philstar office."

/** The transaction types that make a customer a house's holder (refunds and adjustments do not). */
val HOLDING_TRANSACTION_TYPES = setOf("reservation", "payment")

fun isListingRestricted(propertyId: String, status: String, heldIds: Set<String> = emptySet()): Boolean =
    !status.equals("Available", ignoreCase = true) && propertyId !in heldIds

/**
 * True when this transaction makes its customer the house's holder. Mirror of web
 * `isHoldingTransaction`: a row whose house was unlinked for non-payment (`released`, team QA
 * 2026-10-26) stays as history but no longer holds it.
 */
fun isHoldingTransaction(propertyId: String, type: String, released: Boolean): Boolean =
    propertyId.isNotBlank() && type in HOLDING_TRANSACTION_TYPES && !released

/** The houses a customer holds, from their own schedules' and transactions' property ids. */
fun heldPropertyIds(schedulePropertyIds: List<String>, transactions: List<Pair<String, String>>): Set<String> =
    (schedulePropertyIds.filter { it.isNotBlank() } +
        transactions.filter { (id, type) -> id.isNotBlank() && type in HOLDING_TRANSACTION_TYPES }.map { it.first })
        .toSet()
