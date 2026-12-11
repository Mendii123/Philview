package com.example.philview_mobile.ui.unityeditor

import com.example.philview_mobile.domain.editor.model.FloorModel
import com.example.philview_mobile.domain.editor.model.PLACEMENT_FRAME_FLOOR_FILE
import com.example.philview_mobile.domain.editor.model.PropertyModel
import org.junit.Assert.assertEquals
import org.junit.Test

/**
 * B82: the layout the Unity editor opens on when the customer has none saved yet. It is handed to
 * Unity before any save, so it must already say what frame its (future) placements are in --
 * a new document is never legacy.
 */
class EmptyLayoutDocumentTest {

    private val model = PropertyModel(
        propertyId = "p1",
        propertyName = "House",
        assetVersion = 3,
        floors = listOf(floor("floor_1", 0), floor("floor_2", 1))
    )

    @Test
    fun `a new layout is stamped floor-file, schema 2`() {
        val layout = createEmptyLayoutDocument("u1", model, initialFloorId = null, nowEpochMs = 42L)

        assertEquals(PLACEMENT_FRAME_FLOOR_FILE, layout.placementFrame)
        assertEquals(2, layout.schemaVersion)
    }

    @Test
    fun `a new layout has one empty floor per model floor and opens on the requested one`() {
        val layout = createEmptyLayoutDocument("u1", model, initialFloorId = "floor_2", nowEpochMs = 42L)

        assertEquals("u1::p1", layout.layoutId)
        assertEquals(3, layout.propertyAssetVersion)
        assertEquals("floor_2", layout.lastActiveFloorId)
        assertEquals(listOf("floor_1", "floor_2"), layout.floors.map { it.floorId })
        assertEquals(42L, layout.createdAtEpochMs)
        assertEquals(true, layout.floors.all { it.placements.isEmpty() })
    }

    @Test
    fun `an unknown requested floor falls back to the first`() {
        val layout = createEmptyLayoutDocument("u1", model, initialFloorId = "floor_9", nowEpochMs = 42L)

        assertEquals("floor_1", layout.lastActiveFloorId)
    }

    private fun floor(id: String, level: Int) = FloorModel(
        floorId = id,
        floorName = id,
        levelIndex = level,
        elevationMeters = level * 3.2f,
        editorModelUri = "https://example.com/$id.glb"
    )
}
