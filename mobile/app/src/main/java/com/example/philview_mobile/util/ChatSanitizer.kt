package com.example.philview_mobile.util

private val THINK_BLOCK_REGEX = Regex("(?is)<think>.*?</think>")
private val THINK_TAG_REGEX = Regex("(?i)</?think>")
private val EXCESS_NEWLINES_REGEX = Regex("(\\r?\\n){3,}")

internal fun sanitizeChatReply(raw: String): String {
    if (raw.isBlank()) return raw
    var cleaned = raw
    cleaned = cleaned.replace(THINK_BLOCK_REGEX, "")
    // Some models emit an unterminated <think> block (often due to token limits).
    // Drop the tag and everything after it.
    val openIndex = cleaned.lowercase().indexOf("<think")
    if (openIndex >= 0) {
        cleaned = cleaned.substring(0, openIndex)
    }
    cleaned = cleaned.replace(THINK_TAG_REGEX, "")
    cleaned = cleaned.replace(EXCESS_NEWLINES_REGEX, "\n\n")
    return cleaned.trim()
}

