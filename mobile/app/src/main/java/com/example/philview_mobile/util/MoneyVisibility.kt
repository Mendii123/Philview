package com.example.philview_mobile.util

import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue

/**
 * Amounts hidden by default -- mirror of web's `src/lib/moneyVisibility.ts` (respondent feedback
 * 2026-10-27, item 10): the customer's own money (Balance, Dashboard cards, My Properties) reads
 * "₱ ******" until the eye button reveals it, so a balance is not read over someone's shoulder.
 * One switch for the whole app, kept for this app process only and hidden again at sign-out.
 *
 * Not covered, as on web: public listing prices and lot rates (marketing information), and the
 * accept-quotation confirmation, which must show the price being accepted.
 */
const val MASKED_AMOUNT = "₱ ******"

object MoneyVisibility {
    var shown by mutableStateOf(false)
        private set

    fun toggle() {
        shown = !shown
    }

    /** Sign-out: the next person on this phone starts with amounts hidden. */
    fun hide() {
        shown = false
    }
}

/** The amount, or the mask while amounts are hidden. Pure, so the JVM suite pins it. */
fun formatMoney(amount: Number, shown: Boolean, currencyCode: String = "PHP"): String =
    if (shown) formatCurrency(amount, currencyCode) else MASKED_AMOUNT
