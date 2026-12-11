package com.example.philview_mobile.util

import com.example.philview_mobile.model.PaymentSchedule
import com.example.philview_mobile.model.UserTransaction
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import java.time.Instant

/** Mirrors web `statementExport.test.ts`. */
class StatementTest {

    private val balance = StatementBalance(744_461.40, 0.0, 1_000.0, 0.0, 0.0, "")

    @Test
    fun `summary, completed rows oldest first, refunds negative, two decimals`() {
        val statement = buildStatement(
            customerName = "Demo Client",
            customerEmail = "demo@x",
            balance = balance,
            transactions = listOf(
                UserTransaction(label = "Refund", amount = 500.0, date = "2026-10-20", type = "refund", referenceNumber = "REF-2"),
                UserTransaction(label = "Pending", amount = 9.0, date = "2026-10-01", type = "payment", status = "pending"),
                UserTransaction(label = "Payment", amount = 1_000.0, date = "2026-10-10", type = "payment", referenceNumber = "REF-1")
            ),
            schedules = listOf(PaymentSchedule(propertyName = "Tierra Vista", monthlyAmortization = 189_014.28, termMonths = 60, totalAmountPayable = 11_340_856.54))
        )
        assertEquals("Available balance" to formatCurrency(744_461.40), statement.summary[0])
        assertEquals("—", statement.summary.first { it.first == "Next payment date" }.second)
        assertEquals(listOf(formatCurrency(1_000.0), formatCurrency(-500.0)), statement.transactions.map { it.amount })
        assertEquals("REF-1", statement.transactions[0].reference)
        assertEquals("Oct 10, 2026", statement.transactions[0].date)
        assertEquals(StatementSchedule("Tierra Vista", formatCurrency(189_014.28), "60 months", formatCurrency(11_340_856.54)), statement.schedules[0])
    }

    @Test
    fun `the watermark names the user and the Philippine time`() {
        val stamp = exportStamp("Demo Client", Instant.parse("2026-10-27T04:05:00Z"))
        assertEquals("Exported by Demo Client on Oct 27, 2026, 12:05 PM (PHT)", stamp)
        assertTrue(exportStamp("  ", Instant.EPOCH).startsWith("Exported by a PHILVIEW user on "))
    }

    @Test
    fun `the page escapes record text and carries the stamp twice`() {
        val statement = buildStatement("<b>x</b>", "", balance, emptyList(), emptyList())
        val html = statementHtml(statement, "STAMP", "Co", listOf("Line"))
        assertFalse(html.contains("<b>x</b>"))
        assertTrue(html.contains("&lt;b&gt;x&lt;/b&gt;"))
        assertEquals(2, Regex("STAMP").findAll(html).count())
        assertTrue(html.contains("No transactions recorded."))
    }
}
