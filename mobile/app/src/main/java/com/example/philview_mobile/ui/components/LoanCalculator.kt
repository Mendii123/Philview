package com.example.philview_mobile.ui.components

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import com.example.philview_mobile.ui.theme.PhilviewSpacing
import com.example.philview_mobile.ui.theme.figure
import com.example.philview_mobile.util.decimalInput
import com.example.philview_mobile.util.formatCurrency
import com.example.philview_mobile.util.paymentPlanPreview
import kotlin.math.roundToInt

/**
 * A housing-loan calculator on a listing (web `LoanCalculator.tsx`, respondent feedback 2026-10-27
 * item 15). The listing's price is fixed; the down payment, rate and term are the buyer's to type,
 * numbers only (`decimalInput`). It quotes no rate of its own: real terms come from Philstar's
 * accountant in a quotation, and the note under it says so.
 */
@Composable
fun LoanCalculator(price: Double, modifier: Modifier = Modifier) {
    var downInput by rememberSaveable { mutableStateOf("") }
    var rateInput by rememberSaveable { mutableStateOf("") }
    var yearsInput by rememberSaveable { mutableStateOf("") }

    val down = downInput.toDoubleOrNull() ?: Double.NaN
    val rate = rateInput.toDoubleOrNull() ?: Double.NaN
    val years = yearsInput.toDoubleOrNull() ?: Double.NaN
    val downProblem = if (down.isFinite() && down > price) "The down payment cannot be more than the price." else null
    val rateProblem = if (rate.isFinite() && rate > 100) "Enter a yearly rate from 0 to 100%." else null
    val yearsProblem = if (years.isFinite() && years < 1) "Enter a term of at least 1 year." else null
    val plan = if (rateProblem != null || yearsProblem != null) null else paymentPlanPreview(
        base = price,
        downPayment = down,
        interestRate = rate,
        termMonths = if (years.isFinite()) (years * 12).roundToInt() else null
    )

    Column(modifier = modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(PhilviewSpacing.sm)) {
        Text(
            text = "Estimate a monthly amortization from this listing's price, a down payment, a yearly interest rate and a term.",
            style = MaterialTheme.typography.bodySmall,
            color = MaterialTheme.colorScheme.onSurfaceVariant
        )
        Text(
            text = "Property price: ${formatCurrency(price)}",
            style = MaterialTheme.typography.bodyMedium.figure(),
            color = MaterialTheme.colorScheme.onSurface
        )
        NumberField(
            label = "Down payment (PHP)",
            value = downInput,
            onValueChange = { downInput = decimalInput(it, maxIntegerDigits = 12, maxDecimals = 2) },
            decimal = true,
            supporting = downProblem ?: if (down.isFinite() && price > 0) "${(down / price * 10000).roundToInt() / 100.0}% of the price" else null,
            isError = downProblem != null
        )
        NumberField(
            label = "Interest rate (% per year)",
            value = rateInput,
            onValueChange = { rateInput = decimalInput(it, maxIntegerDigits = 3, maxDecimals = 2) },
            decimal = true,
            supporting = rateProblem ?: "Ask your bank or Philstar for the rate you qualify for.",
            isError = rateProblem != null
        )
        NumberField(
            label = "Term (years)",
            value = yearsInput,
            onValueChange = { yearsInput = decimalInput(it, maxIntegerDigits = 2, maxDecimals = 0) },
            decimal = false,
            supporting = yearsProblem,
            isError = yearsProblem != null
        )
        if (plan != null) {
            HorizontalDivider()
            PlanRow("Monthly amortization (${plan.termMonths} months)", plan.monthly, bold = true)
            HorizontalDivider()
            PlanRow("Amount financed", plan.financed)
            PlanRow("Total interest", plan.totalInterest)
            PlanRow("Total of monthly payments", plan.totalOfPayments)
            PlanRow("Total with down payment", plan.totalCost)
        } else {
            Text(
                text = "Fill in all three fields to see the monthly amortization.",
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant
            )
        }
        Text(
            text = "An estimate only, not an offer or a loan approval. Your actual terms come from Philstar's accountant in a price quotation.",
            style = MaterialTheme.typography.labelSmall,
            color = MaterialTheme.colorScheme.onSurfaceVariant
        )
    }
}

@Composable
private fun NumberField(
    label: String,
    value: String,
    onValueChange: (String) -> Unit,
    decimal: Boolean,
    supporting: String?,
    isError: Boolean
) {
    OutlinedTextField(
        value = value,
        onValueChange = onValueChange,
        label = { Text(label) },
        singleLine = true,
        isError = isError,
        keyboardOptions = KeyboardOptions(keyboardType = if (decimal) KeyboardType.Decimal else KeyboardType.Number),
        supportingText = supporting?.let { { Text(it) } },
        modifier = Modifier.fillMaxWidth()
    )
}

@Composable
private fun PlanRow(label: String, amount: Double, bold: Boolean = false) {
    Row(modifier = Modifier.fillMaxWidth().padding(vertical = PhilviewSpacing.xs), horizontalArrangement = Arrangement.SpaceBetween) {
        Text(
            text = label,
            style = MaterialTheme.typography.bodyMedium,
            fontWeight = if (bold) FontWeight.SemiBold else null,
            color = if (bold) MaterialTheme.colorScheme.onSurface else MaterialTheme.colorScheme.onSurfaceVariant,
            modifier = Modifier.weight(1f).padding(end = PhilviewSpacing.sm)
        )
        Text(
            text = formatCurrency(amount),
            style = MaterialTheme.typography.bodyMedium.figure(),
            fontWeight = if (bold) FontWeight.SemiBold else null,
            color = MaterialTheme.colorScheme.onSurface
        )
    }
}
