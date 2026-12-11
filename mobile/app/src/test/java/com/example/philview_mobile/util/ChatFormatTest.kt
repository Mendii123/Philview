package com.example.philview_mobile.util

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

/** The same cases as web's src/__tests__/chatFormat.test.ts. */
class ChatFormatTest {
    private fun plain(text: String) = listOf(ChatSpan(text, false))

    @Test
    fun `one line is one paragraph`() {
        assertEquals(
            listOf(ChatBlock.Paragraph(listOf(plain("Tierra Vista is listed at PHP 8,500,000.")))),
            parseChatText("Tierra Vista is listed at PHP 8,500,000.")
        )
    }

    @Test
    fun `blank line splits paragraphs and single breaks are kept`() {
        assertEquals(
            listOf(
                ChatBlock.Paragraph(listOf(plain("First line"), plain("second line"))),
                ChatBlock.Paragraph(listOf(plain("Next paragraph")))
            ),
            parseChatText("First line\nsecond line\n\nNext paragraph")
        )
    }

    @Test
    fun `bullet lists in all three styles`() {
        assertEquals(
            listOf(
                ChatBlock.Paragraph(listOf(plain("We have:"))),
                ChatBlock.Bullets(listOf(plain("Villa Hasen"), plain("Tierra Vista"), plain("Zulueta House")))
            ),
            parseChatText("We have:\n- Villa Hasen\n* Tierra Vista\n• Zulueta House")
        )
    }

    @Test
    fun `numbered lists keep the first number`() {
        assertEquals(
            listOf(ChatBlock.Numbered(listOf(plain("Reserve"), plain("Sign"), plain("Move in")), 1)),
            parseChatText("1. Reserve\n2) Sign\n3. Move in")
        )
    }

    @Test
    fun `a peso amount or negative figure is not a list`() {
        assertTrue(parseChatText("PHP 1,234 is the fee.").first() is ChatBlock.Paragraph)
        assertTrue(parseChatText("-5% discount").first() is ChatBlock.Paragraph)
    }

    @Test
    fun `windows line endings and empty text`() {
        assertEquals(2, parseChatText("a\r\n\r\nb").size)
        assertEquals(emptyList<ChatBlock>(), parseChatText(""))
        assertEquals(emptyList<ChatBlock>(), parseChatText("\n\n"))
    }

    @Test
    fun `bold spans and literal markers`() {
        assertEquals(
            listOf(ChatSpan("Price: ", false), ChatSpan("PHP 8,500,000", true), ChatSpan(" today", false)),
            parseChatSpans("Price: **PHP 8,500,000** today")
        )
        assertEquals(plain("2 ** 3"), parseChatSpans("2 ** 3"))
        assertEquals(plain("a **** b"), parseChatSpans("a **** b"))
    }
}
