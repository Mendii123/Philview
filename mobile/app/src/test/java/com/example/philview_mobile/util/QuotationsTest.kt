package com.example.philview_mobile.util

import com.example.philview_mobile.model.Quotation
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class QuotationsTest {
    private val now = 1_000_000L

    private fun quotation(status: String = "sent", validUntil: Long = now + 1) =
        Quotation(status = status, validUntil = validUntil)

    @Test
    fun `sent quotation past validUntil is expired`() {
        assertTrue(isQuotationExpired(quotation(status = "sent", validUntil = now - 1), now))
    }

    @Test
    fun `sent quotation before validUntil is not expired`() {
        assertFalse(isQuotationExpired(quotation(status = "sent", validUntil = now + 1), now))
    }

    @Test
    fun `sent quotation exactly at validUntil is not expired`() {
        assertFalse(isQuotationExpired(quotation(status = "sent", validUntil = now), now))
    }

    @Test
    fun `accepted quotation past validUntil is not expired`() {
        assertFalse(isQuotationExpired(quotation(status = "accepted", validUntil = now - 1), now))
    }

    @Test
    fun `declined quotation past validUntil is not expired`() {
        assertFalse(isQuotationExpired(quotation(status = "declined", validUntil = now - 1), now))
    }

    @Test
    fun `cannot respond to an already accepted quotation`() {
        val reason = canRespondToQuotation(quotation(status = "accepted"), now)
        assertEquals("This quotation has already been responded to.", reason)
    }

    @Test
    fun `cannot respond to an already declined quotation`() {
        val reason = canRespondToQuotation(quotation(status = "declined"), now)
        assertEquals("This quotation has already been responded to.", reason)
    }

    @Test
    fun `cannot respond to an expired quotation`() {
        val reason = canRespondToQuotation(quotation(status = "sent", validUntil = now - 1), now)
        assertEquals("This quotation has expired.", reason)
    }

    @Test
    fun `can respond to a sent quotation before validUntil`() {
        assertNull(canRespondToQuotation(quotation(status = "sent", validUntil = now + 1), now))
    }

    @Test
    fun `can respond to a sent quotation exactly at validUntil`() {
        assertNull(canRespondToQuotation(quotation(status = "sent", validUntil = now), now))
    }
}
