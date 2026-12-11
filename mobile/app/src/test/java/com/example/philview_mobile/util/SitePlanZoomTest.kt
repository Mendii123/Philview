package com.example.philview_mobile.util

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/** Same cases as web's src/__tests__/sitePlanZoom.test.ts. */
class SitePlanZoomTest {
    @Test
    fun `caption shows zoomed out and hides once zoomed in on the estate`() {
        assertTrue(showsEstateLabel(14f))
        assertTrue(showsEstateLabel(14.9f))
        assertFalse(showsEstateLabel(15f))
        assertFalse(showsEstateLabel(18f))
    }

    @Test
    fun `threshold matches web`() {
        assertEquals(15f, ESTATE_LABEL_HIDE_ZOOM)
    }
}
