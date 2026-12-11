package com.example.philview_mobile.util

import org.junit.Assert.assertEquals
import org.junit.Test

/**
 * Pins [exifUpright] against the EXIF spec's own definition of each Orientation value ("the 0th row
 * represents the visual ..., the 0th column represents the visual ..."). Each case writes out how a
 * camera STORES the upright picture below, then checks that rotate-clockwise-then-mirror (exactly what
 * `uprightBitmap` asks `Matrix` for) gives the upright picture back.
 */
class ImageOrientationTest {
    private val upright = listOf(listOf("a", "b", "c"), listOf("d", "e", "f"))

    /** Rotate a grid clockwise by 90 degrees. */
    private fun cw(grid: List<List<String>>): List<List<String>> =
        grid[0].indices.map { c -> grid.indices.reversed().map { r -> grid[r][c] } }

    private fun apply(stored: List<List<String>>, t: ExifUpright): List<List<String>> {
        var g = stored
        repeat(t.rotateDegrees / 90) { g = cw(g) }
        return if (t.mirror) g.map { it.reversed() } else g
    }

    private val stored = mapOf(
        1 to upright,
        2 to listOf(listOf("c", "b", "a"), listOf("f", "e", "d")), // row0 top, col0 right
        3 to listOf(listOf("f", "e", "d"), listOf("c", "b", "a")), // row0 bottom, col0 right
        4 to listOf(listOf("d", "e", "f"), listOf("a", "b", "c")), // row0 bottom, col0 left
        5 to listOf(listOf("a", "d"), listOf("b", "e"), listOf("c", "f")), // row0 left, col0 top
        6 to listOf(listOf("c", "f"), listOf("b", "e"), listOf("a", "d")), // row0 right, col0 top
        7 to listOf(listOf("f", "c"), listOf("e", "b"), listOf("d", "a")), // row0 right, col0 bottom
        8 to listOf(listOf("d", "a"), listOf("e", "b"), listOf("f", "c")), // row0 left, col0 bottom
    )

    @Test
    fun everyOrientationComesOutUpright() {
        for ((orientation, pixels) in stored) {
            assertEquals("orientation $orientation", upright, apply(pixels, exifUpright(orientation)))
        }
    }

    @Test
    fun thePortraitPhoneShotIsAQuarterTurnClockwise() {
        assertEquals(ExifUpright(90, false), exifUpright(6))
    }

    @Test
    fun missingOrUnknownOrientationLeavesThePixelsAlone() {
        for (value in listOf(0, 1, 9, -1)) assertEquals(ExifUpright(0, false), exifUpright(value))
    }
}
