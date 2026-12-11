package com.example.philview_mobile.util

fun wordEnds(text: String): List<Int> = Regex("\\S+\\s*").findAll(text).map { it.range.last + 1 }.toList()

fun revealedText(text: String, ends: List<Int>, elapsedMs: Long): String {
    if (ends.isEmpty()) return text
    val step = minOf(36.0, 6000.0 / ends.size)
    val count = minOf(ends.size, 1 + (maxOf(0L, elapsedMs) / step).toInt())
    return text.substring(0, ends[count - 1])
}
