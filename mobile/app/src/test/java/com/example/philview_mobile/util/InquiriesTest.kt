package com.example.philview_mobile.util

import com.example.philview_mobile.model.UserProfile
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test
import java.time.LocalDate

class InquiriesTest {

    private val user = UserProfile(
        id = "uid-1",
        firstName = "Maria",
        lastName = "Santos",
        email = "demo+client@philview.local"
    )
    private val today = LocalDate.of(2026, 10, 19)

    @Test
    fun `the inquiry is owned by the signed-in uid and routed explicitly`() {
        val inquiry = newCustomerInquiry(user, "  When can I visit?  ", "accountant", today = today)
        assertEquals("uid-1", inquiry.userId)
        assertEquals("accountant", inquiry.department)
        assertEquals("When can I visit?", inquiry.message)
        assertEquals("Maria Santos", inquiry.clientName)
        assertEquals("New", inquiry.status)
        assertEquals("2026-10-19", inquiry.date)
        assertNull(inquiry.response)
    }

    @Test
    fun `no property means a general inquiry, as Philip's escalation writes it`() {
        val inquiry = newCustomerInquiry(user, "Hi", "broker", propertyId = "", propertyName = null, today = today)
        assertEquals("n/a", inquiry.propertyId)
        assertEquals("General Inquiry", inquiry.propertyName)
    }

    @Test
    fun `a chosen property is carried through`() {
        val inquiry = newCustomerInquiry(user, "Hi", "broker", "p1", "Aster Model", today)
        assertEquals("p1", inquiry.propertyId)
        assertEquals("Aster Model", inquiry.propertyName)
    }

    @Test
    fun `an unknown or missing department falls back to broker`() {
        assertEquals("broker", normalizeInquiryDepartment(null))
        assertEquals("broker", normalizeInquiryDepartment("owner"))
        assertEquals("marketing", normalizeInquiryDepartment(" Marketing "))
    }
}
