package com.example.philview_mobile.util

import com.example.philview_mobile.model.Property
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

/** Mirrors web `buyerTools.test.ts` and `paymentPlanPreview.test.ts` (same inputs, same figures). */
class BuyerToolsTest {

    @Test
    fun `plan equals web's figures for the demo Villa Hasen loan`() {
        val plan = paymentPlanPreview(13_040_000.0, 2_608_000.0, 5.0, 60)
        assertEquals(
            PaymentPlanPreview(2_608_000.0, 10_432_000.0, 196_864.71, 60, 1_379_882.59, 11_811_882.59, 14_419_882.59),
            plan
        )
    }

    @Test
    fun `QA case and zero interest`() {
        assertEquals(234_142.43, paymentPlanPreview(11_520_000.0, 500_000.0, 10.0, 60)!!.monthly, 0.0)
        assertEquals(100.0, paymentPlanPreview(1_200.0, 0.0, 0.0, 12)!!.monthly, 0.0)
    }

    @Test
    fun `nothing to show for bad inputs`() {
        assertNull(paymentPlanPreview(0.0, 0.0, 5.0, 60))
        assertNull(paymentPlanPreview(1_000.0, Double.NaN, 5.0, 60))
        assertNull(paymentPlanPreview(1_000.0, 1_001.0, 5.0, 60))
        assertNull(paymentPlanPreview(1_000.0, 0.0, -1.0, 60))
        assertNull(paymentPlanPreview(1_000.0, 0.0, 5.0, 0))
        assertNull(paymentPlanPreview(1_000.0, 0.0, 5.0, null))
    }

    @Test
    fun `fields take numbers only`() {
        assertEquals("", decimalInput("asdasd", 12, 2))
        assertEquals("1250000.50", decimalInput("1,250,000.50", 12, 2))
        assertEquals("123.45", decimalInput("12a3.4.5", 12, 2))
        assertEquals("120900005555", decimalInput("1209000055555234", 12, 2))
        assertEquals("30", decimalInput("30.5", 2, 0))
    }

    @Test
    fun `compare adds, removes and stops at three`() {
        var ids = emptyList<String>()
        for (id in listOf("a", "b", "c", "d")) ids = toggleCompare(ids, id)
        assertEquals(listOf("a", "b", "c"), ids)
        assertEquals(listOf("a", "c"), toggleCompare(ids, "b"))
    }

    @Test
    fun `compare rows, missing figures as a dash`() {
        fun listing(id: String, price: Double, floor: Double? = null, lot: Double? = null, beds: Int? = null) = Property(
            id = id, name = id, location = "Malolos Heights", price = price, type = "House and Lot",
            status = "Available", imageUrl = "", floorArea = floor, lotArea = lot, bedrooms = beds
        )
        val rows = compareRows(listOf(listing("a", 12_520_000.0, 120.0, 150.0, 3), listing("b", 13_040_000.0)))
        fun row(label: String) = rows.first { it.label == label }.values
        assertEquals(listOf("120 sqm", "—"), row("Floor area"))
        assertEquals(listOf(formatCurrency(104_333.33), "—"), row("Price per sqm of floor area"))
        assertEquals(listOf("3", "—"), row("Bedrooms"))
        assertEquals(11, rows.size)
    }
}
