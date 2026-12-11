package com.example.philview_mobile.util

import kotlin.math.abs
import kotlin.math.sign

/*
 * Swiping left or right on a bottom-nav tab switches to the neighbouring tab (Bench, 2026-10-24),
 * with the tabs sliding in the direction of travel. Kept as pure functions so the decision is tested
 * without a device; `PhilviewApp` feeds them the drag and the NavHost transition states.
 */

/**
 * The tab a finished horizontal drag lands on, or null to stay. A swipe LEFT (negative [dragX])
 * goes to the next tab, as content follows the finger. It counts when the drag travelled
 * [distanceThresholdPx], or when it was flung at [velocityThresholdPx] in the SAME direction, so a
 * short quick flick works but a drag that reverses at the end does not. No wrap-around at the ends.
 */
fun tabSwipeTarget(
    tabs: List<String>,
    current: String,
    dragX: Float,
    velocityX: Float,
    distanceThresholdPx: Float,
    velocityThresholdPx: Float
): String? {
    val index = tabs.indexOf(current)
    if (index < 0 || dragX == 0f) return null
    val farEnough = abs(dragX) >= distanceThresholdPx
    val flung = abs(velocityX) >= velocityThresholdPx && sign(velocityX) == sign(dragX)
    if (!farEnough && !flung) return null
    return tabs.getOrNull(if (dragX < 0f) index + 1 else index - 1)
}

/** +1 when moving to a tab further right, -1 further left, null when either route is not a tab. */
fun tabSlideDirection(tabs: List<String>, from: String?, to: String?): Int? {
    val fromIndex = tabs.indexOf(from)
    val toIndex = tabs.indexOf(to)
    if (fromIndex < 0 || toIndex < 0 || fromIndex == toIndex) return null
    return if (toIndex > fromIndex) 1 else -1
}
