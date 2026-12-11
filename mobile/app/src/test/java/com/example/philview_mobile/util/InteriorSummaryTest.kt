package com.example.philview_mobile.util

import com.example.philview_mobile.domain.editor.model.FloorLayoutDocument
import com.example.philview_mobile.domain.editor.model.FurnitureCatalogItem
import com.example.philview_mobile.domain.editor.model.FurniturePlacement
import com.example.philview_mobile.domain.editor.model.PropertyLayoutDocument
import com.example.philview_mobile.domain.editor.model.Transform3D
import org.junit.Assert.assertEquals
import org.junit.Test

class InteriorSummaryTest {

    private fun catalogItem(id: String, name: String) = FurnitureCatalogItem(
        furnitureId = id,
        name = name,
        category = "general",
        modelUri = "model://$id",
        footprintWidthMeters = 1f,
        footprintDepthMeters = 1f,
        heightMeters = 1f
    )

    private fun placement(id: String, furnitureId: String, floorId: String) = FurniturePlacement(
        placementId = id,
        furnitureId = furnitureId,
        floorId = floorId,
        localTransform = Transform3D(),
        createdAtEpochMs = 0L,
        updatedAtEpochMs = 0L
    )

    private fun layoutOf(vararg floors: FloorLayoutDocument) = PropertyLayoutDocument(
        layoutId = "layout1",
        propertyId = "property1",
        propertyAssetVersion = 1,
        lastActiveFloorId = floors.firstOrNull()?.floorId ?: "floor1",
        createdAtEpochMs = 0L,
        updatedAtEpochMs = 0L,
        floors = floors.toList()
    )

    @Test
    fun `summarizes a single floor with multiple items`() {
        val layout = layoutOf(
            FloorLayoutDocument(
                floorId = "floor1",
                updatedAtEpochMs = 0L,
                placements = listOf(
                    placement("p1", "sofa", "floor1"),
                    placement("p2", "lamp", "floor1")
                )
            )
        )
        val catalog = mapOf("sofa" to catalogItem("sofa", "Sofa"), "lamp" to catalogItem("lamp", "Floor Lamp"))

        val summary = summarizeInteriorLayout(layout, mapOf("floor1" to "Living Room"), catalog)

        assertEquals("Living Room: Sofa, Floor Lamp — 2 items", summary)
    }

    @Test
    fun `falls back to the raw floor id when no friendly name is available`() {
        val layout = layoutOf(
            FloorLayoutDocument(floorId = "floor1", updatedAtEpochMs = 0L, placements = listOf(placement("p1", "sofa", "floor1")))
        )
        val catalog = mapOf("sofa" to catalogItem("sofa", "Sofa"))

        val summary = summarizeInteriorLayout(layout, emptyMap(), catalog)

        assertEquals("floor1: Sofa — 1 item", summary)
    }

    @Test
    fun `falls back to a generic label when a placement's furniture is not in the catalog`() {
        val layout = layoutOf(
            FloorLayoutDocument(floorId = "floor1", updatedAtEpochMs = 0L, placements = listOf(placement("p1", "missing-id", "floor1")))
        )

        val summary = summarizeInteriorLayout(layout, mapOf("floor1" to "Living Room"), emptyMap())

        assertEquals("Living Room: Unknown item — 1 item", summary)
    }

    @Test
    fun `returns a placeholder when nothing has been placed`() {
        val layout = layoutOf(FloorLayoutDocument(floorId = "floor1", updatedAtEpochMs = 0L, placements = emptyList()))

        val summary = summarizeInteriorLayout(layout, emptyMap(), emptyMap())

        assertEquals("No furniture placed yet.", summary)
    }

    @Test
    fun `joins multiple floors with a separator and skips empty floors`() {
        val layout = layoutOf(
            FloorLayoutDocument(floorId = "floor1", updatedAtEpochMs = 0L, placements = listOf(placement("p1", "sofa", "floor1"))),
            FloorLayoutDocument(floorId = "floor2", updatedAtEpochMs = 0L, placements = emptyList()),
            FloorLayoutDocument(floorId = "floor3", updatedAtEpochMs = 0L, placements = listOf(placement("p2", "bed", "floor3")))
        )
        val catalog = mapOf("sofa" to catalogItem("sofa", "Sofa"), "bed" to catalogItem("bed", "Bed"))
        val floorNames = mapOf("floor1" to "Living Room", "floor3" to "Bedroom")

        val summary = summarizeInteriorLayout(layout, floorNames, catalog)

        assertEquals("Living Room: Sofa — 1 item | Bedroom: Bed — 1 item", summary)
    }
}
