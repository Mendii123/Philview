package com.example.philview_mobile.data.editor

import com.example.philview_mobile.domain.editor.model.FloorFrameConvention
import com.example.philview_mobile.domain.editor.model.Vec3
import com.example.philview_mobile.model.Property
import com.example.philview_mobile.model.PropertyArModel
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * Covers the fallback that builds the editor's floor list when a property has no explicit
 * editor spec. B37: the synthetic floor for a legacy single-model property was labelled
 * "Main Floor" while it actually loads the whole-property *exterior* model.
 */
class PropertyEditorFallbackModelTest {

    private fun property(
        stories: Int = 1,
        arModelUrl: String = "",
        arModels: Map<String, PropertyArModel> = emptyMap()
    ) = Property(
        id = "p1",
        name = "Test Property",
        location = "Malolos",
        price = 1_000_000.0,
        type = "House",
        status = "Available",
        imageUrl = "",
        arModelUrl = arModelUrl,
        stories = stories,
        arModels = arModels
    )

    @Test
    fun `legacy single-model property labels its synthetic floor as the whole property`() {
        val model = property(stories = 1, arModelUrl = "https://cdn/exterior.glb").toFallbackPropertyModel()

        assertEquals(1, model.floors.size)
        assertEquals("whole", model.floors[0].floorId)
        // B37: it loads the exterior model, so it must not claim to be an interior floor.
        assertEquals("Whole Property", model.floors[0].floorName)
        assertEquals("https://cdn/exterior.glb", model.floors[0].editorModelUri)
    }

    @Test
    fun `storey count does not change the synthetic floor label`() {
        val single = property(stories = 1, arModelUrl = "https://cdn/a.glb").toFallbackPropertyModel()
        val multi = property(stories = 4, arModelUrl = "https://cdn/a.glb").toFallbackPropertyModel()

        // The model handed to the editor is the exterior either way, so the label cannot depend
        // on storey count — that conditional was the B37 defect.
        assertEquals(multi.floors[0].floorName, single.floors[0].floorName)
        assertEquals("Whole Property", single.floors[0].floorName)
    }

    @Test
    fun `per-floor models are used when present`() {
        val model = property(
            arModelUrl = "https://cdn/exterior.glb",
            arModels = mapOf(
                "floor_1" to PropertyArModel(url = "https://cdn/f1.glb", label = "Ground"),
                "floor_2" to PropertyArModel(url = "https://cdn/f2.glb", label = "Upper")
            )
        ).toFallbackPropertyModel()

        assertEquals(listOf("floor_1", "floor_2"), model.floors.map { it.floorId })
        assertEquals(listOf("Ground", "Upper"), model.floors.map { it.floorName })
    }

    @Test
    fun `per-floor models win over the whole-property fallback`() {
        val model = property(
            arModelUrl = "https://cdn/exterior.glb",
            arModels = mapOf("floor_1" to PropertyArModel(url = "https://cdn/f1.glb"))
        ).toFallbackPropertyModel()

        assertTrue(model.floors.none { it.floorId == "whole" })
    }

    @Test
    fun `blank floor labels fall back to positional names`() {
        val model = property(
            arModels = mapOf(
                "floor_1" to PropertyArModel(url = "https://cdn/f1.glb", label = ""),
                "floor_2" to PropertyArModel(url = "https://cdn/f2.glb", label = "   ")
            )
        ).toFallbackPropertyModel()

        assertEquals(listOf("Ground Floor", "Second Floor"), model.floors.map { it.floorName })
    }

    @Test
    fun `floors are ordered numerically rather than lexicographically`() {
        val model = property(
            arModels = mapOf(
                "floor_10" to PropertyArModel(url = "https://cdn/f10.glb"),
                "floor_2" to PropertyArModel(url = "https://cdn/f2.glb"),
                "floor_1" to PropertyArModel(url = "https://cdn/f1.glb")
            )
        ).toFallbackPropertyModel()

        assertEquals(listOf("floor_1", "floor_2", "floor_10"), model.floors.map { it.floorId })
    }

    @Test
    fun `floor entries with a blank url are ignored`() {
        val model = property(
            arModels = mapOf(
                "floor_1" to PropertyArModel(url = ""),
                "floor_2" to PropertyArModel(url = "https://cdn/f2.glb")
            )
        ).toFallbackPropertyModel()

        assertEquals(listOf("floor_2"), model.floors.map { it.floorId })
    }

    @Test
    fun `a property with no models at all yields no floors`() {
        val model = property().toFallbackPropertyModel()

        assertTrue(model.floors.isEmpty())
    }

    @Test
    fun `whole preview prefers the whole ar model over the legacy url`() {
        val withWhole = property(
            arModelUrl = "https://cdn/legacy.glb",
            arModels = mapOf("whole" to PropertyArModel(url = "https://cdn/whole.glb"))
        ).toFallbackPropertyModel()
        val legacyOnly = property(arModelUrl = "https://cdn/legacy.glb").toFallbackPropertyModel()

        assertEquals("https://cdn/whole.glb", withWhole.wholePreviewModelUri)
        assertEquals("https://cdn/legacy.glb", legacyOnly.wholePreviewModelUri)
    }

    @Test
    fun `each floor sits one storey height above the previous`() {
        val model = property(
            arModels = mapOf(
                "floor_1" to PropertyArModel(url = "https://cdn/f1.glb"),
                "floor_2" to PropertyArModel(url = "https://cdn/f2.glb")
            )
        ).toFallbackPropertyModel()

        assertEquals(0f, model.floors[0].elevationMeters, 0.001f)
        assertTrue(model.floors[1].elevationMeters > model.floors[0].elevationMeters)
    }

    /**
     * B82: AR's whole view must know a generated model's floors are cumulative cuts of one building
     * (so it offsets by the file-to-file frame and never adds the elevation above), where an editor
     * spec's floors carry their own authored elevation.
     */
    @Test
    fun `a generated model declares its floors are cumulative cuts`() {
        val model = property(
            arModels = mapOf("floor_1" to PropertyArModel(url = "https://cdn/f1.glb"))
        ).toFallbackPropertyModel()

        assertEquals(FloorFrameConvention.CUMULATIVE_CUT, model.floorFrameConvention)
    }

    @Test
    fun `a floor carries its arModels wholeFrameOffset into the model`() {
        val model = property(
            arModels = mapOf(
                "floor_1" to PropertyArModel(url = "https://cdn/f1.glb", wholeFrameOffset = Vec3(0.747f, 0f, 0.412f)),
                "floor_2" to PropertyArModel(url = "https://cdn/f2.glb")
            )
        ).toFallbackPropertyModel()

        assertEquals(Vec3(0.747f, 0f, 0.412f), model.floors[0].wholeFrameOffset)
        assertNull(model.floors[1].wholeFrameOffset)
    }
}
