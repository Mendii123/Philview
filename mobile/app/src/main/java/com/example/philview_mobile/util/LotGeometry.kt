package com.example.philview_mobile.util

import com.example.philview_mobile.model.Lot
import com.example.philview_mobile.model.LotPoint
import com.example.philview_mobile.model.LotShape
import com.example.philview_mobile.model.LotStatus

/**
 * Pure geometry for the Malolos Heights Estate lot map. **No Firestore, no Compose.**
 *
 * A direct port of web's `src/lib/lotGeometry.ts`, kept apart from the repository read for the
 * reason `ArReplay.kt` is kept apart from the AR screen: geometry is the part worth testing, and
 * anything touching Firebase or a Composable is unreachable from the plain JVM unit suite.
 *
 * **Shapes are normalised 0..1 against the plan image, never pixels.** That is what lets this
 * screen and web's `LotMapView.tsx` consume the *same* Firestore documents: web maps them into an
 * SVG `viewBox`, this maps them onto a Compose `Canvas`, and neither needs the other's units.
 * Web's `pointsToSvg()` is deliberately **not** ported — it emits an SVG attribute string, which
 * is the one piece of that module that assumes a DOM. [toPlanPixels] is its Canvas equivalent.
 *
 * **Keep this in step with `lotGeometry.ts`.** There is no build-time link between the two; the
 * tests on each side are the link, the same arrangement `PasswordPolicy.kt`/`passwordPolicy.ts`
 * and `GlbValidation.kt`/`glbValidation.ts` already use.
 */

/** Axis-aligned bounds in the same normalised space as [LotPoint]. */
data class LotBounds(
    val minX: Float,
    val minY: Float,
    val maxX: Float,
    val maxY: Float
)

/** The estate's published rate, printed on the subdivision plan itself ("LOT PRICE: 34,000/ SQ.M.").
 *  A lot carrying its own `pricePerSqm` overrides it. Mirrors web's `ESTATE_DEFAULT_PRICE_PER_SQM`. */
const val ESTATE_DEFAULT_PRICE_PER_SQM = 34_000

/** Convert a normalised point to pixels for a given rendered plan size. */
fun toPlanPixels(point: LotPoint, width: Float, height: Float): LotPoint =
    LotPoint(point.x * width, point.y * height)

/**
 * Ray-casting point-in-polygon.
 *
 * A bounding-box test would be wrong here and not by a little: many parcels are trapezoids along
 * the estate's curved road lots, so their boxes overlap their neighbours' and a tap near a corner
 * would select the wrong lot. On a phone, where the whole plan is a few hundred dp wide and a
 * fingertip covers several parcels, that is more likely than it is with a mouse, not less.
 */
fun isPointInPolygon(point: LotPoint, shape: LotShape): Boolean {
    val pts = shape.points
    if (pts.size < 3) return false

    var inside = false
    var j = pts.size - 1
    for (i in pts.indices) {
        val xi = pts[i].x
        val yi = pts[i].y
        val xj = pts[j].x
        val yj = pts[j].y
        val intersects = (yi > point.y) != (yj > point.y) &&
            point.x < (xj - xi) * (point.y - yi) / (yj - yi) + xi
        if (intersects) inside = !inside
        j = i
    }
    return inside
}

/**
 * Axis-aligned bounds. Returns a zero box for a degenerate shape — never `Infinity`, which would
 * propagate into a draw call and blank the overlay.
 */
fun boundingBox(shape: LotShape): LotBounds {
    val pts = shape.points
    if (pts.isEmpty()) return LotBounds(0f, 0f, 0f, 0f)

    var minX = Float.POSITIVE_INFINITY
    var minY = Float.POSITIVE_INFINITY
    var maxX = Float.NEGATIVE_INFINITY
    var maxY = Float.NEGATIVE_INFINITY
    for (p in pts) {
        if (p.x < minX) minX = p.x
        if (p.x > maxX) maxX = p.x
        if (p.y < minY) minY = p.y
        if (p.y > maxY) maxY = p.y
    }
    return LotBounds(minX, minY, maxX, maxY)
}

/**
 * Arithmetic mean of the vertices — the label anchor. Returns the origin rather than `NaN` for a
 * degenerate shape, because `NaN` in a text offset silently drops the label, which is the exact
 * failure the label exists to prevent (status must never be carried by colour alone).
 */
fun centroid(shape: LotShape): LotPoint {
    val pts = shape.points
    if (pts.isEmpty()) return LotPoint(0f, 0f)
    var sx = 0f
    var sy = 0f
    for (p in pts) {
        sx += p.x
        sy += p.y
    }
    return LotPoint(sx / pts.size, sy / pts.size)
}

/**
 * Decode the stored polygon.
 *
 * **Firestore stores the points FLAT — `[x1, y1, x2, y2, ...]` — because a Firestore array cannot
 * contain another array.** Writing `[[x, y], ...]` is rejected outright with *"Property shape
 * contains an invalid nested entity"*. Flat was also chosen over an array of `{x, y}` maps for
 * half the document size and, more to the point here, for having **no field names that could
 * drift between web's decoder and this one**.
 *
 * The numbers arrive from Firestore as `Double` (or `Long`, if a coordinate happened to be a whole
 * number), so this accepts any [Number] rather than casting to one type — a shape whose first
 * point is exactly `0` would otherwise decode as empty.
 *
 * An odd-length array is truncated rather than throwing: a half-written point is bad data, and a
 * lot that draws slightly wrong is still better than a map that renders nothing. Anything under
 * three points is treated as unrenderable and counted by the view, never silently dropped.
 */
fun decodeLotShape(raw: Any?): LotShape {
    val flat = when (raw) {
        is Map<*, *> -> raw["points"]
        else -> null
    } as? List<*> ?: return LotShape(emptyList())

    val points = ArrayList<LotPoint>(flat.size / 2)
    var i = 0
    while (i + 1 < flat.size) {
        val x = (flat[i] as? Number)?.toFloat()
        val y = (flat[i + 1] as? Number)?.toFloat()
        i += 2
        if (x == null || y == null) continue
        if (!x.isFinite() || !y.isFinite()) continue
        points.add(LotPoint(x, y))
    }
    return LotShape(points)
}

/**
 * Parse a stored status string.
 *
 * **An unrecognised status maps to [LotStatus.NotAvailable], never [LotStatus.Available]** — the
 * safe failure is refusing to offer a parcel, not offering one that has already been sold. Same
 * rule as web's `mapDoc`, and the reason this is a function rather than `valueOf`.
 */
fun parseLotStatus(raw: Any?): LotStatus {
    val value = (raw as? String)?.trim()?.lowercase() ?: return LotStatus.NotAvailable
    return LotStatus.entries.firstOrNull { it.wire == value } ?: LotStatus.NotAvailable
}

/**
 * Human label for a lot.
 *
 * **All 16 seeded lots now have a confirmed block** (PMDI supplied the remaining 11 on
 * 2026-09-13: blocks 14, 15, 16 and 19). The null branch stays anyway, and is not dead code — it
 * is the contract for any lot added later whose block is not yet known, and it is what let the map
 * ship before those numbers arrived. "Block null" is broken and an invented block is worse, so the
 * lot alone remains the correct fallback. Kept in step with web's `lotGeometry.ts`.
 */
fun lotLabel(block: Int?, number: String): String =
    if (block == null) "Lot $number" else "Block $block, Lot $number"

/** Convenience overload for a whole [Lot]. */
fun lotLabel(lot: Lot): String = lotLabel(lot.block, lot.number)

/** The short label drawn inside the polygon, where there is room for the lot number and no more. */
fun lotShortLabel(lot: Lot): String = lot.number

/** Area for display. A missing or zero area reads as unknown, not as a real zero. */
fun formatLotArea(areaSqm: Number?): String {
    val area = positiveLotMeasure(areaSqm) ?: return "—"
    val text = if (area % 1.0 == 0.0 && area < Long.MAX_VALUE.toDouble()) area.toLong().toString()
        else java.math.BigDecimal.valueOf(area).stripTrailingZeros().toPlainString()
    return "$text sqm"
}

/** The price a lot is offered at, falling back to the estate rate printed on the plan. */
fun lotTotalPrice(lot: Lot): Double? {
    val area = positiveLotMeasure(lot.areaSqm) ?: return null
    val rate = positiveLotMeasure(lot.pricePerSqm) ?: ESTATE_DEFAULT_PRICE_PER_SQM.toDouble()
    return (area * rate).takeIf { it.isFinite() && it > 0 }
}

/**
 * Content description for one parcel, so the map is usable with TalkBack.
 *
 * Mirrors the `aria-label` web's spec requires, in the same order — label, area, status — because
 * the spec's accessibility rule is that **colour is never the only signal**, and a screen reader
 * is the case where colour carries nothing at all.
 */
fun lotContentDescription(lot: Lot): String =
    "${lotLabel(lot)} — ${formatLotArea(lot.areaSqm)}, ${lot.label.lowercase()}"

/**
 * Sort for the list beside the map: by block, then by lot number naturally so `12-B` follows
 * `12-A` and precedes `12-K`. Lots whose block is still unconfirmed sort last rather than first —
 * a null is missing information, not block zero.
 *
 * Sorted here in Kotlin rather than with an `orderBy` in the query, matching web and matching the
 * repo-wide pattern: the collection is 16 documents, and an `orderBy` would need a composite index
 * that exists only in the Firebase project, invisible to review.
 */
fun sortLots(lots: List<Lot>): List<Lot> =
    lots.sortedWith(
        compareBy<Lot> { it.block ?: Int.MAX_VALUE }
            .thenBy(NaturalNumberComparator) { it.number }
    )

/**
 * Compares `12-A` before `12-B` before `12-K`, and `2` before `10`.
 *
 * A plain string sort puts `10` before `2`, which on a plan whose parcels run past nine reads as
 * the list being in no order at all. Web gets this from `localeCompare(..., { numeric: true })`;
 * the JVM has no direct equivalent, so it is spelled out.
 */
internal object NaturalNumberComparator : Comparator<String> {
    private val chunk = Regex("\\d+|\\D+")

    override fun compare(a: String, b: String): Int {
        val left = chunk.findAll(a).map { it.value }.toList()
        val right = chunk.findAll(b).map { it.value }.toList()
        val shared = minOf(left.size, right.size)
        for (i in 0 until shared) {
            val l = left[i]
            val r = right[i]
            val lNum = l.toLongOrNull()
            val rNum = r.toLongOrNull()
            val cmp = if (lNum != null && rNum != null) {
                lNum.compareTo(rNum)
            } else {
                l.compareTo(r, ignoreCase = true)
            }
            if (cmp != 0) return cmp
        }
        return left.size.compareTo(right.size)
    }
}
