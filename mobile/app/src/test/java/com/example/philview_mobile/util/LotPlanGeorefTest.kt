package com.example.philview_mobile.util

import com.example.philview_mobile.model.LotPoint
import com.example.philview_mobile.model.LotShape
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import kotlin.math.abs

/**
 * These pin the georeference to web's `src/lib/lotPlanGeoref.ts`. There is no build-time link
 * between the two files — **the tests on each side ARE the link**, the same arrangement as
 * `MapDefaultsTest`, `PasswordPolicyTest` and `GlbValidationTest`. If one of these fails after a
 * web change, align both platforms rather than relaxing the test: two platforms drawing the estate
 * in different places is the exact failure this exists to prevent.
 *
 * **Why the numbers are worth pinning this hard.** Web's first alignment was ~187 m out, sitting on
 * the *neighbouring* subdivision, and two attempts to fix it by nudging the offset failed because
 * the error was never the offset. It was refitted against OpenStreetMap ground control. Re-deriving
 * any of this on Android instead of copying it would reopen that whole episode on one platform.
 */
class LotPlanGeorefTest {

    @Test
    fun `anchors on the estate centre itself, not a duplicated literal`() {
        // Web has to duplicate MALOLOS_HEIGHTS_CENTER and pin the copy with a test, because
        // importing it would drag React into a pure module. Kotlin has no such problem, so this
        // side references MapDefaults directly and the duplication cannot exist. This test guards
        // the property that matters either way: one estate, one origin.
        val bounds = LotPlanGeoref.sheetBounds
        val centreLat = (bounds.north + bounds.south) / 2
        val centreLng = (bounds.east + bounds.west) / 2
        // The anchor is off-centre in the sheet (0.51875, 0.4687), so the sheet's own midpoint sits
        // a little away from it -- tens of metres, not hundreds.
        assertTrue(
            "Sheet centre drifted far from the estate centre",
            abs(centreLat - MapDefaults.LATITUDE) < 0.002 &&
                abs(centreLng - MapDefaults.LONGITUDE) < 0.002
        )
    }

    @Test
    fun `scale matches web, and stays within the pxPerSqm sanity bound`() {
        assertEquals(6.4686, LotPlanGeoref.SCALE_PX_PER_M, 0.0)
        // The extractor's own label-derived control. A proxy, not the derivation -- but the two
        // must stay within ~10% of each other or one of them is badly wrong.
        val labelDerived = 6.1725
        val ratio = LotPlanGeoref.SCALE_PX_PER_M / labelDerived
        assertTrue("Scale diverged from the pxPerSqm control by more than 10%", ratio in 0.9..1.1)
    }

    @Test
    fun `sheet size matches the extractor output at renderScale 3`() {
        assertEquals(3573.0, LotPlanGeoref.SHEET_WIDTH_PX, 0.0)
        assertEquals(2526.0, LotPlanGeoref.SHEET_HEIGHT_PX, 0.0)
    }

    @Test
    fun `alignment offset stays small, because a large one means the anchor is wrong`() {
        assertEquals(-3.5, LotPlanGeoref.OFFSET_EAST_M, 0.0)
        assertEquals(-2.6, LotPlanGeoref.OFFSET_NORTH_M, 0.0)
        assertTrue(
            "A large offset means the ANCHOR is wrong, not the offset -- see the file header",
            abs(LotPlanGeoref.OFFSET_EAST_M) < 25 && abs(LotPlanGeoref.OFFSET_NORTH_M) < 25
        )
    }

    @Test
    fun `estate crop matches web and sits strictly inside the sheet`() {
        assertEquals(0.1676, LotPlanGeoref.CROP_X0, 0.0)
        assertEquals(0.0079, LotPlanGeoref.CROP_Y0, 0.0)
        assertEquals(0.8699, LotPlanGeoref.CROP_X1, 0.0)
        assertEquals(0.9295, LotPlanGeoref.CROP_Y1, 0.0)
        assertTrue(LotPlanGeoref.CROP_X0 >= 0.0 && LotPlanGeoref.CROP_X1 <= 1.0)
        assertTrue(LotPlanGeoref.CROP_Y0 >= 0.0 && LotPlanGeoref.CROP_Y1 <= 1.0)
        assertTrue(LotPlanGeoref.CROP_X0 < LotPlanGeoref.CROP_X1)
        assertTrue(LotPlanGeoref.CROP_Y0 < LotPlanGeoref.CROP_Y1)
    }

    @Test
    fun `sheet spans the ground distance the scale implies`() {
        val b = LotPlanGeoref.sheetBounds
        val heightM = (b.north - b.south) * LotPlanGeoref.METRES_PER_DEGREE_LAT
        val expected = LotPlanGeoref.SHEET_HEIGHT_PX / LotPlanGeoref.SCALE_PX_PER_M
        assertEquals(expected, heightM, 0.5)
    }

    @Test
    fun `crop maps y0 to the NORTH edge, because image y grows downward`() {
        val b = LotPlanBounds(north = 10.0, south = 0.0, west = 0.0, east = 10.0)
        val c = LotPlanGeoref.cropBounds(b, 0.0, 0.25, 1.0, 0.75)
        assertEquals(7.5, c.north, 1e-9)
        assertEquals(2.5, c.south, 1e-9)
    }

    @Test
    fun `crop is the identity for the full rectangle`() {
        val b = LotPlanGeoref.sheetBounds
        val c = LotPlanGeoref.cropBounds(b, 0.0, 0.0, 1.0, 1.0)
        assertEquals(b.north, c.north, 1e-12)
        assertEquals(b.south, c.south, 1e-12)
        assertEquals(b.west, c.west, 1e-12)
        assertEquals(b.east, c.east, 1e-12)
    }

    @Test
    fun `estate bounds sit strictly inside the sheet bounds`() {
        val sheet = LotPlanGeoref.sheetBounds
        val estate = LotPlanGeoref.estateBounds
        assertTrue(estate.north <= sheet.north && estate.south >= sheet.south)
        assertTrue(estate.west >= sheet.west && estate.east <= sheet.east)
    }

    @Test
    fun `projection maps the image corners to the bounds corners`() {
        val b = LotPlanGeoref.sheetBounds
        val topLeft = toGroundPoint(LotPoint(0f, 0f), b)
        val bottomRight = toGroundPoint(LotPoint(1f, 1f), b)
        assertEquals(b.north, topLeft.latitude, 1e-9)
        assertEquals(b.west, topLeft.longitude, 1e-9)
        assertEquals(b.south, bottomRight.latitude, 1e-9)
        assertEquals(b.east, bottomRight.longitude, 1e-9)
    }

    @Test
    fun `moving DOWN the image moves SOUTH and RIGHT moves EAST`() {
        val a = toGroundPoint(LotPoint(0.4f, 0.4f))
        val down = toGroundPoint(LotPoint(0.4f, 0.6f))
        val right = toGroundPoint(LotPoint(0.6f, 0.4f))
        assertTrue("down the image must go south", down.latitude < a.latitude)
        assertTrue("right across the image must go east", right.longitude > a.longitude)
    }

    @Test
    fun `a shape with fewer than three points projects to nothing`() {
        assertTrue(LotShape(listOf(LotPoint(0.1f, 0.1f), LotPoint(0.2f, 0.2f))).toGroundPath().isEmpty())
    }

    @Test
    fun `a real triangle projects to three points inside the estate crop`() {
        val shape = LotShape(
            listOf(LotPoint(0.4f, 0.4f), LotPoint(0.45f, 0.4f), LotPoint(0.45f, 0.45f))
        )
        val path = shape.toGroundPath()
        assertEquals(3, path.size)
        val estate = LotPlanGeoref.estateBounds
        path.forEach {
            assertTrue(
                "projected vertex fell outside the estate crop",
                it.latitude in estate.south..estate.north && it.longitude in estate.west..estate.east
            )
        }
    }
}
