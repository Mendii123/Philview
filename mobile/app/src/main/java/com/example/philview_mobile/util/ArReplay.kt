package com.example.philview_mobile.util

import com.example.philview_mobile.domain.editor.model.FurnitureCatalogItem
import com.example.philview_mobile.domain.editor.model.FurniturePlacement
import com.example.philview_mobile.domain.editor.model.Transform3D
import com.example.philview_mobile.domain.editor.model.Vec3

/** Where one furniture item ends up in AR space, in Filament's right-handed coordinates. */
data class ArPlacementTransform(
    /** The model node's position: its PIVOT, placed so that its lowest point lands on [bottomY]. */
    val position: Vec3,
    val rotationYDeg: Float,
    /** The model node's uniform scale: the placement's own, since the GLB is already in metres. */
    val scale: Float,
    /** Where the model's base sits, in the property node's frame. Logged by AR replay. */
    val bottomY: Float
)

/**
 * The furniture model's own bounding box, as `ModelNode.getBoundingBox()` reports it before any
 * scaling: centre and half extent on Y, and the largest half extent on any axis, which is only
 * read to tell an empty box (no geometry) from a real one.
 */
data class FurnitureModelBox(val centerY: Float, val halfExtentY: Float, val maxHalfExtent: Float)

/**
 * Converts one furniture placement from the editor's Unity space into AR/Filament space.
 *
 * GLTFast negates the X axis when importing glTF into Unity, so replay mirrors X back and
 * negates Y rotation (reversing handedness flips rotation direction). Z is unchanged.
 *
 * B82: the saved position is in the FLOOR FILE's own frame (X mirrored), so it is already right
 * for a `floor_N` view, where the property node IS that file. For the whole view pass
 * [frameOffset], the offset from the floor file's frame to the whole-property file's
 * (`LayoutFrame.kt` `resolveWholeViewFrameOffset`). It is added AFTER X is un-mirrored. There is
 * deliberately no elevation parameter any more: the floor files carry their storey height inside
 * them, and adding `levelIndex * 3.2` on top counted it twice.
 *
 * B82 also seats the model on its BASE, as Unity does, rather than on its pivot: with
 * [furnitureBox], the pivot is lowered or raised so the lowest point of the model lands on
 * [ArPlacementTransform.bottomY]. The lift is `scale * (centre - halfExtent)`.
 * Without a box, or with an empty one, the pivot is seated as before.
 *
 * The model is drawn at its OWN size times the placement scale, as Unity and the web preview
 * (`interiorLayoutPreview.ts` `toArSpaceTransform`) draw it. It used to be stretched to the
 * catalog item's largest dimension, but Android's catalog dimensions are per-category guesses
 * (`PropertyEditorRepository.toFurnitureCatalogItem`), so a 1.1 m dresser rendered at the 2.0 m
 * "cabinet" guess and pushed through the wall it was placed against.
 *
 * Deliberately narrow, and asserted by [ArReplayTest]: only rotation Y and only the X component
 * of scale are read. No editor writes tilt or non-uniform scale today — Unity assigns and reads
 * back only rotationEulerDeg.y and writes scale (1,1,1); the native editor uses .copy(y = ...)
 * and Vec3(s, s, s). If that ever changes, the tests fail rather than AR silently flattening it.
 */
fun resolveArPlacementTransform(
    localTransform: Transform3D,
    catalogItem: FurnitureCatalogItem,
    frameOffset: Vec3 = Vec3(0f, 0f, 0f),
    planeEpsilonMeters: Float = 0f,
    furnitureBox: FurnitureModelBox? = null
): ArPlacementTransform {
    val scale = localTransform.scale.x
        .takeIf { it.isFinite() && it > 0f }
        ?: 1f

    val unityPosition = localTransform.position
    // Unity puts the model's base at the saved y plus the catalog's contact offset, clamped at 0.
    val bottomY = unityPosition.y + frameOffset.y + planeEpsilonMeters +
        catalogItem.floorContactOffsetY.coerceAtLeast(0f)
    val baseBelowPivot = furnitureBox
        ?.takeIf { it.maxHalfExtent.isFinite() && it.maxHalfExtent > 0f }
        ?.let { box -> scale * (box.centerY - box.halfExtentY) }
        ?: 0f
    return ArPlacementTransform(
        position = Vec3(
            x = -unityPosition.x + frameOffset.x,
            y = bottomY - baseBelowPivot,
            z = unityPosition.z + frameOffset.z
        ),
        rotationYDeg = -localTransform.rotationEulerDeg.y,
        scale = scale,
        bottomY = bottomY
    )
}

/** One placement that AR can actually render, paired with the catalog entry it resolved to. */
data class ResolvedArPlacement(
    val placement: FurniturePlacement,
    val catalogItem: FurnitureCatalogItem
)

/**
 * What AR replay can and cannot render for a set of placements.
 *
 * [unresolvedCount] exists because dropping these silently was B35: the customer saw fewer items
 * than they placed with no explanation, and the Director-facing summary — which counts unresolved
 * items as "Unknown item" — disagreed with what AR rendered. [totalCount] is the number the
 * customer actually placed, and must match the summary's count.
 */
data class ArReplayPlan(
    val resolved: List<ResolvedArPlacement>,
    val unresolvedCount: Int
) {
    val totalCount: Int get() = resolved.size + unresolvedCount
}

/**
 * Splits [placements] into the ones AR can render and a count of the ones it cannot.
 *
 * A placement is unresolvable when its furniture is missing from [catalogItems] — the catalog
 * entry was deleted, failed to load, or was filtered out by the editor's own modelUri guard.
 */
fun planArReplay(
    placements: List<FurniturePlacement>,
    catalogItems: Map<String, FurnitureCatalogItem>
): ArReplayPlan {
    val resolved = mutableListOf<ResolvedArPlacement>()
    var unresolvedCount = 0
    placements.forEach { placement ->
        val catalogItem = catalogItems[placement.furnitureId]
        if (catalogItem == null) {
            unresolvedCount++
        } else {
            resolved += ResolvedArPlacement(placement = placement, catalogItem = catalogItem)
        }
    }
    return ArReplayPlan(resolved = resolved, unresolvedCount = unresolvedCount)
}

/**
 * Where a placed property model must sit so its footprint stays centred on the AR anchor
 * *after* the customer has rotated it (C34).
 *
 * WHY THIS IS NOT JUST `-center`. `ArViewerScreen` centres a model by offsetting the node's
 * position by the negated, scaled bounds centre. That works while the node is unrotated. The
 * moment a rotation is applied about Y, the node's own origin — not the model's centre — is the
 * pivot, so a fixed offset makes the building **swing around the anchor in an arc** instead of
 * spinning where it stands. Every degree of rotation moves it further from where the customer
 * put it, which is the opposite of the control they asked for.
 *
 * The offset therefore has to be rotated with the model: place the node at `-R(theta) * centre`
 * so the rotated centre lands back on the origin.
 *
 * Y is untouched on purpose — a rotation about the vertical axis cannot change how high the
 * model sits, and recomputing it would risk drifting the model off the plane it is resting on.
 *
 * @param centerX scaled bounds centre on X (i.e. already multiplied by the node's scale)
 * @param centerZ scaled bounds centre on Z
 * @param rotationYDeg clockwise-positive rotation the customer has dialled in
 */
fun resolveRotatedPlaneOffset(
    centerX: Float,
    centerZ: Float,
    rotationYDeg: Float
): Pair<Float, Float> {
    val radians = Math.toRadians(rotationYDeg.toDouble())
    val cos = kotlin.math.cos(radians).toFloat()
    val sin = kotlin.math.sin(radians).toFloat()
    val rotatedX = centerX * cos + centerZ * sin
    val rotatedZ = -centerX * sin + centerZ * cos
    return Pair(-rotatedX, -rotatedZ)
}

/**
 * Normalises a rotation into `[0, 360)` so repeated taps cannot drift the value into
 * ever-growing magnitudes. Kotlin's `%` keeps the sign of the dividend, so a
 * counter-clockwise tap past zero would otherwise leave a negative angle that reads
 * oddly anywhere it is displayed or logged.
 */
fun normalizeRotationDegrees(degrees: Float): Float {
    val wrapped = degrees % 360f
    return if (wrapped < 0f) wrapped + 360f else wrapped
}
