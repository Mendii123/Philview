package com.example.philview_mobile.util

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/** Mirrors web `notificationKind.test.ts`. */
class NotificationKindTest {
    @Test
    fun legendOrderMatchesWeb() {
        assertEquals(
            listOf(
                "appointment", "inquiry", "financial", "payment_reminder", "document_request",
                "interior_request", "account", "marketing_event", "system",
            ),
            NOTIFICATION_KINDS.map { it.type }
        )
    }

    @Test
    fun readsOlderSpellingsAndUnknownTypes() {
        assertEquals("interior_request", notificationKind("interior"))
        assertEquals("financial", notificationKind("payment"))
        assertEquals("system", notificationKind("general"))
        assertEquals("inquiry", notificationKind("Inquiry"))
    }

    @Test
    fun moneyNoticesAreTheFinancialOnes() {
        assertTrue(isMoneyNotification("financial"))
        assertTrue(isMoneyNotification("payment_reminder"))
        assertFalse(isMoneyNotification("appointment"))
    }

    @Test
    fun marksTheImportantOnes() {
        assertTrue(isImportantNotification("system", "Request Rejected"))
        assertTrue(isImportantNotification("financial", "Quotation Declined"))
        assertTrue(isImportantNotification("appointment", "Appointment Cancelled"))
        assertTrue(isImportantNotification("appointment", "Unconfirmed appointment in 24 hours"))
        assertTrue(isImportantNotification("payment_reminder", "Payment due tomorrow"))
        assertTrue(isImportantNotification("interior_request", "Interior Design Rejected"))
        assertFalse(isImportantNotification("appointment", "New Appointment Request"))
        assertFalse(isImportantNotification("financial", "Payment Recorded"))
        assertFalse(isImportantNotification("interior_request", "Interior Design Approved"))
        assertFalse(isImportantNotification("account", "New Customer"))
    }
}
