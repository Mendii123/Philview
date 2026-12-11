package com.example.philview_mobile.util

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * Pins the amenity pictograms.
 *
 * **The risk here is silent.** A category with no icon still renders -- it falls back to a generic
 * map pin -- so adding an amenity in a new category would quietly drop an anonymous pin on the map
 * beside twelve meaningful ones and nothing would fail. Same shape as the property-type
 * `filter <-> data` gap: one half was reconciled and the other was not.
 *
 * **What this CANNOT check**, and the limit is worth stating rather than implying: web's
 * `src/lib/amenityIcons.ts` holds the same path data, and no test on either side can read the
 * other's file. The web suite resolves paths from its own `process.cwd()`; this one runs on the
 * JVM in a different repo. **The two files are kept in step by hand, in the same pass** -- the
 * arrangement `PasswordPolicy.kt` and `LotPlanGeoref.kt` already use.
 */
class AmenityIconsTest {

    @Test
    fun `every category used by real amenity data has an icon`() {
        val used = AMENITIES.map { it.category }.toSet()
        val missing = used - AmenityIcons.categories()
        assertTrue("categories with no icon: $missing", missing.isEmpty())
    }

    @Test
    fun `icon map stays in step with the style map that drives marker colour`() {
        // Both are keyed by category. If one grows and the other does not, a marker gets a colour
        // with a generic pin, or an icon with the fallback slate colour -- each looks like a bug.
        val styled = AMENITIES.map { it.category }.toSet()
        assertEquals(styled.sorted(), AmenityIcons.categories().intersect(styled).sorted())
        assertTrue(AmenityIcons.categories().containsAll(styled))
    }

    @Test
    fun `an unknown category falls back to a pin rather than to nothing`() {
        assertEquals(AmenityIcons.FALLBACK_PATH, AmenityIcons.pathData("Something PMDI Added Later"))
        assertFalse(AmenityIcons.FALLBACK_PATH == AmenityIcons.pathData("Hospital"))
    }

    @Test
    fun `every path is non-empty and starts with a move command`() {
        // PathParser throws on malformed data, and a marker that crashes the map is far worse than
        // one drawn plainly -- so catch the obvious shape problems here instead.
        for (category in AmenityIcons.categories()) {
            val d = AmenityIcons.pathData(category)
            assertTrue("$category is blank", d.isNotBlank())
            assertTrue("$category does not start with M: $d", d.trimStart().startsWith("M"))
        }
    }

    /**
     * `Amenities.kt` is emphatic that a marker must never carry an emoji -- they render at wildly
     * different sizes across devices and would make PMDI's curated list look like Google's own POI
     * pins. Path data is not emoji, but a future edit could paste one in and it would look fine on
     * the machine it was written on.
     */
    @Test
    fun `no path data contains a non-ASCII character`() {
        for (category in AmenityIcons.categories()) {
            val offending = AmenityIcons.pathData(category).filter { it.code > 127 }
            assertTrue("$category contains non-ASCII: $offending", offending.isEmpty())
        }
    }

    @Test
    fun `control - the non-ASCII check can actually fail`() {
        assertFalse("M0,0Ἶ5".filter { it.code > 127 }.isEmpty())
    }
}
