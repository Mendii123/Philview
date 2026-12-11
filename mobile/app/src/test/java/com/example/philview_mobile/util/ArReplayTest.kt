package com.example.philview_mobile.util

import com.example.philview_mobile.domain.editor.model.FloorLayoutDocument
import com.example.philview_mobile.domain.editor.model.FurnitureCatalogItem
import com.example.philview_mobile.domain.editor.model.FurniturePlacement
import com.example.philview_mobile.domain.editor.model.PropertyLayoutDocument
import com.example.philview_mobile.domain.editor.model.Transform3D
import com.example.philview_mobile.domain.editor.model.Vec3
import org.junit.Assert.assertEquals
import org.junit.Test

/**
 * Covers the AR replay half of the customization flow: the Unity -> Filament coordinate
 * transform (Q15), the whole-view frame offset and base seating (B82), and the
 * catalog-resolution step that used to drop furniture silently (B35).
 */
class ArReplayTest {

    private fun catalogItem(
        furnitureId: String = "sofa",
        name: String = "Sofa",
        widthMeters: Float = 2.0f,
        depthMeters: Float = 0.9f,
        heightMeters: Float = 0.8f
    ) = FurnitureCatalogItem(
        furnitureId = furnitureId,
        name = name,
        category = "Sofa",
        modelUri = "https://example.com/$furnitureId.glb",
        footprintWidthMeters = widthMeters,
        footprintDepthMeters = depthMeters,
        heightMeters = heightMeters
    )

    private fun transform(
        position: Vec3 = Vec3(0f, 0f, 0f),
        rotationEulerDeg: Vec3 = Vec3(0f, 0f, 0f),
        scale: Vec3 = Vec3(1f, 1f, 1f)
    ) = Transform3D(position = position, rotationEulerDeg = rotationEulerDeg, scale = scale)

    private fun placement(
        placementId: String = "p1",
        furnitureId: String = "sofa",
        floorId: String = "floor_1",
        localTransform: Transform3D = transform()
    ) = FurniturePlacement(
        placementId = placementId,
        furnitureId = furnitureId,
        floorId = floorId,
        localTransform = localTransform,
        createdAtEpochMs = 0L,
        updatedAtEpochMs = 0L
    )

    // --- Q15: the Unity -> AR coordinate transform ---

    @Test
    fun `mirrors the X axis because GLTFast negates X when importing into Unity`() {
        val result = resolveArPlacementTransform(
            localTransform = transform(position = Vec3(1.5f, 0f, 0f)),
            catalogItem = catalogItem()
        )

        assertEquals(-1.5f, result.position.x, 1e-5f)
    }

    @Test
    fun `preserves the Z axis unchanged`() {
        val result = resolveArPlacementTransform(
            localTransform = transform(position = Vec3(0f, 0f, 2.25f)),
            catalogItem = catalogItem()
        )

        assertEquals(2.25f, result.position.z, 1e-5f)
    }

    @Test
    fun `negates Y rotation because reversing handedness flips rotation direction`() {
        val result = resolveArPlacementTransform(
            localTransform = transform(rotationEulerDeg = Vec3(0f, 90f, 0f)),
            catalogItem = catalogItem()
        )

        assertEquals(-90f, result.rotationYDeg, 1e-5f)
    }

    // --- B82: the whole view uses the floor-file -> whole.glb frame offset, never an elevation ---

    /**
     * B82's whole-view half. The saved y is already a height in the floor file's own frame, and the
     * floor files are cumulative cuts that carry their storey height inside them, so adding
     * `levelIndex * 3.2` on top counted the storey twice: Le Top House's floor_3 stool rendered at
     * 6.4 + 8.29, above the roof. The offset between the two files' frames is all that is added.
     */
    @Test
    fun `the whole view adds the frame offset and never a floor elevation`() {
        // Le Top House floor_3 stool after conversion; floor_3.glb and whole.glb share one frame.
        val result = resolveArPlacementTransform(
            localTransform = transform(position = Vec3(-6.0f, 7.080999f, 3.25f)),
            catalogItem = catalogItem(),
            frameOffset = Vec3(0f, 0f, 0f),
            planeEpsilonMeters = 0.01f
        )

        assertEquals(7.090999f, result.bottomY, 1e-5f)
        assertEquals(7.090999f, result.position.y, 1e-5f)
    }

    @Test
    fun `a frame offset shifts all three axes`() {
        val result = resolveArPlacementTransform(
            localTransform = transform(position = Vec3(0f, 0.65f, -0.75f)),
            catalogItem = catalogItem(),
            frameOffset = Vec3(-2.069f, -0.2f, -2.530f)
        )

        assertEquals(-2.069f, result.position.x, 1e-5f)
        assertEquals(0.45f, result.position.y, 1e-5f)
        assertEquals(-3.28f, result.position.z, 1e-5f)
    }

    @Test
    fun `un-mirrors X before adding the offset`() {
        // x_W = -x_U + t.x. Adding the offset first and then negating would give 1.798.
        val result = resolveArPlacementTransform(
            localTransform = transform(position = Vec3(-1.5f, 0f, 0f)),
            catalogItem = catalogItem(),
            frameOffset = Vec3(-0.298f, 0f, 0f)
        )

        assertEquals(1.202f, result.position.x, 1e-5f)
    }

    @Test
    fun `keeps Y in the floor file's frame when replaying a single floor`() {
        val result = resolveArPlacementTransform(
            localTransform = transform(position = Vec3(0f, 0.5f, 0f)),
            catalogItem = catalogItem()
        )

        assertEquals(0.5f, result.position.y, 1e-5f)
    }

    // --- B82: furniture is seated on its base, not on its pivot ---

    /**
     * Unity puts a furniture model's lowest point on the saved y (BeginFurnitureVisualLoad). AR used
     * to put the model's PIVOT there, so any item whose pivot sits mid-height (the cabin chair's is
     * 0.5157 above its base) sank into the floor by that much. The seat is computed in the parent's
     * space, at the model's own size times the placement scale.
     */
    @Test
    fun `seats a mid-pivot model on its base`() {
        // Cabin chair box: centre.y -0.0569, halfExtent.y 0.4588, the largest half extent.
        val chair = catalogItem(widthMeters = 1.0f, depthMeters = 0.5f, heightMeters = 0.5f)
        val result = resolveArPlacementTransform(
            localTransform = transform(position = Vec3(-7.75f, 7.081001f, 4.25f)),
            catalogItem = chair,
            planeEpsilonMeters = 0.01f,
            furnitureBox = FurnitureModelBox(centerY = -0.0569f, halfExtentY = 0.4588f, maxHalfExtent = 0.4588f)
        )

        assertEquals(7.091001f, result.bottomY, 1e-5f)
        assertEquals(7.091001f + 0.5157f, result.position.y, 1e-4f)
    }

    @Test
    fun `lowers a model whose base sits above its pivot`() {
        // The desk's lowest point is 0.0003 above its pivot.
        val result = resolveArPlacementTransform(
            localTransform = transform(position = Vec3(0f, 1f, 0f)),
            catalogItem = catalogItem(widthMeters = 2.0f, depthMeters = 1.0f, heightMeters = 1.0f),
            furnitureBox = FurnitureModelBox(centerY = 0.5003f, halfExtentY = 0.5f, maxHalfExtent = 1.0f)
        )

        assertEquals(1f - 0.0003f, result.position.y, 1e-6f)
    }

    @Test
    fun `leaves a model whose base is at its pivot exactly where it was`() {
        val result = resolveArPlacementTransform(
            localTransform = transform(position = Vec3(0f, 1f, 0f)),
            catalogItem = catalogItem(),
            furnitureBox = FurnitureModelBox(centerY = 0.4f, halfExtentY = 0.4f, maxHalfExtent = 0.9f)
        )

        assertEquals(1f, result.position.y, 1e-6f)
    }

    @Test
    fun `the seating follows the placement scale, because the model is drawn at it`() {
        val box = FurnitureModelBox(centerY = 0f, halfExtentY = 0.5f, maxHalfExtent = 0.5f)
        val unit = catalogItem(widthMeters = 1f, depthMeters = 1f, heightMeters = 1f)
        val single = resolveArPlacementTransform(transform(), unit, furnitureBox = box)
        val double = resolveArPlacementTransform(transform(scale = Vec3(2f, 2f, 2f)), unit, furnitureBox = box)

        assertEquals(0.5f, single.position.y, 1e-6f)
        assertEquals(1.0f, double.position.y, 1e-6f)
    }

    @Test
    fun `adds the catalog floor contact offset to the base, as Unity does`() {
        val raised = catalogItem().copy(floorContactOffsetY = 0.02f)
        val negative = catalogItem().copy(floorContactOffsetY = -0.5f)
        val at = transform(position = Vec3(0f, 1f, 0f))

        assertEquals(1.02f, resolveArPlacementTransform(at, raised).bottomY, 1e-6f)
        // Unity clamps it at zero; a negative offset must not sink the item.
        assertEquals(1.0f, resolveArPlacementTransform(at, negative).bottomY, 1e-6f)
    }

    @Test
    fun `an empty model box falls back to seating the pivot`() {
        val result = resolveArPlacementTransform(
            localTransform = transform(position = Vec3(0f, 1f, 0f)),
            catalogItem = catalogItem(),
            furnitureBox = FurnitureModelBox(centerY = 0.3f, halfExtentY = 0f, maxHalfExtent = 0f)
        )

        assertEquals(1f, result.position.y, 1e-6f)
    }

    @Test
    fun `lifts the model by the plane epsilon to avoid z-fighting with the floor`() {
        val result = resolveArPlacementTransform(
            localTransform = transform(position = Vec3(0f, 0f, 0f)),
            catalogItem = catalogItem(),
            planeEpsilonMeters = 0.01f
        )

        assertEquals(0.01f, result.position.y, 1e-5f)
    }

    /**
     * Android's catalog dimensions are per-category GUESSES (`toFurnitureCatalogItem`: every
     * "cabinet" is 1.4 x 0.55 x 2.0), not the item's size. AR used to stretch each model until its
     * largest side matched that guess, so the 1.1 m Bachelor Dresser rendered at 2.0 m (x1.82) and
     * poked through the wall it stood beside, while Unity and the web preview drew the GLB at its own
     * size. The GLBs carry real metres, so AR now draws them at their own size times the placement scale.
     */
    @Test
    fun `draws the model at its own size, not at the catalog's guessed size`() {
        val cabinetGuess = catalogItem(widthMeters = 1.4f, depthMeters = 0.55f, heightMeters = 2.0f)
        // Bachelor Dresser's own box: centre.y -0.0115, halfExtent.y 0.46075, largest half extent 0.55.
        val result = resolveArPlacementTransform(
            localTransform = transform(position = Vec3(3.25f, 0.187f, -4.5f)),
            catalogItem = cabinetGuess,
            furnitureBox = FurnitureModelBox(centerY = -0.0115f, halfExtentY = 0.46075f, maxHalfExtent = 0.55f)
        )

        assertEquals(1.0f, result.scale, 1e-6f)
        assertEquals(0.187f + 0.47225f, result.position.y, 1e-5f)
    }

    @Test
    fun `draws the model at the stored placement scale`() {
        val result = resolveArPlacementTransform(
            localTransform = transform(scale = Vec3(1.5f, 1.5f, 1.5f)),
            catalogItem = catalogItem(widthMeters = 2.0f, depthMeters = 0.9f, heightMeters = 0.8f)
        )

        assertEquals(1.5f, result.scale, 1e-6f)
    }

    @Test
    fun `a zero catalog size does not change the model's size`() {
        val result = resolveArPlacementTransform(
            localTransform = transform(),
            catalogItem = catalogItem(widthMeters = 0f, depthMeters = 0f, heightMeters = 0f)
        )

        assertEquals(1.0f, result.scale, 1e-6f)
    }

    @Test
    fun `falls back to scale one when the stored scale is not positive`() {
        val result = resolveArPlacementTransform(
            localTransform = transform(scale = Vec3(0f, 0f, 0f)),
            catalogItem = catalogItem(widthMeters = 2.0f, depthMeters = 0.9f, heightMeters = 0.8f)
        )

        assertEquals(1.0f, result.scale, 1e-6f)
    }

    @Test
    fun `falls back to scale one when the stored scale is not finite`() {
        val result = resolveArPlacementTransform(
            localTransform = transform(scale = Vec3(Float.NaN, Float.NaN, Float.NaN)),
            catalogItem = catalogItem(widthMeters = 2.0f, depthMeters = 0.9f, heightMeters = 0.8f)
        )

        assertEquals(1.0f, result.scale, 1e-6f)
    }

    /**
     * Documents a deliberate narrowing. No editor writes tilt today: Unity only ever assigns
     * rotationEulerDeg.y and reads back only .y, and the native editor uses .copy(y = ...).
     * If an editor ever starts producing tilt, this test fails and forces the decision rather
     * than letting AR silently render it flat.
     */
    @Test
    fun `drops rotation X and Z, which no editor currently produces`() {
        val result = resolveArPlacementTransform(
            localTransform = transform(rotationEulerDeg = Vec3(45f, 10f, 30f)),
            catalogItem = catalogItem()
        )

        assertEquals(-10f, result.rotationYDeg, 1e-5f)
    }

    /**
     * Same deliberate narrowing for scale: Unity writes (1,1,1) and the native editor writes
     * Vec3(s, s, s), so only X is ever read back. A future non-uniform scale gizmo trips this.
     */
    @Test
    fun `uses only the X component of a non-uniform scale`() {
        val result = resolveArPlacementTransform(
            localTransform = transform(scale = Vec3(2f, 5f, 9f)),
            catalogItem = catalogItem(widthMeters = 1.0f, depthMeters = 1.0f, heightMeters = 1.0f)
        )

        assertEquals(2.0f, result.scale, 1e-6f)
    }

    // --- B35: catalog resolution must not drop furniture silently ---

    @Test
    fun `resolves placements whose furniture is present in the catalog`() {
        val plan = planArReplay(
            placements = listOf(placement(placementId = "p1", furnitureId = "sofa")),
            catalogItems = mapOf("sofa" to catalogItem(furnitureId = "sofa"))
        )

        assertEquals(1, plan.resolved.size)
        assertEquals(0, plan.unresolvedCount)
    }

    @Test
    fun `reports rather than hides placements missing from the catalog`() {
        val plan = planArReplay(
            placements = listOf(
                placement(placementId = "p1", furnitureId = "sofa"),
                placement(placementId = "p2", furnitureId = "deleted-lamp")
            ),
            catalogItems = mapOf("sofa" to catalogItem(furnitureId = "sofa"))
        )

        assertEquals(1, plan.resolved.size)
        assertEquals(1, plan.unresolvedCount)
    }

    @Test
    fun `counts every placement it was given`() {
        val plan = planArReplay(
            placements = listOf(
                placement(placementId = "p1", furnitureId = "sofa"),
                placement(placementId = "p2", furnitureId = "gone-a"),
                placement(placementId = "p3", furnitureId = "gone-b")
            ),
            catalogItems = mapOf("sofa" to catalogItem(furnitureId = "sofa"))
        )

        assertEquals(3, plan.totalCount)
    }

    /**
     * B35's sharp half: a design submitted for Director review could summarise as "3 items"
     * while AR rendered only 2, with neither party able to notice. The two paths must agree
     * on how many items the customer actually placed.
     */
    @Test
    fun `agrees with the director-facing summary on total item count`() {
        val catalog = mapOf("sofa" to catalogItem(furnitureId = "sofa", name = "Sofa"))
        val placements = listOf(
            placement(placementId = "p1", furnitureId = "sofa"),
            placement(placementId = "p2", furnitureId = "deleted-lamp"),
            placement(placementId = "p3", furnitureId = "deleted-desk")
        )
        val layout = PropertyLayoutDocument(
            layoutId = "layout-1",
            propertyId = "prop-1",
            propertyAssetVersion = 1,
            lastActiveFloorId = "floor_1",
            createdAtEpochMs = 0L,
            updatedAtEpochMs = 0L,
            floors = listOf(
                FloorLayoutDocument(floorId = "floor_1", updatedAtEpochMs = 0L, placements = placements)
            )
        )

        val summary = summarizeInteriorLayout(
            layout = layout,
            floorNames = mapOf("floor_1" to "Ground Floor"),
            catalogItems = catalog
        )
        val plan = planArReplay(placements = placements, catalogItems = catalog)

        assertEquals("Ground Floor: Sofa, Unknown item, Unknown item — 3 items", summary)
        assertEquals(3, plan.totalCount)
    }

    // ---- C34: property rotation in AR ----

    /**
     * The whole reason `resolveRotatedPlaneOffset` exists. `alignModelToPlane` centres the model
     * by offsetting the node's position; the node's ORIGIN is the rotation pivot, so leaving that
     * offset fixed makes the building travel in an arc around the anchor as it rotates instead of
     * spinning where it stands. These pin the correction rather than the implementation.
     */
    @Test
    fun `unrotated offset is simply the negated centre`() {
        val (x, z) = resolveRotatedPlaneOffset(centerX = 3f, centerZ = -4f, rotationYDeg = 0f)
        assertEquals(-3f, x, 1e-4f)
        assertEquals(4f, z, 1e-4f)
    }

    @Test
    fun `a quarter turn swaps the axes rather than keeping the old offset`() {
        // If this ever returns (-3, 4) again, the offset is not being rotated and the model
        // will swing around the anchor -- the exact defect C34 was filed for.
        val (x, z) = resolveRotatedPlaneOffset(centerX = 3f, centerZ = 0f, rotationYDeg = 90f)
        assertEquals(0f, x, 1e-4f)
        assertEquals(3f, z, 1e-4f)
    }

    @Test
    fun `a half turn negates the unrotated offset`() {
        // Unrotated this would be (-2, -5); a half turn flips BOTH axes, so (2, 5).
        val (x, z) = resolveRotatedPlaneOffset(centerX = 2f, centerZ = 5f, rotationYDeg = 180f)
        assertEquals(2f, x, 1e-4f)
        assertEquals(5f, z, 1e-4f)
    }

    @Test
    fun `a full turn returns the model to where it started`() {
        val start = resolveRotatedPlaneOffset(centerX = 1.5f, centerZ = -2.5f, rotationYDeg = 0f)
        val full = resolveRotatedPlaneOffset(centerX = 1.5f, centerZ = -2.5f, rotationYDeg = 360f)
        assertEquals(start.first, full.first, 1e-3f)
        assertEquals(start.second, full.second, 1e-3f)
    }

    @Test
    fun `a centred model does not move however far it is rotated`() {
        // A model whose bounds centre is already the origin has nothing to correct, so rotation
        // must be a pure spin. If this drifts, the correction is being applied twice.
        for (angle in listOf(0f, 15f, 90f, 187f, 359f)) {
            val (x, z) = resolveRotatedPlaneOffset(centerX = 0f, centerZ = 0f, rotationYDeg = angle)
            assertEquals(0f, x, 1e-4f)
            assertEquals(0f, z, 1e-4f)
        }
    }

    @Test
    fun `rotation normalises into zero until 360 in both directions`() {
        assertEquals(15f, normalizeRotationDegrees(15f), 1e-4f)
        assertEquals(0f, normalizeRotationDegrees(360f), 1e-4f)
        assertEquals(345f, normalizeRotationDegrees(-15f), 1e-4f)
        assertEquals(15f, normalizeRotationDegrees(375f), 1e-4f)
        // Repeated counter-clockwise taps must not drift into ever-larger negatives.
        assertEquals(270f, normalizeRotationDegrees(-90f), 1e-4f)
    }
}
