package com.example.philview_mobile.util

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * These pin the map's opening position to web's `src/lib/googleMapsLoader.ts`
 * (`MALOLOS_HEIGHTS_CENTER` / `MALOLOS_HEIGHTS_ZOOM`). There is no build-time link between the
 * two — the same arrangement as `PasswordPolicyTest` and `GlbValidationTest`, where the tests on
 * each side ARE the link. If one of these fails after a web change, align both platforms rather
 * than relaxing the test.
 *
 * **Why this file exists at all.** Until 2026-09-13 this screen opened on 14.5995, 120.9842 at
 * zoom 11 — Manila, a regional view of the wrong province for a deployment that covers exactly
 * one Bulacan subdivision. Web's browse map carried the *identical* wrong pair, so both platforms
 * were wrong in the same way and neither could catch the other. The value was a `private val`
 * inside a Compose screen, which the unit suite cannot reach, so nothing could have caught it
 * here either. Moving it to `util/` is half the fix; this test is the other half.
 */
class MapDefaultsTest {

    @Test
    fun `centre is Malolos Heights Estate, not Manila`() {
        assertEquals(14.8357025, MapDefaults.LATITUDE, 0.0)
        assertEquals(120.8592187, MapDefaults.LONGITUDE, 0.0)
    }

    @Test
    fun `the old Manila default cannot come back`() {
        assertTrue(
            "Map centre drifted back toward the Manila default (14.5995, 120.9842)",
            Math.abs(MapDefaults.LATITUDE - 14.5995) > 0.01 ||
                Math.abs(MapDefaults.LONGITUDE - 120.9842) > 0.01
        )
    }

    @Test
    fun `centre sits inside the estate bounding box`() {
        // Nominatim's box for the estate, roughly 360 m across. A centre outside it is pointing
        // at something that is not Malolos Heights Estate.
        assertTrue(MapDefaults.LATITUDE > MapDefaults.MIN_LATITUDE)
        assertTrue(MapDefaults.LATITUDE < MapDefaults.MAX_LATITUDE)
        assertTrue(MapDefaults.LONGITUDE > MapDefaults.MIN_LONGITUDE)
        assertTrue(MapDefaults.LONGITUDE < MapDefaults.MAX_LONGITUDE)
    }

    @Test
    fun `zoom is subdivision scale, not regional`() {
        // z11 showed Angeles to Antipolo. A 360 m estate has to actually be visible.
        assertEquals(16f, MapDefaults.ZOOM, 0.0f)
        assertTrue(MapDefaults.ZOOM >= 15f)
    }
}
