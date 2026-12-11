package com.example.philview_mobile.util

import com.example.philview_mobile.model.Property
import org.junit.Assert.*
import org.junit.Test

class PropertyPricingTest {
    private val lot = Property(id = "lot", name = "Test lot", location = "Malolos", price = 0.0,
        type = "Lot Only", status = "Available", imageUrl = "", lotArea = 96.0)
    @Test fun estimatesLotTotalFromAreaWithoutRoundingSqm() {
        assertEquals(3_264_000.0, listingPrice(lot)!!, .001)
        assertEquals(3_281_000.0, listingPrice(lot.copy(lotArea = 96.5))!!, .001)
        assertTrue(formatPropertyPrice(lot).contains("estimated"))
    }
    @Test fun preservesPublishedPriceAndHouseBehavior() {
        assertEquals(4_000_000.0, listingPrice(lot.copy(price = 4_000_000.0))!!, .001)
        assertFalse(formatPropertyPrice(lot.copy(price = 4_000_000.0)).contains("estimated"))
        assertEquals("Price not published", formatPropertyPrice(lot.copy(type = "House and Lot")))
    }
    @Test fun neverInventsTotalsForUnknownOrInvalidArea() {
        listOf(null, 0.0, -1.0, Double.NaN, Double.POSITIVE_INFINITY, Double.MAX_VALUE).forEach {
            assertEquals("Lot area not yet listed", formatPropertyPrice(lot.copy(lotArea = it)))
        }
    }
}
