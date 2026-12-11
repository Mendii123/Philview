package com.example.philview_mobile.util

import com.example.philview_mobile.domain.editor.model.Transform3D
import com.example.philview_mobile.domain.editor.model.Vec3
import com.example.philview_mobile.model.ArScaleProfile
import java.util.Locale
import kotlin.math.abs
import kotlin.math.roundToInt

/**
 * Life size in AR (Bench, 2026-09-28: "sizes dont match in placement and in actual ar").
 *
 * Both furniture editors draw the floor file and every furniture model at native size -- the
 * GLBs are authored in metres, and all 199 catalog rows' dimensions match their GLB's own box.
 * AR instead fitted the house's LARGEST dimension to its scale profile's `targetMeters`
 * (6.6-9 m) whatever the house really measures, so Le Top House (47 m long) was drawn at 18 %
 * and every furniture item, parented to it, at 18 % too. The furniture was never wrong relative
 * to the house; the whole view was a scale model and nothing said so.
 *
 * `ModelNode.scaleToUnitCube(units)` scales by `units / (2 * maxHalfExtent)`, so rendering at
 * [lifeSizeMeters] is exactly scale 1.
 */

/** The model's largest native dimension, in metres -- the size at which it renders 1:1. */
fun lifeSizeMeters(maxHalfExtent: Float): Float? =
    (2f * maxHalfExtent).takeIf { it.isFinite() && it > 0f }

/**
 * The size AR renders the model at. Life size deliberately ignores the profile's slider range:
 * every house measures far past `maxMeters`, so clamping would make 1:1 unreachable.
 */
fun resolveArModelSizeMeters(
    requestedMeters: Float,
    profile: ArScaleProfile,
    lifeSizeMeters: Float?,
    lifeSize: Boolean
): Float =
    if (lifeSize && lifeSizeMeters != null) lifeSizeMeters
    else requestedMeters.coerceIn(profile.minMeters, profile.maxMeters)

/**
 * A floor view is the interior the customer furnished, so it opens at life size and the
 * furniture matches the editor. The whole house opens as a scale model: it is the overview, and
 * at 1:1 most houses are far bigger than any room the customer is standing in.
 *
 * **Only for the view AR OPENS on** (QA #15, Bench 2026-10-01). Once a property is showing, the
 * mode is the customer's: switching Whole Property <-> a floor keeps Scale model as Scale model and
 * Life size as Life size. Re-applying this on every switch was one of the three things that made
 * the model jump size when the view mode changed.
 */
fun defaultLifeSize(variantKey: String): Boolean = variantKey.startsWith("floor_")

/**
 * ONE size profile per property (QA #15): the whole view's, else the first view's. Its target is the
 * size AR opens a scale model at and its range is the slider's, whichever view is showing -- so the
 * Range line no longer jumps on a view switch. Web still stores a profile per view
 * (`arModels[key].scaleProfile`, a floor's target at 0.82x the whole's); those stay in Firestore
 * untouched, AR just stops switching between them. Null when the property has no views at all.
 */
fun propertyArScaleProfile(profilesByVariant: Map<String, ArScaleProfile>): ArScaleProfile? =
    profilesByVariant["whole"] ?: profilesByVariant.values.firstOrNull()

/**
 * [profile] with its slider range widened just enough to take in [meters], so a size carried across
 * a view switch ([carryScaleAcrossViewSwitch]) is drawn as carried rather than clamped back into
 * the range -- a clamp there would break the very ratio the carry exists to keep. Unchanged when
 * [meters] is already inside the range or is not a usable size.
 */
fun widenScaleProfileToInclude(profile: ArScaleProfile, meters: Float): ArScaleProfile {
    if (!meters.isFinite() || meters <= 0f) return profile
    if (meters >= profile.minMeters && meters <= profile.maxMeters) return profile
    return profile.copy(
        minMeters = minOf(profile.minMeters, meters),
        maxMeters = maxOf(profile.maxMeters, meters)
    )
}

/**
 * The slider's range while a view is showing: [profile] widened to take in the size that view was
 * CARRIED IN at -- [carriedMeters], null until a view has loaded for the property.
 *
 * **Fixed for as long as the view shows, and deliberately not a function of the slider's own
 * value.** It used to be widened around the live value, so whenever a carried size sat outside the
 * property's range the end of the range WAS the value: every drag step moved that end along with
 * the thumb. The thumb stayed pinned, the "Range:" line rewrote itself mid-drag, the carried size
 * could not be dragged back to, and Material3's `Slider` -- which rebuilds its state whenever
 * `valueRange` changes -- restarted the drag on each step.
 */
fun arSliderScaleProfile(profile: ArScaleProfile, carriedMeters: Float?): ArScaleProfile =
    if (carriedMeters == null) profile else widenScaleProfileToInclude(profile, carriedMeters)

/**
 * The life size of the view a model was last loaded for, kept so the NEXT view can carry its scale
 * (QA #15). Tagged with its property, because a different house is a fresh start rather than a
 * continuation.
 */
data class MeasuredLifeSize(val propertyId: String, val meters: Float)

/**
 * QA #15 (Bench, 2026-10-01: switching View Mode must NOT change the model size). The scale-model
 * size for the view being switched TO that keeps the scale RATIO the customer had on the view being
 * left: `arriving life size x (scaleModelMeters / leaving life size)`. A floor is then drawn exactly
 * as it stands inside the whole house, and switching back returns the same size.
 *
 * Carried whichever mode is showing: at Life size the slider value is the customer's remembered
 * Scale model setting, and carrying it keeps that setting meaning the same thing when they return
 * to it. Life size itself needs nothing carried -- every view renders 1:1 there.
 *
 * [scaleModelMeters] comes back unchanged when no ratio can be formed: nothing measured yet, a
 * different property, or an unusable size on either side.
 */
fun carryScaleAcrossViewSwitch(
    scaleModelMeters: Float,
    leaving: MeasuredLifeSize?,
    arrivingPropertyId: String,
    arrivingLifeSizeMeters: Float?
): Float {
    if (leaving == null || leaving.propertyId != arrivingPropertyId) return scaleModelMeters
    val leavingLife = leaving.meters
    val arrivingLife = arrivingLifeSizeMeters ?: return scaleModelMeters
    val usable = scaleModelMeters.isFinite() && scaleModelMeters > 0f &&
        leavingLife.isFinite() && leavingLife > 0f &&
        arrivingLife.isFinite() && arrivingLife > 0f
    return if (usable) arrivingLife * (scaleModelMeters / leavingLife) else scaleModelMeters
}

/** "1:1" at life size, "1:5.5" for a scale model, "1.5:1" when drawn larger than life. */
fun formatScaleRatio(renderedMeters: Float, lifeSizeMeters: Float?): String? {
    if (lifeSizeMeters == null || !renderedMeters.isFinite() || renderedMeters <= 0f) return null
    val ratio = lifeSizeMeters / renderedMeters
    if (abs(ratio - 1f) < 0.01f) return "1:1"
    return if (ratio > 1f) "1:${formatRatioNumber(ratio)}" else "${formatRatioNumber(1f / ratio)}:1"
}

private fun formatRatioNumber(value: Float): String =
    if (value >= 10f) value.roundToInt().toString()
    else String.format(Locale.US, "%.1f", value).removeSuffix(".0")

/**
 * Where a life-size floor view is seated, in the property node's frame: the middle of the saved
 * furniture, at the floor it stands on. The anchor the customer taps becomes this point.
 *
 * A floor file is a cumulative cut of the building, so storey 3 carries the two below it -- at
 * 1:1 its furniture stood 7 m above the real floor. At a scale model that was a hand's height; at
 * life size it put the room out of reach. X is un-mirrored exactly as [resolveArPlacementTransform]
 * draws the furniture, and the LOWEST item is the floor, so a lamp on a table cannot lift the room.
 */
fun resolveLifeSizeFocus(placements: List<Transform3D>): Vec3? {
    val usable = placements.map { it.position }
        .filter { it.x.isFinite() && it.y.isFinite() && it.z.isFinite() }
    if (usable.isEmpty()) return null
    return Vec3(
        x = -usable.map { it.x }.average().toFloat(),
        y = usable.minOf { it.y },
        z = usable.map { it.z }.average().toFloat()
    )
}

/** One renderable's box in the model's own frame, kept only for its height and footprint. */
data class FloorSlab(val bottomY: Float, val topY: Float, val areaSqm: Float)

/**
 * Where a life-size view meets the real floor when there is no saved furniture to seat it on
 * ([resolveLifeSizeFocus] wins when there is). Bench, 2026-10-20: "life size too high from the
 * ground, like below the floor i see". The view was seated on its LOWEST point, and that is never
 * the floor you walk on: a floor file is a cumulative cut, so Villa Hasen's floor_2 starts at the
 * ground and its room stands 3.85 m up; Le Top House carries parts 1.2 m BELOW ground.
 *
 * The geometry decides instead: slabs (thin, at least 6 m2) are summed by height in 0.1 m steps.
 * `base` is the biggest level within 1.5 m of the lowest -- the ground. The whole view ([storey]
 * null) stands on it. Storey 1 stands on the biggest level up to 1.2 m above the yard (the raised
 * interior floor), storey N on the biggest level near `base + (N - 1) x 3.1 m`. Measured on all six
 * live properties 2026-10-20: each lands within 0.4 m of its floor. Null when nothing qualifies, so
 * the caller keeps the lowest point.
 */
fun resolveLifeSizeFloorY(slabs: List<FloorSlab>, storey: Int?): Float? {
    val levels = slabs
        .filter { it.topY.isFinite() && it.bottomY.isFinite() && it.areaSqm.isFinite() }
        .filter { it.topY - it.bottomY < MAX_SLAB_THICKNESS_METERS && it.areaSqm > MIN_SLAB_AREA_SQM }
        .groupBy { (it.topY * 10f).roundToInt() }
        .mapValues { (_, group) -> group.sumOf { it.areaSqm.toDouble() } }
    if (levels.isEmpty()) return null
    val lowest = levels.keys.min()
    val base = levels.filterKeys { it <= lowest + 15 }.maxBy { it.value }.key
    val chosen = when {
        storey == null -> base
        storey <= 1 -> levels.filterKeys { it in (base + 2)..(base + 12) }.maxByOrNull { it.value }?.key ?: base
        else -> {
            val target = base + (storey - 1) * 31
            levels.filterKeys { it in (target - 3)..(target + 12) }.maxByOrNull { it.value }?.key ?: return null
        }
    }
    return chosen / 10f
}

private const val MAX_SLAB_THICKNESS_METERS = 0.5f
private const val MIN_SLAB_AREA_SQM = 6f
