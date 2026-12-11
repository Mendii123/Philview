package com.example.philview_mobile.util

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class MoneyVisibilityTest {

    @Test
    fun `hidden amounts read as the mask, shown ones with two decimals`() {
        assertEquals(MASKED_AMOUNT, formatMoney(744461.4, shown = false))
        assertEquals("₱744,461.40", formatMoney(744461.4, shown = true))
        assertEquals("₱0.00", formatMoney(0, shown = true))
    }

    @Test
    fun `starts hidden, toggles, and sign-out hides again`() {
        MoneyVisibility.hide()
        assertFalse(MoneyVisibility.shown)
        MoneyVisibility.toggle()
        assertTrue(MoneyVisibility.shown)
        MoneyVisibility.hide()
        assertFalse(MoneyVisibility.shown)
    }
}
