package com.example.philview_mobile.util

import org.junit.Assert.assertEquals
import org.junit.Test

class ChatSanitizerTest {
    @Test
    fun `strips a single think block`() {
        val input = "<think>secret</think>\nHello"
        assertEquals("Hello", sanitizeChatReply(input))
    }

    @Test
    fun `strips think blocks case-insensitively`() {
        val input = "<THINK>\nsecret\n</THINK>\nHi"
        assertEquals("Hi", sanitizeChatReply(input))
    }

    @Test
    fun `strips multiple think blocks`() {
        val input = "<think>a</think>Hi<think>b</think>"
        assertEquals("Hi", sanitizeChatReply(input))
    }

    @Test
    fun `removes stray think tags`() {
        val input = "Hello </think>"
        assertEquals("Hello", sanitizeChatReply(input))
    }

    @Test
    fun `sanitizing only think content yields blank`() {
        val input = "<think>only</think>"
        assertEquals("", sanitizeChatReply(input))
    }
}

