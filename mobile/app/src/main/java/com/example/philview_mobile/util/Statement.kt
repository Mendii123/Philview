package com.example.philview_mobile.util

import com.example.philview_mobile.model.PaymentSchedule
import com.example.philview_mobile.model.UserTransaction
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.util.Locale

/**
 * A customer's account statement for "Export PDF" (web `src/lib/statement.ts`, respondent feedback
 * 2026-10-27 item 19): what the Balance screen shows, as rows the print page lays out. Amounts are
 * always written out: a printed statement is a document, so the hide-amounts switch does not apply.
 */
data class Statement(
    val customerName: String,
    val customerEmail: String,
    val summary: List<Pair<String, String>>,
    val schedules: List<StatementSchedule>,
    val transactions: List<StatementTransaction>
)

data class StatementSchedule(val property: String, val monthly: String, val term: String, val totalPayable: String)

data class StatementTransaction(
    val date: String,
    val description: String,
    val property: String,
    val type: String,
    val amount: String,
    val reference: String
)

/** The balance figures the statement summarises (the Balance screen's own values). */
data class StatementBalance(
    val availableBalance: Double,
    val reservedAmount: Double,
    val totalPaid: Double,
    val totalDue: Double,
    val monthlyDue: Double,
    val nextPaymentDate: String
)

private const val DASH = "—"
private val MANILA: ZoneId = ZoneId.of("Asia/Manila")
private val DAY = DateTimeFormatter.ofPattern("MMM dd, yyyy", Locale.ENGLISH)
private val TYPE_LABEL = mapOf("payment" to "Payment", "reservation" to "Reservation", "refund" to "Refund", "adjustment" to "Adjustment")

/** "2026-10-27" (or an ISO instant) as "Oct 27, 2026"; anything unreadable is shown as given. */
private fun day(value: String): String {
    if (value.isBlank()) return DASH
    return runCatching { LocalDate.parse(value.take(10)).format(DAY) }.getOrElse { value }
}

fun buildStatement(
    customerName: String,
    customerEmail: String,
    balance: StatementBalance,
    transactions: List<UserTransaction>,
    schedules: List<PaymentSchedule>
): Statement = Statement(
    customerName = customerName,
    customerEmail = customerEmail,
    summary = listOf(
        "Available balance" to formatCurrency(balance.availableBalance),
        "Reserved amount" to formatCurrency(balance.reservedAmount),
        "Total paid" to formatCurrency(balance.totalPaid),
        "Total due" to formatCurrency(balance.totalDue),
        "Monthly due" to formatCurrency(balance.monthlyDue),
        "Next payment date" to day(balance.nextPaymentDate)
    ),
    schedules = schedules.map {
        StatementSchedule(
            property = it.propertyName.ifBlank { "Property" },
            monthly = formatCurrency(it.monthlyAmortization),
            term = "${it.termMonths} months",
            totalPayable = formatCurrency(it.totalAmountPayable)
        )
    },
    // Oldest first, the order a statement is read in; completed rows only (web's filter).
    transactions = transactions
        .filter { it.status == "completed" }
        .sortedBy { it.date }
        .map {
            StatementTransaction(
                date = day(it.date),
                description = it.description.ifBlank { it.label.ifBlank { DASH } },
                property = it.propertyName.ifBlank { DASH },
                type = TYPE_LABEL[it.type] ?: it.type,
                amount = formatCurrency(if (it.type == "refund") -kotlin.math.abs(it.amount) else it.amount),
                reference = it.referenceNumber.ifBlank { DASH }
            )
        }
)

/** The watermark line: who exported it and when, in Philippine time (web `exportStamp`). */
fun exportStamp(exportedBy: String, at: Instant): String {
    val whenText = DateTimeFormatter.ofPattern("MMM d, yyyy, h:mm a", Locale.ENGLISH).withZone(MANILA).format(at)
    return "Exported by ${exportedBy.trim().ifBlank { "a PHILVIEW user" }} on $whenText (PHT)"
}

private fun esc(text: String): String =
    text.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;").replace("\"", "&quot;")

/**
 * The printable page (web `StatementPrintView.tsx`): company header, summary, schedules,
 * transactions, and the watermark both behind every page and in the footer.
 */
fun statementHtml(statement: Statement, stamp: String, companyName: String, companyLines: List<String>): String = buildString {
    append("<!doctype html><html><head><meta charset=\"utf-8\"><style>")
    append("body{font-family:sans-serif;color:#000;margin:32px;font-size:12px}")
    append("table{width:100%;border-collapse:collapse;margin-top:8px}td,th{padding:5px 6px;border-bottom:1px solid #999;text-align:left}")
    append(".n{text-align:right;font-family:monospace}.wm{position:fixed;top:45%;left:0;right:0;text-align:center;font-size:22px;opacity:.12;transform:rotate(-30deg)}")
    append("header{border-bottom:2px solid #000;padding-bottom:8px}footer{margin-top:24px;border-top:1px solid #666;padding-top:8px;font-size:10px}")
    append("</style></head><body>")
    append("<div class=\"wm\">").append(esc(stamp)).append("</div>")
    append("<header><h1 style=\"font-size:18px;margin:0\">").append(esc(companyName)).append("</h1>")
    companyLines.forEach { append("<div>").append(esc(it)).append("</div>") }
    append("</header><h2 style=\"font-size:15px;text-transform:uppercase\">Account Statement</h2>")
    append("<p><b>Customer:</b> ").append(esc(statement.customerName))
    if (statement.customerEmail.isNotBlank()) append(" (").append(esc(statement.customerEmail)).append(")")
    append("</p><table>")
    statement.summary.forEach { (label, value) -> append("<tr><td>").append(esc(label)).append("</td><td class=\"n\"><b>").append(esc(value)).append("</b></td></tr>") }
    append("</table>")
    if (statement.schedules.isNotEmpty()) {
        append("<h3>Payment schedules</h3><table><tr><th>Property</th><th class=\"n\">Monthly</th><th class=\"n\">Term</th><th class=\"n\">Total payable</th></tr>")
        statement.schedules.forEach {
            append("<tr><td>").append(esc(it.property)).append("</td><td class=\"n\">").append(esc(it.monthly))
                .append("</td><td class=\"n\">").append(esc(it.term)).append("</td><td class=\"n\">").append(esc(it.totalPayable)).append("</td></tr>")
        }
        append("</table>")
    }
    append("<h3>Transactions</h3>")
    if (statement.transactions.isEmpty()) {
        append("<p>No transactions recorded.</p>")
    } else {
        append("<table><tr><th>Date</th><th>Description</th><th>Property</th><th>Type</th><th class=\"n\">Amount</th><th>Reference</th></tr>")
        statement.transactions.forEach {
            append("<tr><td>").append(esc(it.date)).append("</td><td>").append(esc(it.description)).append("</td><td>").append(esc(it.property))
                .append("</td><td>").append(esc(it.type)).append("</td><td class=\"n\">").append(esc(it.amount)).append("</td><td>").append(esc(it.reference)).append("</td></tr>")
        }
        append("</table>")
    }
    append("<footer><p>").append(esc(stamp)).append("</p><p>This statement is a copy of the records in PHILVIEW for the customer named above. It is not a receipt.</p></footer>")
    append("</body></html>")
}
