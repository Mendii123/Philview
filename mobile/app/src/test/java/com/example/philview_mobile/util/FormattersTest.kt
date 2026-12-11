package com.example.philview_mobile.util

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class FormattersTest {

    @Test
    fun `maps each normalised department to its own team label`() {
        assertEquals("Routed to our brokerage team", formatInquiryDepartment("broker"))
        assertEquals("Routed to our accounting team", formatInquiryDepartment("accountant"))
        assertEquals("Routed to our marketing team", formatInquiryDepartment("marketing"))
    }

    @Test
    fun `is case and whitespace insensitive, since the value is stored not enumerated`() {
        assertEquals("Routed to our brokerage team", formatInquiryDepartment("  Broker "))
        assertEquals("Routed to our marketing team", formatInquiryDepartment("MARKETING"))
    }

    @Test
    fun `returns null when there is no department, so the caller omits the row`() {
        assertNull(formatInquiryDepartment(null))
        assertNull(formatInquiryDepartment(""))
        assertNull(formatInquiryDepartment("   "))
    }

    @Test
    fun `never renders an unrecognised stored value back to the customer`() {
        // Inquiries created by the web app may carry a department this client does not know.
        // Showing a generic line is correct; leaking the raw field is not.
        assertEquals("Routed to our team", formatInquiryDepartment("director"))
        assertEquals("Routed to our team", formatInquiryDepartment("<script>"))
    }

    // Reader-facing dates match web's src/lib/dateFormat.ts value for value (plan 2026-09-27, M2):
    // day-first, English month, Manila time -- the same record read on either platform.
    private fun millis(iso: String) = java.time.Instant.parse(iso).toEpochMilli()

    @Test
    fun `a bare calendar date reads day-first like web, never shifted`() {
        assertEquals("4 Sep 2026", formatDisplayDate("2026-09-04"))
        assertEquals("31 Dec 2026", formatDisplayDate("2026-12-31"))
    }

    @Test
    fun `an instant is shown on its Manila calendar day`() {
        // 20:00 UTC on the 25th is 04:00 on the 26th in Manila.
        assertEquals("26 Sep 2026", formatDisplayDateMillis(millis("2026-09-25T20:00:00Z")))
    }

    @Test
    fun `date and time read like web's formatDateTime`() {
        assertEquals("26 Sep 2026, 10:00 AM", formatDisplayDateTime(millis("2026-09-26T02:00:00Z")))
        assertEquals("26 Sep 2026, 9:05 PM", formatDisplayDateTime(millis("2026-09-26T13:05:00Z")))
    }

    @Test
    fun `a peso amount reads with the peso sign whatever the phone's locale`() {
        // Balance and My Properties passed the phone's own locale, so a phone set to US English
        // printed "PHP0.00" while the rest of the app printed "₱0" (emulator UI audit, M3).
        val saved = java.util.Locale.getDefault()
        try {
            java.util.Locale.setDefault(java.util.Locale.US)
            assertEquals("₱0.00", formatCurrency(0, "PHP"))
            assertEquals("₱135,872.88", formatCurrency(135872.88, "PHP"))
        } finally {
            java.util.Locale.setDefault(saved)
        }
    }

    @Test
    fun `month names do not follow the phone's language`() {
        val saved = java.util.Locale.getDefault()
        try {
            java.util.Locale.setDefault(java.util.Locale.forLanguageTag("fil-PH"))
            assertEquals("4 Sep 2026", formatDisplayDate("2026-09-04"))
            assertEquals("26 Sep 2026, 10:00 AM", formatDisplayDateTime(millis("2026-09-26T02:00:00Z")))
        } finally {
            java.util.Locale.setDefault(saved)
        }
    }

    @Test
    fun `every amount has two decimals, like web`() {
        assertEquals("₱70.70", formatCurrency(70.7))
        assertEquals("₱0.00", formatCurrency(0))
        assertEquals("₱4,500,000.00", formatCurrency(4_500_000))
    }

    @Test
    fun `a listing with no price says so, in web's words`() {
        assertEquals("Price not published", formatListingPrice(0))
        assertEquals(formatCurrency(12_520_000), formatListingPrice(12_520_000))
    }
}
