package com.example.philview_mobile.util

import com.example.philview_mobile.model.LotPoint
import com.example.philview_mobile.model.LotShape
import com.google.android.gms.maps.model.LatLng
import com.google.android.gms.maps.model.LatLngBounds
import kotlin.math.cos

/**
 * Where the Malolos Heights subdivision plan sits on the Earth.
 *
 * **Mirror of web's `src/lib/lotPlanGeoref.ts`. Every number here was MEASURED there against ground
 * control — copy them, never re-derive them.** Two platforms deriving the estate's position
 * independently is how they end up drawing it in different places, and web already paid for that
 * once: the plan was ~187 m out, sitting on the neighbouring subdivision, until it was refitted.
 * `LotPlanGeorefTest` pins these values; web's `lotPlanGeoref.test.ts` pins the same ones. **There
 * is no build-time link between the two files — the tests on each side are the link**, the same
 * arrangement `PasswordPolicy.kt` and `GlbValidation.kt` already use.
 *
 * ## One deliberate improvement over the web original
 *
 * Web declares its anchor as a **duplicate** of `MALOLOS_HEIGHTS_CENTER`, with a test to keep the
 * two in step, because importing it would have dragged `@react-google-maps/api` (and React) into a
 * module the unit suite needs to stay pure. **Kotlin has no such problem, so this file references
 * [MapDefaults] directly** and the duplication simply does not exist on this side. One estate, one
 * origin, enforced by the compiler rather than by a test.
 *
 * Do not "align with web" by copying the literal back in.
 *
 * ## How these numbers were derived, so a future session can redo it rather than trust it
 *
 * **The control is OpenStreetMap, not satellite imagery.** OSM carries the estate as a named
 * polygon (`way/1091242665`) plus separately-mapped street centrelines inside it. Two independent
 * fits — shape overlap (IoU 0.90) and the plan's road network against the OSM street vertices —
 * agree to **~7 m and ~1.5 % in scale**. The road fit is the one adopted.
 *
 * **Do NOT try to register the plan against satellite imagery by correlation.** It was tried and it
 * is actively misleading here: correlation matches dense line work to dense rooftops, and Malolos
 * Heights is *largely unbuilt* — which is the entire premise of the product. The fully built
 * subdivision immediately north-west scores far better and is wrong.
 *
 * **Rotation is measured at ~0.1°, i.e. zero.** That is why a bounds-only `GroundOverlay` works on
 * both platforms: web's `google.maps.GroundOverlay` takes `LatLngBounds` and **cannot rotate at
 * all**, while Android's takes a `bearing`. **Leave the bearing at 0.** If some future re-survey
 * ever does show a real rotation, pre-rotate the PNG in web's `scripts/build-plan-overlay.js` and
 * keep both platforms bounds-only.
 */
object LotPlanGeoref {

    /**
     * Where that anchor falls in the plan image. **Not (0.5, 0.5)** — the drawing sits off-centre
     * because the title block, compass and legend occupy the lower right, so the estate's centre in
     * image space is the midpoint of [ESTATE_CROP]. Anchoring the sheet centre instead would shift
     * everything by ~20 m.
     */
    const val ANCHOR_X: Double = 0.51875
    const val ANCHOR_Y: Double = 0.4687

    /**
     * The residual correction from the ground-control fit, in metres.
     *
     * **This is small — a few metres — and that is the point.** It previously read `38 / 48` on web,
     * which was an attempt to nudge a plan that was actually ~187 m away and could never have
     * worked. Re-aligning is an edit to these two numbers; **but if a correction ever needs to be
     * large again, that is a signal the ANCHOR is wrong, not the offset.** Do not grow this to
     * absorb a hundred metres — that is the exact mistake it replaced.
     */
    const val OFFSET_EAST_M: Double = -3.5
    const val OFFSET_NORTH_M: Double = -2.6

    /**
     * Linear scale of the rendered sheet, from the ground-control road fit.
     *
     * The extractor's own `pxPerSqm` control over 16 hand-read area labels gives 6.1725, which is
     * 4.8 % smaller. That figure is a proxy and is kept only as a sanity bound — the two must stay
     * within ~10 % of each other or one of them is badly wrong.
     */
    const val SCALE_PX_PER_M: Double = 6.4686

    /** The rendered sheet, matching `lots.json`'s `planWidth`/`planHeight` at `renderScale: 3`. */
    const val SHEET_WIDTH_PX: Double = 3573.0
    const val SHEET_HEIGHT_PX: Double = 2526.0

    /**
     * The estate's own extent within the sheet, read off a gridded render.
     *
     * Everything outside this is drawing furniture — title block, compass, legend, margins — which
     * must not be laid on the map, or the title block ends up floating over a neighbouring
     * barangay. `drawable-nodpi/lot_plan_estate.png` is the sheet already cropped to exactly this
     * rectangle, so the two must agree or the overlay lands skewed.
     */
    const val CROP_X0: Double = 0.1676
    const val CROP_Y0: Double = 0.0079
    const val CROP_X1: Double = 0.8699
    const val CROP_Y1: Double = 0.9295

    /** Metres per degree of latitude. Spherical-Earth constant; good to ~0.1 % at this latitude. */
    const val METRES_PER_DEGREE_LAT: Double = 111_320.0

    /** Metres per degree of longitude at a given latitude. */
    fun metresPerDegreeLng(lat: Double): Double =
        METRES_PER_DEGREE_LAT * cos(Math.toRadians(lat))

    /**
     * The whole sheet's footprint on the ground — **computed, never typed**.
     *
     * Lot shapes are normalised against the **sheet**, so this (not the cropped view) is what
     * [toLatLng] projects against. Deriving it in code removes a whole class of error: the bounds
     * cannot disagree with the anchor, the offset, the scale or the sheet size, because they no
     * longer exist independently of them.
     */
    val sheetBounds: LotPlanBounds by lazy {
        val anchorLat = MapDefaults.LATITUDE
        val anchorLng = MapDefaults.LONGITUDE
        val mLng = metresPerDegreeLng(anchorLat)

        val lat = anchorLat + OFFSET_NORTH_M / METRES_PER_DEGREE_LAT
        val lng = anchorLng + OFFSET_EAST_M / mLng

        val widthM = SHEET_WIDTH_PX / SCALE_PX_PER_M
        val heightM = SHEET_HEIGHT_PX / SCALE_PX_PER_M

        val west = lng - ANCHOR_X * (widthM / mLng)
        val north = lat + ANCHOR_Y * (heightM / METRES_PER_DEGREE_LAT)
        LotPlanBounds(
            north = north,
            south = north - heightM / METRES_PER_DEGREE_LAT,
            west = west,
            east = west + widthM / mLng
        )
    }

    /** The bounds the estate overlay image is drawn at — a derived view of [sheetBounds]. */
    val estateBounds: LotPlanBounds by lazy {
        cropBounds(sheetBounds, CROP_X0, CROP_Y0, CROP_X1, CROP_Y1)
    }

    /**
     * The ground footprint of a normalised sub-rectangle of the sheet.
     *
     * One georeference, one place to correct it — the cropped image's bounds are derived rather
     * than a second set of hand-tuned numbers.
     */
    fun cropBounds(
        bounds: LotPlanBounds,
        x0: Double,
        y0: Double,
        x1: Double,
        y1: Double
    ): LotPlanBounds {
        val latSpan = bounds.north - bounds.south
        val lngSpan = bounds.east - bounds.west
        return LotPlanBounds(
            // y grows DOWNWARD in image space and latitude grows NORTHWARD, so y0 is the north edge.
            north = bounds.north - y0 * latSpan,
            south = bounds.north - y1 * latSpan,
            west = bounds.west + x0 * lngSpan,
            east = bounds.west + x1 * lngSpan
        )
    }
}

/**
 * A ground footprint, and a point on the ground.
 *
 * **Deliberately plain data classes rather than `LatLngBounds`/`LatLng`.** Those are Play Services
 * types, and a module that returns them is not reachable from a plain JVM unit test — which is the
 * entire reason [MapDefaults] was moved into `util/` in the first place (a `private val` inside a
 * Compose screen is untestable, and that is how a Manila-centred default went unnoticed). Every
 * calculation here stays pure; the Play Services bridges below are one-liners with no logic in
 * them, called only from Compose.
 */
data class LotPlanBounds(
    val north: Double,
    val south: Double,
    val west: Double,
    val east: Double
)

/** A projected point. See [LotPlanBounds] for why this is not a `LatLng`. */
data class GroundPoint(val latitude: Double, val longitude: Double)

/**
 * Project a normalised plan point onto the ground.
 *
 * **The clickable polygons are never drawn from the image.** They are the same normalised `lots/`
 * shapes the flat [com.example.philview_mobile.ui.screens.SitePlanView] uses, projected here — so
 * picture and geometry are independent representations of one dataset and move together if the
 * overlay is ever nudged. Lot shapes are normalised against the **sheet**, so that — not the
 * cropped estate view — is the default.
 */
fun toGroundPoint(point: LotPoint, bounds: LotPlanBounds = LotPlanGeoref.sheetBounds): GroundPoint {
    val lat = bounds.north - point.y * (bounds.north - bounds.south)
    val lng = bounds.west + point.x * (bounds.east - bounds.west)
    return GroundPoint(lat, lng)
}

/** Every vertex of a lot, projected. Empty when the shape is not renderable (fewer than 3 points). */
fun LotShape.toGroundPath(bounds: LotPlanBounds = LotPlanGeoref.sheetBounds): List<GroundPoint> =
    if (points.size < 3) emptyList() else points.map { toGroundPoint(it, bounds) }

// --- Play Services bridges. No logic; never called from a JVM test. ---

fun GroundPoint.toLatLng(): LatLng = LatLng(latitude, longitude)

fun LotPlanBounds.toLatLngBounds(): LatLngBounds =
    LatLngBounds(LatLng(south, west), LatLng(north, east))
