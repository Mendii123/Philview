package com.example.philview_mobile.util

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertTrue
import org.junit.Test
import kotlin.math.abs
import kotlin.math.cos
import kotlin.math.sqrt

/**
 * These pin PMDI's nearby-establishment list to web's `src/lib/amenities.ts`. No build-time link —
 * the tests on each side are the link.
 *
 * **The distance check is the interesting one and it is not decoration.** The first geocoding pass
 * put Hapchan 27 km from the estate and Shakey's 30 km away, because names like `Jollibee` and
 * `7-Eleven` have dozens of Bulacan branches and a geocoder returns whichever it likes first. The
 * spreadsheet's own Distance column caught it. This test re-runs that control on every build, so a
 * future hand-edit that pastes the wrong branch's coordinates fails here rather than shipping a pin
 * in the wrong town.
 */
class AmenitiesTest {

    private val estateLat = MapDefaults.LATITUDE
    private val estateLng = MapDefaults.LONGITUDE

    /** Straight-line kilometres, flat-earth approximation — ample at these distances. */
    private fun straightLineKm(lat: Double, lng: Double): Double {
        val dLat = (lat - estateLat) * 111.32
        val dLng = (lng - estateLng) * 111.32 * cos(Math.toRadians(estateLat))
        return sqrt(dLat * dLat + dLng * dLng)
    }

    /**
     * Allowed under the 40 % floor. Keep it tiny: each entry must be unique by name (so no
     * "different branch" is possible) and carry its measured reason. Mirrors web's DETOUR_EXEMPT.
     */
    private val detourExempt = mapOf(
        "Guiguinto Fire Station" to
            "Unique on Google Maps (category Fire station), 2026-09-30: 0.4 km as the crow flies, " +
            "2.8 km by road from the estate"
    )

    @Test
    fun `carries all 31 of PMDI's rows`() {
        assertEquals(31, AMENITIES.size)
    }

    @Test
    fun `every stated distance is a road distance, so the pin sits between 40 and 120 percent of it`() {
        AMENITIES.forEach { a ->
            val actual = straightLineKm(a.latitude, a.longitude)
            val ratio = actual / a.distanceKm
            val floor = if (a.name in detourExempt) 0.0 else 0.40
            assertTrue(
                "${a.name}: geocoded ${"%.2f".format(actual)} km against a stated ${a.distanceKm} km " +
                    "(ratio ${"%.2f".format(ratio)}). Outside 0.40..1.20 means a DIFFERENT BRANCH was " +
                    "matched, not a windy road -- re-check the coordinates against the spreadsheet.",
                ratio in floor..1.20
            )
        }
    }

    @Test
    fun `the six D4 rows are present, and the floor exemption names only real entries`() {
        // D4, placed from Google Maps 2026-09-30 -- identical rows in web's amenities.ts.
        val d4 = listOf(
            "S&R Malolos",
            "Shakey's Pizza Parlor",
            "NLEX Tabang Exit",
            "Anytime Fitness Gym",
            "HMG Fitness Center",
            "Guiguinto Fire Station"
        )
        val names = AMENITIES.map { it.name }
        d4.forEach { assertTrue("$it is missing", it in names) }
        assertEquals(setOf("Guiguinto Fire Station"), detourExempt.keys)
        detourExempt.keys.forEach { assertTrue("$it exempted but not in the data", it in names) }
    }

    @Test
    fun `every entry sits in Bulacan, not another province`() {
        AMENITIES.forEach { a ->
            assertTrue(
                "${a.name} is ${"%.1f".format(straightLineKm(a.latitude, a.longitude))} km away -- " +
                    "too far to be a nearby establishment",
                straightLineKm(a.latitude, a.longitude) < 40.0
            )
            assertTrue("${a.name} has a nonsense latitude", a.latitude in 14.0..15.5)
            assertTrue("${a.name} has a nonsense longitude", a.longitude in 120.0..121.5)
        }
    }

    @Test
    fun `every category has a style, and no glyph is an emoji`() {
        amenityCategories().forEach { category ->
            val style = amenityStyle(category)
            assertNotNull(style)
            assertTrue(
                "$category fell back to the default style -- add it to AMENITY_CATEGORY_STYLE",
                style !== AMENITY_FALLBACK_STYLE
            )
            assertTrue("$category glyph is empty", style.glyph.isNotBlank())
            assertTrue(
                "$category glyph must be a short ASCII label, never an emoji -- emoji render at " +
                    "wildly different sizes and make these look like Google's own POI pins",
                style.glyph.all { it.code in 32..126 } && style.glyph.length <= 4
            )
            assertTrue("$category colour is not a hex value", Regex("^#[0-9A-Fa-f]{6}$").matches(style.colorHex))
            assertTrue("$category hue is outside the marker range", style.hue in 0f..360f)
        }
    }

    @Test
    fun `an unknown category still renders rather than vanishing`() {
        assertEquals(AMENITY_FALLBACK_STYLE, amenityStyle("Helipad"))
    }

    @Test
    fun `sub-kilometre distances read in metres, because that is how people say it`() {
        assertEquals("550 m", formatAmenityDistance(0.55))
        assertEquals("800 m", formatAmenityDistance(0.8))
        assertEquals("1.6 km", formatAmenityDistance(1.6))
        assertEquals("14.2 km", formatAmenityDistance(14.2))
    }

    @Test
    fun `no duplicate names, since each is a distinct establishment`() {
        val names = AMENITIES.map { it.name }
        assertEquals(names.size, names.toSet().size)
    }

    @Test
    fun `distances are positive and plausible`() {
        AMENITIES.forEach {
            assertTrue("${it.name} has a non-positive stated distance", it.distanceKm > 0)
            assertTrue("${it.name} stated distance is implausible", abs(it.distanceKm) < 50)
        }
    }
}
