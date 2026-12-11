package com.example.philview_mobile.interaction

import com.example.philview_mobile.domain.editor.model.Bounds3D
import com.example.philview_mobile.domain.editor.model.FloorModel
import com.example.philview_mobile.domain.editor.model.FloorPoint
import com.example.philview_mobile.domain.editor.model.FurnitureCatalogItem
import com.example.philview_mobile.domain.editor.model.FurniturePlacement
import com.example.philview_mobile.domain.editor.model.Polygon2D
import com.example.philview_mobile.domain.editor.model.ScaleRange
import com.example.philview_mobile.domain.editor.model.Transform3D
import com.example.philview_mobile.domain.editor.model.Vec3
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Test

class PlacementValidatorTest {

    private val validator = PlacementValidator()
    private val floor = FloorModel(
        floorId = "floor_1",
        floorName = "Ground Floor",
        levelIndex = 0,
        elevationMeters = 0f,
        editorModelUri = "https://example.com/floor.glb",
        renderBounds = Bounds3D(
            min = Vec3(-3f, 0f, -3f),
            max = Vec3(3f, 3f, 3f)
        ),
        editableArea = Polygon2D(
            listOf(
                FloorPoint(-3f, -3f),
                FloorPoint(3f, -3f),
                FloorPoint(3f, 3f),
                FloorPoint(-3f, 3f)
            )
        )
    )
    private val sofa = FurnitureCatalogItem(
        furnitureId = "sofa",
        name = "Sofa",
        category = "living",
        modelUri = "https://example.com/sofa.glb",
        footprintWidthMeters = 2f,
        footprintDepthMeters = 1f,
        heightMeters = 1f,
        scaleRange = ScaleRange()
    )

    @Test
    fun `validate accepts placement inside active floor`() {
        val result = validator.validate(
            floor = floor,
            candidateTransform = Transform3D(position = Vec3(0f, 0f, 0f)),
            candidateCatalogItem = sofa,
            siblingPlacements = emptyList(),
            catalogById = mapOf(sofa.furnitureId to sofa)
        )

        assertTrue(result.isValid)
    }

    @Test
    fun `validate rejects placement outside floor bounds`() {
        val result = validator.validate(
            floor = floor,
            candidateTransform = Transform3D(position = Vec3(2.6f, 0f, 0f)),
            candidateCatalogItem = sofa,
            siblingPlacements = emptyList(),
            catalogById = mapOf(sofa.furnitureId to sofa)
        )

        assertFalse(result.isValid)
    }

    @Test
    fun `validate rejects overlap with sibling placement`() {
        val sibling = FurniturePlacement(
            placementId = "existing",
            furnitureId = sofa.furnitureId,
            floorId = floor.floorId,
            localTransform = Transform3D(position = Vec3(0f, 0f, 0f)),
            createdAtEpochMs = 1L,
            updatedAtEpochMs = 1L
        )

        val result = validator.validate(
            floor = floor,
            candidateTransform = Transform3D(position = Vec3(0.5f, 0f, 0f)),
            candidateCatalogItem = sofa,
            siblingPlacements = listOf(sibling),
            catalogById = mapOf(sofa.furnitureId to sofa)
        )

        assertFalse(result.isValid)
    }

    @Test
    fun `validate rejects overlap with runtime blocked area`() {
        val result = validator.validate(
            floor = floor,
            candidateTransform = Transform3D(position = Vec3(0f, 0f, 0f)),
            candidateCatalogItem = sofa,
            siblingPlacements = emptyList(),
            catalogById = mapOf(sofa.furnitureId to sofa),
            runtimeBlockedAreas = listOf(
                Polygon2D(
                    listOf(
                        FloorPoint(-0.6f, -0.6f),
                        FloorPoint(0.6f, -0.6f),
                        FloorPoint(0.6f, 0.6f),
                        FloorPoint(-0.6f, 0.6f)
                    )
                )
            )
        )

        assertFalse(result.isValid)
    }

    @Test
    fun `resolve drag transform stops before blocked area`() {
        val resolved = validator.resolveDragTransform(
            floor = floor,
            startTransform = Transform3D(position = Vec3(-1.5f, 0f, 0f)),
            targetTransform = Transform3D(position = Vec3(1.5f, 0f, 0f)),
            candidateCatalogItem = sofa,
            siblingPlacements = emptyList(),
            catalogById = mapOf(sofa.furnitureId to sofa),
            runtimeBlockedAreas = listOf(
                Polygon2D(
                    listOf(
                        FloorPoint(-0.2f, -1f),
                        FloorPoint(0.2f, -1f),
                        FloorPoint(0.2f, 1f),
                        FloorPoint(-0.2f, 1f)
                    )
                )
            )
        )

        assertEquals(-1.3f, resolved.position.x, 0.001f)
        assertEquals(0f, resolved.position.z, 0.001f)
    }

    @Test
    fun `validate allows overlap in xz when height ranges do not overlap`() {
        val sibling = FurniturePlacement(
            placementId = "loft_item",
            furnitureId = sofa.furnitureId,
            floorId = floor.floorId,
            localTransform = Transform3D(position = Vec3(0f, 1.8f, 0f)),
            createdAtEpochMs = 1L,
            updatedAtEpochMs = 1L
        )

        val result = validator.validate(
            floor = floor,
            candidateTransform = Transform3D(position = Vec3(0f, 0f, 0f)),
            candidateCatalogItem = sofa,
            siblingPlacements = listOf(sibling),
            catalogById = mapOf(sofa.furnitureId to sofa)
        )

        assertTrue(result.isValid)
    }

    @Test
    fun `validate uses runtime collision profiles for asymmetric models`() {
        val sibling = FurniturePlacement(
            placementId = "asymmetric",
            furnitureId = sofa.furnitureId,
            floorId = floor.floorId,
            localTransform = Transform3D(position = Vec3(0f, 0f, 0f)),
            createdAtEpochMs = 1L,
            updatedAtEpochMs = 1L
        )
        val asymmetricProfile = CollisionProfile(
            localFootprint = Polygon2D(
                listOf(
                    FloorPoint(0f, -0.4f),
                    FloorPoint(1.4f, -0.4f),
                    FloorPoint(1.4f, 0.4f),
                    FloorPoint(0f, 0.4f)
                )
            ),
            bottomOffsetY = 0f,
            topOffsetY = 1f
        )

        val result = validator.validate(
            floor = floor,
            candidateTransform = Transform3D(position = Vec3(1.1f, 0f, 0f)),
            candidateCatalogItem = sofa,
            siblingPlacements = listOf(sibling),
            catalogById = mapOf(sofa.furnitureId to sofa),
            candidateCollisionProfile = asymmetricProfile,
            siblingCollisionProfiles = mapOf(sibling.placementId to asymmetricProfile)
        )

        assertFalse(result.isValid)
    }

    @Test
    fun `find nearest valid transform returns nearby open slot`() {
        val sibling = FurniturePlacement(
            placementId = "existing",
            furnitureId = sofa.furnitureId,
            floorId = floor.floorId,
            localTransform = Transform3D(position = Vec3(0f, 0f, 0f)),
            createdAtEpochMs = 1L,
            updatedAtEpochMs = 1L
        )

        val result = validator.findNearestValidTransform(
            floor = floor,
            desiredTransform = Transform3D(position = Vec3(0f, 0f, 0f)),
            candidateCatalogItem = sofa,
            siblingPlacements = listOf(sibling),
            catalogById = mapOf(sofa.furnitureId to sofa),
            runtimeBounds = floor.renderBounds
        )

        assertNotNull(result)
        assertFalse(result!!.position.x == 0f && result.position.z == 0f)
    }
}
