package com.example.philview_mobile.util

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/** Mirrors web's chatInputLimit.test.ts. */
class ChatInputLimitTest {
    @Test
    fun `says nothing for an ordinary message`() {
        assertEquals(ChatInputLimit(null, false), chatInputLimit("how much is Tierra Vista?"))
        assertEquals(ChatInputLimit(null, false), chatInputLimit("a".repeat(1799)))
    }

    @Test
    fun `shows the count near the limit and can still send at it`() {
        assertEquals(ChatInputLimit("1,800 / 2,000", false), chatInputLimit("a".repeat(1800)))
        assertEquals(ChatInputLimit("2,000 / 2,000", false), chatInputLimit("a".repeat(2000)))
    }

    @Test
    fun `refuses past the limit and says by how much`() {
        assertEquals(ChatInputLimit("Too long by 1 character. Shorten it to send.", true), chatInputLimit("a".repeat(2001)))
        assertEquals("Too long by 1,500 characters. Shorten it to send.", chatInputLimit("a".repeat(3500)).note)
    }

    @Test
    fun `counts as the server does`() {
        assertFalse(chatInputLimit("  " + "a".repeat(2000) + "  ").tooLong)
        assertTrue(chatInputLimit("a".repeat(2001)).tooLong)
    }
}
