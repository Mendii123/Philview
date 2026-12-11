package com.example.philview_mobile.util

import java.util.Locale

const val CHAT_INPUT_MAX = 2000
private const val SHOW_COUNT_FROM = 1800

data class ChatInputLimit(val note: String?, val tooLong: Boolean)

/**
 * Philip's message box (QA 2026-11-01). Mirrors web's `src/lib/chatInputLimit.ts`: the box takes
 * everything, says how long the message is near the limit, and refuses to send past it, so nothing
 * is ever cut. Trimmed, as the server counts it.
 */
fun chatInputLimit(text: String): ChatInputLimit {
    val length = text.trim().length
    val count = { n: Int -> String.format(Locale.US, "%,d", n) }
    if (length > CHAT_INPUT_MAX) {
        val over = length - CHAT_INPUT_MAX
        return ChatInputLimit("Too long by ${count(over)} character${if (over == 1) "" else "s"}. Shorten it to send.", true)
    }
    if (length >= SHOW_COUNT_FROM) return ChatInputLimit("${count(length)} / ${count(CHAT_INPUT_MAX)}", false)
    return ChatInputLimit(null, false)
}
