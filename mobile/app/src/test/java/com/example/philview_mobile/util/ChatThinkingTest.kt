package com.example.philview_mobile.util

import org.junit.Assert.assertEquals
import org.junit.Test

/** The same literals as web's `src/__tests__/chatThinking.test.ts`: change both in one pass. */
class ChatThinkingTest {

    @Test
    fun `moves on with the clock and counts seconds from 2 s`() {
        assertEquals("Philip is reading your message...", chatThinkingLabel(0))
        assertEquals("Philip is reading your message...", chatThinkingLabel(1_999))
        assertEquals("Checking our listings and your records... 2s", chatThinkingLabel(2_000))
        assertEquals("Philip is working out your answer... 6s", chatThinkingLabel(6_500))
        assertEquals("Still working on it. Thanks for waiting... 21s", chatThinkingLabel(21_000))
        assertEquals("This one is taking longer than usual... 44s", chatThinkingLabel(44_000))
    }

    @Test
    fun `keeps the steps web mirrors`() {
        assertEquals(listOf(0L, 2_000L, 6_000L, 20_000L, 32_000L), CHAT_THINKING_STEPS.map { it.first })
    }
}
