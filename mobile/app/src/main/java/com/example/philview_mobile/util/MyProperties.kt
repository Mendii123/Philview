package com.example.philview_mobile.util

import com.example.philview_mobile.model.PaymentSchedule
import com.example.philview_mobile.model.UserTransaction
import kotlin.math.max
import kotlin.math.min

/**
 * "My Properties" -- the customer's post-purchase view, grouped per property.
 *
 * **MIRRORED FROM WEB** (`src/lib/myProperties.ts`). Same derivation, same field names, same
 * ordering, same edge cases -- there is **no build-time link** between the two, so the tests on each
 * side are the link, exactly the arrangement `PasswordPolicy.kt`, `GlbValidation.kt` and
 * `PropertyDetails.kt` already use. Change one, change the other in the same pass.
 *
 * **It adds no collection and no field.** `paymentSchedules` is already keyed per customer AND
 * property and `transactions` already carry an optional `propertyId`; both are read straight from
 * the documents web writes. What Android lacked was a listener, not data.
 *
 * **Why this is separate from Balance rather than a section inside it.** `accountBalances/{uid}` is
 * one aggregate across everything owed. That is the right answer to *"what do I owe PMDI?"* and the
 * wrong answer to *"is the Malolos house on track?"* -- the moment a customer owns two properties a
 * payment against one moves the number representing the other. Balance is unchanged.
 */

enum class OwnedPropertyStatus { PAID, OVERDUE, ON_TRACK }

data class OwnedProperty(
    val propertyId: String,
    val propertyName: String,
    val propertyType: String,
    val schedule: PaymentSchedule,
    val transactions: List<UserTransaction>,
    val totalPrice: Double,
    val totalPaid: Double,
    val remainingBalance: Double,
    /** 0..100, clamped. Guards a zero payable from producing NaN or Infinity. */
    val percentPaid: Double,
    val paidPeriods: Int,
    val totalPeriods: Int,
    val overduePeriods: Int,
    val nextDueDate: String?,
    val nextDueAmount: Double?,
    val status: OwnedPropertyStatus
)

data class MyPropertiesView(
    val owned: List<OwnedProperty>,
    /**
     * Transactions with no `propertyId`, or one matching no schedule.
     *
     * **Surfaced, never dropped.** A naive group-by would silently hide real money from the
     * customer, which is the worst defect possible on a screen whose whole purpose is transparency.
     */
    val unassignedTransactions: List<UserTransaction>,
    val portfolioTotalPrice: Double,
    val portfolioTotalPaid: Double,
    val portfolioRemaining: Double
) {
    val count: Int get() = owned.size
}

private fun isPaid(status: String) = status.equals("paid", ignoreCase = true)

/**
 * @param properties optional id -> display name, so a renamed listing wins. A schedule whose
 *   property has since been deleted still renders, using the name frozen on the schedule itself:
 *   losing the listing must not lose the customer's record of what they are paying for.
 */
fun buildMyPropertiesView(
    schedules: List<PaymentSchedule>,
    transactions: List<UserTransaction> = emptyList(),
    properties: Map<String, String> = emptyMap()
): MyPropertiesView {
    // One schedule per property; if two exist the most recent wins rather than double-counting.
    val byProperty = LinkedHashMap<String, PaymentSchedule>()
    for (s in schedules) {
        if (s.propertyId.isBlank()) continue
        val existing = byProperty[s.propertyId]
        if (existing == null || s.createdAtMillis > existing.createdAtMillis) {
            byProperty[s.propertyId] = s
        }
    }

    val txByProperty = LinkedHashMap<String, MutableList<UserTransaction>>()
    val unassigned = mutableListOf<UserTransaction>()
    for (t in transactions) {
        if (t.propertyId.isNotBlank() && byProperty.containsKey(t.propertyId)) {
            txByProperty.getOrPut(t.propertyId) { mutableListOf() }.add(t)
        } else {
            unassigned.add(t)
        }
    }

    val owned = byProperty.map { (propertyId, schedule) ->
        val payments = schedule.payments
        val paidPeriods = payments.count { isPaid(it.status) }
        val overduePeriods = payments.count { it.status.equals("overdue", ignoreCase = true) }

        val paidFromSchedule = payments
            .filter { isPaid(it.status) }
            .sumOf { it.paidAmount ?: it.totalPayment }
        val totalPaid = paidFromSchedule + schedule.downPayment

        // The down payment sits outside the amortised periods, so it has to be in the denominator
        // or a customer who has paid 20% up front reads as 0% paid on day one.
        val payableIncludingDown = schedule.totalAmountPayable + schedule.downPayment
        val remaining = max(payableIncludingDown - totalPaid, 0.0)
        val percent = if (payableIncludingDown > 0.0) {
            min(100.0, max(0.0, totalPaid / payableIncludingDown * 100.0))
        } else 0.0

        val upcoming = payments.filter { !isPaid(it.status) }.minByOrNull { it.dueDate }

        val status = when {
            payments.isNotEmpty() && paidPeriods == payments.size -> OwnedPropertyStatus.PAID
            overduePeriods > 0 -> OwnedPropertyStatus.OVERDUE
            else -> OwnedPropertyStatus.ON_TRACK
        }

        OwnedProperty(
            propertyId = propertyId,
            propertyName = properties[propertyId]
                ?: schedule.propertyName.ifBlank { "Property" },
            propertyType = schedule.propertyType,
            schedule = schedule,
            transactions = (txByProperty[propertyId] ?: emptyList()).sortedWith(TRANSACTIONS_NEWEST_FIRST),
            totalPrice = schedule.totalPrice,
            totalPaid = totalPaid,
            remainingBalance = remaining,
            percentPaid = percent,
            paidPeriods = paidPeriods,
            totalPeriods = payments.size,
            overduePeriods = overduePeriods,
            nextDueDate = upcoming?.dueDate,
            nextDueAmount = upcoming?.totalPayment,
            status = status
        )
    }
        // Overdue first -- the row the customer must act on -- then the newest schedule (Bench,
        // 2026-11-09: newest on top), so the order is stable rather than Firestore's document order.
        .sortedWith(
            compareBy<OwnedProperty> { if (it.status == OwnedPropertyStatus.OVERDUE) 0 else 1 }
                .thenByDescending { it.schedule.createdAtMillis }
        )

    return MyPropertiesView(
        owned = owned,
        unassignedTransactions = unassigned,
        portfolioTotalPrice = owned.sumOf { it.totalPrice },
        portfolioTotalPaid = owned.sumOf { it.totalPaid },
        portfolioRemaining = owned.sumOf { it.remainingBalance }
    )
}
