package com.example.philview_mobile.util

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** Mirrors web `phoneNumber.test.ts` (team QA 2026-10-25). */
class PhoneNumberTest {
    @Test
    fun `keeps digits only and stops at 11`() {
        assertEquals("09171234567", typePhoneNumber("0917 123 4567"))
        assertEquals("09999999999", typePhoneNumber("0999999999999999999"))
        assertEquals("63917", typePhoneNumber("+63 917-abc"))
    }

    @Test
    fun `allows empty and exactly 11 digits, refuses anything else`() {
        assertNull(phoneNumberProblem(""))
        assertNull(phoneNumberProblem("09171234567"))
        assertTrue(phoneNumberProblem("0917123456")!!.contains("11-digit"))
        assertTrue(phoneNumberProblem("0917 123 4567")!!.contains("11-digit"))
    }
}
