package com.example.philview_mobile.data.editor

import com.example.philview_mobile.domain.editor.model.FloorFrameConvention
import com.example.philview_mobile.domain.editor.model.Vec3
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * A5. `load()` returned `null` for a failed fetch, a failed parse **and** a spec with no floors, and
 * the caller turned all three into a generated fallback building with `explicit ?: fallback`. A
 * broken spec was therefore indistinguishable from a property that never had one — the same
 * collapse `LayoutStore` exists to prevent (B33/B34).
 */
class PropertyEditorSpecParsingTest {

    private fun spec(floors: String) = """
        {
          "propertyId": "p1",
          "propertyName": "Test House",
          "floors": [$floors]
        }
    """.trimIndent()

    private fun floor(id: String, level: Int) = """
        {
          "floorId": "$id",
          "floorName": "$id",
          "levelIndex": $level,
          "elevationMeters": ${level * 3.0f},
          "editorModelUri": "https://example.test/$id.glb"
        }
    """.trimIndent()

    @Test
    fun `a null payload is a fetch failure, not an absent spec`() {
        val result = parsePropertyEditorSpec(null)
        assertEquals(PropertyEditorSpecOutcome.FETCH_FAILED, result.outcome)
        assertNull(result.model)
    }

    @Test
    fun `malformed json is a parse failure`() {
        val result = parsePropertyEditorSpec("{ this is not json")
        assertEquals(PropertyEditorSpecOutcome.PARSE_FAILED, result.outcome)
        assertNull(result.model)
    }

    /** An HTML error page served with HTTP 200 — the exact shape `GlbValidation` exists for. */
    @Test
    fun `an html error page served as a spec is a parse failure`() {
        val result = parsePropertyEditorSpec("<!doctype html><html><body>404</body></html>")
        assertEquals(PropertyEditorSpecOutcome.PARSE_FAILED, result.outcome)
        assertNull(result.model)
    }

    @Test
    fun `valid json with no floors is its own outcome`() {
        val result = parsePropertyEditorSpec(spec(floors = ""))
        assertEquals(PropertyEditorSpecOutcome.NO_FLOORS, result.outcome)
        assertNull(result.model)
    }

    @Test
    fun `a usable spec loads`() {
        val result = parsePropertyEditorSpec(spec(floors = floor("g", 0)))
        assertEquals(PropertyEditorSpecOutcome.LOADED, result.outcome)
        assertNotNull(result.model)
        assertEquals("Test House", result.model?.propertyName)
    }

    @Test
    fun `unknown keys do not fail the parse`() {
        val payload = """
            {
              "propertyId": "p1",
              "propertyName": "Test House",
              "somethingWebAddedLater": true,
              "floors": [${floor("g", 0)}]
            }
        """.trimIndent()
        assertEquals(PropertyEditorSpecOutcome.LOADED, parsePropertyEditorSpec(payload).outcome)
    }

    /** Floors arrive in author order; the floor bar and the layout document assume level order. */
    @Test
    fun `floors are sorted by level index, not by the order written`() {
        val payload = spec(floors = "${floor("third", 2)},${floor("first", 0)},${floor("second", 1)}")
        val model = parsePropertyEditorSpec(payload).model
        assertEquals(listOf("first", "second", "third"), model?.floors?.map { it.floorId })
    }

    @Test
    fun `negative level indexes sort below ground rather than being dropped`() {
        val payload = spec(floors = "${floor("ground", 0)},${floor("basement", -1)}")
        val model = parsePropertyEditorSpec(payload).model
        assertEquals(listOf("basement", "ground"), model?.floors?.map { it.floorId })
    }

    /**
     * The distinction the whole change exists for: only a spec that was *supposed* to load and did
     * not counts as a silent substitution. A property with no spec URL is the intended path and
     * must never log as a failure, or the log stops being worth reading.
     */
    @Test
    fun `only real failures count as a silent substitution`() {
        assertTrue(PropertyEditorSpecOutcome.FETCH_FAILED.isSilentSubstitution)
        assertTrue(PropertyEditorSpecOutcome.PARSE_FAILED.isSilentSubstitution)
        assertTrue(PropertyEditorSpecOutcome.NO_FLOORS.isSilentSubstitution)
        assertFalse(PropertyEditorSpecOutcome.LOADED.isSilentSubstitution)
        assertFalse(PropertyEditorSpecOutcome.NOT_CONFIGURED.isSilentSubstitution)
    }

    /**
     * B82: a spec's floors are authored with explicit elevations, so AR's whole view keeps using
     * them for a spec model. The convention is not something a spec can declare for itself -- it is
     * a property of which code path built the model -- so it is not read from the JSON at all.
     */
    @Test
    fun `a parsed spec is an editor-spec model whatever its json says`() {
        val payload = spec(floors = floor("ground", 0)).replace(
            "\"propertyName\"",
            "\"floorFrameConvention\": \"CUMULATIVE_CUT\", \"propertyName\""
        )
        val model = parsePropertyEditorSpec(payload).model
        assertEquals(FloorFrameConvention.EDITOR_SPEC, model?.floorFrameConvention)
    }

    @Test
    fun `a spec floor may declare a whole-frame offset`() {
        val floorWithOffset = floor("upper", 1).replace(
            "\"levelIndex\"",
            "\"wholeFrameOffset\": {\"x\": 0.5, \"y\": 0.1, \"z\": -0.25}, \"levelIndex\""
        )
        val model = parsePropertyEditorSpec(spec(floors = floorWithOffset)).model
        assertEquals(Vec3(0.5f, 0.1f, -0.25f), model?.floors?.single()?.wholeFrameOffset)
    }
}
