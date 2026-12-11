package com.example.philview_mobile.util

/**
 * What Philip's line says while a reply is on its way (Bench, 2026-10-31): the wording moves on with
 * the clock and the seconds count up, so the customer can see he is still working.
 *
 * Mirrors web's `src/lib/chatThinking.ts`: same steps, same times, pinned by a test on each side.
 */
val CHAT_THINKING_STEPS: List<Pair<Long, String>> = listOf(
    0L to "Philip is reading your message...",
    2_000L to "Checking our listings and your records...",
    6_000L to "Philip is working out your answer...",
    20_000L to "Still working on it. Thanks for waiting...",
    32_000L to "This one is taking longer than usual..."
)

/** The seconds are left out at first: an instant answer should not flash a counter. */
fun chatThinkingLabel(elapsedMs: Long): String {
    val label = CHAT_THINKING_STEPS.last { elapsedMs >= it.first || it.first == 0L }.second
    val seconds = elapsedMs / 1000
    return if (seconds >= 2) "$label ${seconds}s" else label
}
