package com.example.philview_mobile.util

import com.example.philview_mobile.model.Lot
import org.junit.Assert.*
import org.junit.Test

class LotPricePrecisionTest {
    @Test fun preservesIntegerAndDecimalFirestoreMeasures() {
        assertEquals(96.5, positiveLotMeasure(96.5)!!, .00001)
        assertEquals(216.0, positiveLotMeasure(216L)!!, .00001)
        listOf(null, 0, -1, Double.NaN, Double.POSITIVE_INFINITY, "96.5").forEach { assertNull(positiveLotMeasure(it)) }
    }
    @Test fun computesDecimalAreaAndRateWithoutTruncating() {
        val lot = Lot(id = "decimal", areaSqm = 96.5, pricePerSqm = 34_000.5)
        assertEquals(3_281_048.25, lotTotalPrice(lot)!!, .00001)
        assertEquals(3_281_000.0, lotTotalPrice(lot.copy(pricePerSqm = null))!!, .00001)
    }
    @Test fun invalidMeasuresCannotProduceFalseTotals() {
        val lot = Lot(id = "invalid", areaSqm = -1.0)
        assertNull(lotTotalPrice(lot))
        assertNull(lotTotalPrice(lot.copy(areaSqm = Double.MAX_VALUE)))
        assertEquals(34_000.0, lotTotalPrice(lot.copy(areaSqm = 1.0, pricePerSqm = Double.NaN))!!, .00001)
    }
    @Test fun areaLabelsKeepDecimalsWithoutAddingPointZero() {
        assertEquals("96.5 sqm", formatLotArea(96.5))
        assertEquals("216 sqm", formatLotArea(216.0))
        assertEquals("—", formatLotArea(Double.NaN))
    }
}
