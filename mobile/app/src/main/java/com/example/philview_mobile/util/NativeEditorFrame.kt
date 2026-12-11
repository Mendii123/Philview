package com.example.philview_mobile.util

import com.example.philview_mobile.domain.editor.model.FurniturePlacement
import com.example.philview_mobile.domain.editor.model.Vec3
import kotlin.math.abs

/*
 * B88: what the native (Filament) fallback editor needs to save in B82's floor-file frame.
 *
 * The native editor renders the floor GLB unmirrored, so internally it works in the file's own
 * glTF frame, while a stored layout holds X the way Unity (GLTFast) mirrors it. Before B88 it saved
 * its own X as-is, so a layout touched by both editors held two mirror-image frames with nothing to
 * tell them apart -- and B82's `floor-file` stamp would have certified that mix. It now converts at
 * its load/save boundary (`PropertyEditorViewModel`) and stays in glTF-x everywhere in between.
 *
 * `FilamentEditorController` and `PropertyEditorViewModel` have no seam a JVM test can reach, hence
 * these helpers.
 */

/**
 * The same placement in the other of the two frames: stored (Unity-mirrored X) <-> native editor
 * (glTF X). Its own inverse, so one function serves the load and the save.
 *
 * Mirroring X also reverses the direction of a rotation about Y -- the same handedness flip AR's
 * `resolveArPlacementTransform` applies. Only Y rotation is converted, on the same deliberate
 * narrowing as AR: neither editor writes tilt.
 */
fun FurniturePlacement.mirroredForNativeEditor(): FurniturePlacement = copy(
    localTransform = localTransform.copy(
        position = localTransform.position.copy(x = -localTransform.position.x),
        rotationEulerDeg = localTransform.rotationEulerDeg.copy(y = -localTransform.rotationEulerDeg.y)
    )
)

/**
 * Where a ray meets the active floor's plane, in FLOOR-LOCAL coordinates: the native editor's
 * fallback when a tap hits no raised surface of the floor model.
 *
 * The plane sits at the floor node's world height, [floorElevationMeters], but a placement is
 * stored relative to that node, so the local height of a hit on it is 0. Before B88 this returned
 * the world elevation into the local field, and an item placed that way on an upper floor floated
 * one whole storey above it. X and Z pass through unchanged because the floor node sits at
 * `(0, elevation, 0)` with no rotation or scale (`FilamentEditorController.loadFloor`).
 *
 * Null when the ray runs parallel to the floor or points away from it.
 */
fun floorLocalPlaneHit(origin: Vec3, direction: Vec3, floorElevationMeters: Float): Vec3? {
    if (abs(direction.y) <= 0.0001f) return null
    val distance = (floorElevationMeters - origin.y) / direction.y
    if (distance < 0f) return null
    return Vec3(origin.x + direction.x * distance, 0f, origin.z + direction.z * distance)
}
