package com.example.philview_mobile.util

import com.example.philview_mobile.model.Property
import com.example.philview_mobile.model.PropertyArModel
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class PropertyArTest {

    private fun baseProperty(
        arModelUrl: String = "",
        arModels: Map<String, PropertyArModel> = emptyMap(),
        editorSpecUrl: String = ""
    ) = Property(
        id = "p1",
        name = "Test Property",
        location = "Test Location",
        price = 123.0,
        type = "House",
        status = "available",
        imageUrl = "https://example.com/img.jpg",
        arModelUrl = arModelUrl,
        arModels = arModels,
        editorSpecUrl = editorSpecUrl
    )

    @Test
    fun `hasAnyArModel false when no urls exist`() {
        assertFalse(baseProperty().hasAnyArModel())
    }

    @Test
    fun `hasAnyArModel true when legacy arModelUrl is present`() {
        assertTrue(baseProperty(arModelUrl = "https://example.com/model.glb").hasAnyArModel())
    }

    @Test
    fun `hasAnyArModel true when whole model exists`() {
        val property = baseProperty(
            arModels = mapOf("whole" to PropertyArModel(url = "https://example.com/whole.glb"))
        )
        assertTrue(property.hasAnyArModel())
    }

    @Test
    fun `hasAnyArModel true when any floor model exists`() {
        val property = baseProperty(
            arModels = mapOf("floor_2" to PropertyArModel(url = "https://example.com/f2.glb"))
        )
        assertTrue(property.hasAnyArModel())
    }

    // ---- hasEditorEntry: the single gate for "can this property open the 3D editor?" ----
    //
    // B59. This existed as three different hand-written conditions across three call sites, and one
    // of them (ArViewerScreen's pre-session button) checked neither an AR model nor a spec — so it
    // stayed enabled for properties the editor cannot open, while the "Start Property AR" button
    // beside it was correctly gated. One predicate, used everywhere, is what stops that recurring.

    @Test
    fun `hasEditorEntry false when the property has neither a spec nor any model`() {
        assertFalse(baseProperty().hasEditorEntry())
    }

    @Test
    fun `hasEditorEntry true from an editor spec alone`() {
        // A spec-driven property needs no AR model at all — this is why the gate is not just
        // hasAnyArModel().
        assertTrue(baseProperty(editorSpecUrl = "https://example.com/spec.json").hasEditorEntry())
    }

    @Test
    fun `hasEditorEntry true from a legacy arModelUrl alone`() {
        assertTrue(baseProperty(arModelUrl = "https://example.com/model.glb").hasEditorEntry())
    }

    @Test
    fun `hasEditorEntry true from a floor model alone`() {
        val property = baseProperty(
            arModels = mapOf("floor_1" to PropertyArModel(url = "https://example.com/f1.glb"))
        )
        assertTrue(property.hasEditorEntry())
    }

    @Test
    fun `hasEditorEntry treats a blank spec url as absent`() {
        // Firestore hands back "" rather than null for a missing string, so a blankness check is
        // the real condition — not a null check.
        assertFalse(baseProperty(editorSpecUrl = "   ").hasEditorEntry())
    }

    @Test
    fun `hasEditorEntry ignores a model entry whose url is blank`() {
        val property = baseProperty(arModels = mapOf("whole" to PropertyArModel(url = "")))
        assertFalse(property.hasEditorEntry())
    }
}

