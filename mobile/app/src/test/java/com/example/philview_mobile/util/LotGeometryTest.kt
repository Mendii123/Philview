package com.example.philview_mobile.util

import com.example.philview_mobile.model.Lot
import com.example.philview_mobile.model.LotPoint
import com.example.philview_mobile.model.LotShape
import com.example.philview_mobile.model.LotStatus
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * Mirrors web's `src/__tests__/lotGeometry.test.ts` case for case, plus the cases that only exist
 * on this side: the Firestore decode (web's lives in `lots.ts`, which is Firestore-bound and
 * therefore untestable there), and the natural sort the JVM has no `localeCompare` for.
 *
 * **These assertions ARE the cross-platform link.** There is no build-time connection between
 * `LotGeometry.kt` and `lotGeometry.ts`; if one side's formula changes, only a test on that side
 * catches it. Same arrangement as `PasswordPolicyTest`/`passwordPolicy.test.ts` and
 * `GlbValidationTest`/`glbValidation.test.ts`.
 */
class LotGeometryTest {

    /** A unit square, the shape every simple case uses. */
    private val square = LotShape(
        listOf(
            LotPoint(0.2f, 0.2f),
            LotPoint(0.4f, 0.2f),
            LotPoint(0.4f, 0.4f),
            LotPoint(0.2f, 0.4f)
        )
    )

    /**
     * A right triangle occupying the lower-left half of that same box. Its bounding box is the
     * whole box, so a point in the upper-right corner is inside the BOX but outside the PARCEL --
     * which is the case a bounding-box hit test gets wrong and this one must not.
     */
    private val triangle = LotShape(
        listOf(
            LotPoint(0.2f, 0.2f),
            LotPoint(0.4f, 0.2f),
            LotPoint(0.2f, 0.4f)
        )
    )

    private fun lot(
        block: Int? = 8,
        number: String = "9",
        areaSqm: Number? = 216,
        status: LotStatus = LotStatus.Available,
        pricePerSqm: Number? = null,
        shape: LotShape = LotShape(emptyList())
    ) = Lot(
        id = "lot-$number",
        block = block,
        number = number,
        areaSqm = areaSqm?.toDouble(),
        status = status,
        pricePerSqm = pricePerSqm?.toDouble(),
        shape = shape
    )

    // ---------- toPlanPixels ----------

    @Test
    fun `toPlanPixels scales normalised points to a given render size`() {
        val px = toPlanPixels(LotPoint(0.5f, 0.25f), width = 800f, height = 400f)
        assertEquals(400f, px.x, 0.001f)
        assertEquals(100f, px.y, 0.001f)
    }

    @Test
    fun `toPlanPixels round-trips at any scale, which is the point of normalising`() {
        val point = LotPoint(0.3f, 0.7f)
        val small = toPlanPixels(point, 100f, 50f)
        val large = toPlanPixels(point, 1000f, 500f)
        assertEquals(small.x * 10f, large.x, 0.001f)
        assertEquals(small.y * 10f, large.y, 0.001f)
    }

    // ---------- isPointInPolygon ----------

    @Test
    fun `accepts a point well inside`() {
        assertTrue(isPointInPolygon(LotPoint(0.3f, 0.3f), square))
    }

    @Test
    fun `rejects a point outside`() {
        assertFalse(isPointInPolygon(LotPoint(0.9f, 0.9f), square))
    }

    @Test
    fun `rejects a point inside the bounding box but outside the parcel`() {
        // Upper-right corner of the triangle's bounding box, outside the triangle itself.
        // A bounding-box hit test would select the wrong lot here, which is the whole reason
        // this is ray casting -- many parcels along the estate's curved roads are trapezoids
        // whose boxes overlap their neighbours'.
        assertTrue(isPointInPolygon(LotPoint(0.25f, 0.25f), triangle))
        assertFalse(isPointInPolygon(LotPoint(0.38f, 0.38f), triangle))
    }

    @Test
    fun `is stable on a vertex and does not throw`() {
        // Whichever way it lands is acceptable; crashing on a tap is not.
        isPointInPolygon(LotPoint(0.2f, 0.2f), square)
    }

    @Test
    fun `returns false for a degenerate shape instead of throwing`() {
        assertFalse(isPointInPolygon(LotPoint(0.3f, 0.3f), LotShape(emptyList())))
        assertFalse(
            isPointInPolygon(
                LotPoint(0.3f, 0.3f),
                LotShape(listOf(LotPoint(0.2f, 0.2f), LotPoint(0.4f, 0.4f)))
            )
        )
    }

    // ---------- boundingBox ----------

    @Test
    fun `boundingBox spans the polygon`() {
        val box = boundingBox(square)
        assertEquals(0.2f, box.minX, 0.001f)
        assertEquals(0.2f, box.minY, 0.001f)
        assertEquals(0.4f, box.maxX, 0.001f)
        assertEquals(0.4f, box.maxY, 0.001f)
    }

    @Test
    fun `boundingBox returns a zero box for an empty shape rather than Infinity`() {
        val box = boundingBox(LotShape(emptyList()))
        assertEquals(0f, box.minX, 0f)
        assertEquals(0f, box.minY, 0f)
        assertEquals(0f, box.maxX, 0f)
        assertEquals(0f, box.maxY, 0f)
    }

    // ---------- centroid ----------

    @Test
    fun `centroid finds the middle of a square`() {
        val c = centroid(square)
        assertEquals(0.3f, c.x, 0.001f)
        assertEquals(0.3f, c.y, 0.001f)
    }

    @Test
    fun `centroid returns the origin for an empty shape rather than NaN`() {
        val c = centroid(LotShape(emptyList()))
        assertEquals(0f, c.x, 0f)
        assertEquals(0f, c.y, 0f)
        assertFalse(c.x.isNaN())
        assertFalse(c.y.isNaN())
    }

    // ---------- decodeLotShape (Android-only: web's decoder is Firestore-bound) ----------

    @Test
    fun `decodes the flat point array Firestore actually stores`() {
        // Flat because a Firestore array cannot contain another array -- writing [[x, y], ...]
        // is rejected with "Property shape contains an invalid nested entity".
        val shape = decodeLotShape(mapOf("points" to listOf(0.1, 0.2, 0.3, 0.4)))
        assertEquals(2, shape.points.size)
        assertEquals(0.1f, shape.points[0].x, 0.0001f)
        assertEquals(0.4f, shape.points[1].y, 0.0001f)
    }

    @Test
    fun `decodes whole-number coordinates, which Firestore hands back as Long`() {
        // A coordinate of exactly 0 or 1 arrives as Long, not Double. Casting to Double only
        // would silently drop those points and, for a shape starting at the origin, the lot.
        val shape = decodeLotShape(mapOf("points" to listOf(0L, 0L, 1L, 1L)))
        assertEquals(2, shape.points.size)
        assertEquals(0f, shape.points[0].x, 0f)
        assertEquals(1f, shape.points[1].y, 0f)
    }

    @Test
    fun `truncates an odd-length array rather than throwing`() {
        val shape = decodeLotShape(mapOf("points" to listOf(0.1, 0.2, 0.3, 0.4, 0.5)))
        assertEquals(2, shape.points.size)
    }

    @Test
    fun `skips non-finite and non-numeric coordinates`() {
        val shape = decodeLotShape(
            mapOf("points" to listOf(0.1, 0.2, Double.NaN, 0.4, "x", 0.6, 0.7, 0.8))
        )
        assertEquals(2, shape.points.size)
        assertEquals(0.1f, shape.points[0].x, 0.0001f)
        assertEquals(0.7f, shape.points[1].x, 0.0001f)
    }

    @Test
    fun `returns an empty shape for missing or malformed input`() {
        assertTrue(decodeLotShape(null).points.isEmpty())
        assertTrue(decodeLotShape("nonsense").points.isEmpty())
        assertTrue(decodeLotShape(mapOf("points" to "nonsense")).points.isEmpty())
        assertTrue(decodeLotShape(emptyMap<String, Any>()).points.isEmpty())
    }

    // ---------- parseLotStatus ----------

    @Test
    fun `parses every status the web side writes`() {
        assertEquals(LotStatus.Available, parseLotStatus("available"))
        assertEquals(LotStatus.Reserved, parseLotStatus("reserved"))
        assertEquals(LotStatus.Sold, parseLotStatus("sold"))
        assertEquals(LotStatus.NotAvailable, parseLotStatus("not-available"))
    }

    @Test
    fun `an unrecognised status is NOT available`() {
        // The safe failure is refusing to offer a parcel, never offering one already sold.
        assertEquals(LotStatus.NotAvailable, parseLotStatus("Sold Out"))
        assertEquals(LotStatus.NotAvailable, parseLotStatus(""))
        assertEquals(LotStatus.NotAvailable, parseLotStatus(null))
        assertEquals(LotStatus.NotAvailable, parseLotStatus(42))
    }

    @Test
    fun `status parsing tolerates case and padding from hand-edited data`() {
        assertEquals(LotStatus.Available, parseLotStatus(" Available "))
        assertEquals(LotStatus.Sold, parseLotStatus("SOLD"))
    }

    // ---------- lotLabel / formatLotArea ----------

    @Test
    fun `names block and lot when the block is known`() {
        assertEquals("Block 8, Lot 9", lotLabel(8, "9"))
    }

    @Test
    fun `falls back to the lot alone when the block is not yet confirmed`() {
        // Held for 11 of the 16 seeded lots until PMDI supplied blocks 14/15/16/19 on
        // 2026-09-13, and still the contract for any lot added later without one.
        // "Block null" is broken and an invented block is worse.
        assertEquals("Lot 9", lotLabel(null, "9"))
    }

    @Test
    fun `keeps a suffixed lot number intact`() {
        assertEquals("Block 12, Lot 12-K", lotLabel(12, "12-K"))
    }

    @Test
    fun `renders square metres`() {
        assertEquals("216 sqm", formatLotArea(216))
    }

    @Test
    fun `renders an unknown area as a dash rather than zero square metres`() {
        assertEquals("—", formatLotArea(null))
        assertEquals("—", formatLotArea(0))
    }

    // ---------- pricing ----------

    @Test
    fun `falls back to the estate rate printed on the plan`() {
        assertEquals(216.0 * 34_000, lotTotalPrice(lot(areaSqm = 216, pricePerSqm = null))!!, .00001)
    }

    @Test
    fun `a lot's own rate overrides the estate rate`() {
        assertEquals(216.0 * 40_000, lotTotalPrice(lot(areaSqm = 216, pricePerSqm = 40_000))!!, .00001)
    }

    @Test
    fun `an unknown area has no price rather than a price of zero`() {
        assertEquals(null, lotTotalPrice(lot(areaSqm = null)))
        assertEquals(null, lotTotalPrice(lot(areaSqm = 0)))
    }

    // ---------- accessibility ----------

    @Test
    fun `content description carries status as a word, not only as a colour`() {
        val description = lotContentDescription(
            lot(block = 8, number = "9", areaSqm = 216, status = LotStatus.Available)
        )
        assertEquals("Block 8, Lot 9 — 216 sqm, available", description)
    }

    // ---------- sorting ----------

    @Test
    fun `sorts by block then naturally by lot number`() {
        val sorted = sortLots(
            listOf(
                lot(block = 12, number = "12-K"),
                lot(block = 8, number = "10"),
                lot(block = 12, number = "12-A"),
                lot(block = 8, number = "2")
            )
        )
        assertEquals(listOf("2", "10", "12-A", "12-K"), sorted.map { it.number })
    }

    @Test
    fun `lots with an unconfirmed block sort last, not first`() {
        // A null block is missing information, not block zero -- putting those first would
        // bury the one column whose block number is actually legible on the plan.
        val sorted = sortLots(
            listOf(
                lot(block = null, number = "3"),
                lot(block = 8, number = "9")
            )
        )
        assertEquals(listOf(8, null), sorted.map { it.block })
    }

    // ---------- model guards ----------

    @Test
    fun `a shape with fewer than three points is not renderable`() {
        assertFalse(lot(shape = LotShape(emptyList())).isRenderable)
        assertFalse(lot(shape = LotShape(listOf(LotPoint(0f, 0f), LotPoint(1f, 1f)))).isRenderable)
        assertTrue(lot(shape = triangle).isRenderable)
    }
}
