package com.example.philview_mobile.util

import kotlin.math.pow
import kotlin.math.roundToLong

/**
 * The loan calculator's arithmetic (web `src/lib/paymentPlanPreview.ts` + `financial.ts`
 * `calculateAmortizationTotals`): the payment schedules' own amortization, so an estimate equals
 * what a schedule on the same terms would show. Period interest is rounded per month and the last
 * period takes the remaining balance, exactly like web's `generateSchedulePayments`.
 */
data class PaymentPlanPreview(
    val downPayment: Double,
    val financed: Double,
    val monthly: Double,
    val termMonths: Int,
    val totalInterest: Double,
    /** The monthly payments added up: financed + interest. */
    val totalOfPayments: Double,
    /** Down payment + every monthly payment. */
    val totalCost: Double
)

private fun roundCurrency(value: Double): Double = (value * 100).roundToLong() / 100.0

private fun monthlyAmortization(principal: Double, annualRate: Double, termMonths: Int): Double {
    if (principal <= 0) return 0.0
    if (annualRate == 0.0) return principal / termMonths
    val r = annualRate / 12 / 100
    val growth = (1 + r).pow(termMonths)
    return principal * (r * growth / (growth - 1))
}

/** Null when the inputs cannot make a plan (web returns null for the same cases). */
fun paymentPlanPreview(base: Double, downPayment: Double, interestRate: Double, termMonths: Int?): PaymentPlanPreview? {
    if (!(base > 0) || !downPayment.isFinite() || downPayment < 0 || downPayment > base) return null
    if (!interestRate.isFinite() || interestRate < 0) return null
    if (termMonths == null || termMonths <= 0) return null
    val financed = roundCurrency(base - downPayment)
    val monthly = roundCurrency(monthlyAmortization(financed, interestRate, termMonths))
    val rate = interestRate / 12 / 100
    var remaining = financed
    var totalInterest = 0.0
    for (period in 1..termMonths) {
        val interest = roundCurrency(remaining * rate)
        val principal = if (period == termMonths) roundCurrency(remaining) else roundCurrency(monthly - interest)
        remaining = roundCurrency(maxOf(0.0, remaining - principal))
        totalInterest += interest
    }
    totalInterest = roundCurrency(totalInterest)
    val totalOfPayments = roundCurrency(financed + totalInterest)
    return PaymentPlanPreview(
        downPayment = roundCurrency(downPayment),
        financed = financed,
        monthly = monthly,
        termMonths = termMonths,
        totalInterest = totalInterest,
        totalOfPayments = totalOfPayments,
        totalCost = roundCurrency(downPayment + totalOfPayments)
    )
}
