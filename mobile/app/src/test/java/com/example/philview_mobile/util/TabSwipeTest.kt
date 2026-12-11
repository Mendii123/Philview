package com.example.philview_mobile.util

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class TabSwipeTest {

    private val tabs = listOf("dashboard", "properties", "appointments", "balance", "activity")

    private fun target(current: String, dragX: Float, velocityX: Float = 0f) =
        tabSwipeTarget(tabs, current, dragX, velocityX, distanceThresholdPx = 200f, velocityThresholdPx = 1000f)

    @Test
    fun `a swipe left goes to the next tab and a swipe right to the previous one`() {
        assertEquals("appointments", target("properties", dragX = -250f))
        assertEquals("dashboard", target("properties", dragX = 250f))
    }

    @Test
    fun `a short drag stays put`() {
        assertNull(target("properties", dragX = -120f))
    }

    @Test
    fun `a short quick flick counts`() {
        assertEquals("appointments", target("properties", dragX = -60f, velocityX = -1500f))
    }

    @Test
    fun `a flick against the drag does not count`() {
        assertNull(target("properties", dragX = -60f, velocityX = 1500f))
    }

    @Test
    fun `there is no wrap-around at either end`() {
        assertNull(target("dashboard", dragX = 400f))
        assertNull(target("activity", dragX = -400f))
    }

    @Test
    fun `a screen that is not a tab never swipes`() {
        assertNull(target("inquiries", dragX = -400f))
    }

    @Test
    fun `the slide follows the tabs' order`() {
        assertEquals(1, tabSlideDirection(tabs, "dashboard", "balance"))
        assertEquals(-1, tabSlideDirection(tabs, "activity", "properties"))
        assertNull(tabSlideDirection(tabs, "dashboard", "inquiries"))
        assertNull(tabSlideDirection(tabs, "balance", "balance"))
        assertNull(tabSlideDirection(tabs, null, "balance"))
    }
}
