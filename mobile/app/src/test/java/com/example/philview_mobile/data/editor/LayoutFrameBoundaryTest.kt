package com.example.philview_mobile.data.editor

import com.example.philview_mobile.domain.editor.model.FloorLayoutDocument
import com.example.philview_mobile.domain.editor.model.FurniturePlacement
import com.example.philview_mobile.domain.editor.model.PLACEMENT_FRAME_FLOOR_FILE
import com.example.philview_mobile.domain.editor.model.PLACEMENT_FRAME_LEGACY
import com.example.philview_mobile.domain.editor.model.PropertyLayoutDocument
import com.example.philview_mobile.domain.editor.model.Transform3D
import com.example.philview_mobile.domain.editor.model.Vec3
import com.example.philview_mobile.util.stampedFloorFileFrame
import java.io.IOException
import kotlinx.coroutines.runBlocking
import kotlinx.serialization.json.Json
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertSame
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * B82: the two places a layout crosses into and out of the app -- the one normalizing load and the
 * one stamping save in `PropertyEditorRepository` -- plus the serialized shape both stores write.
 *
 * The repository itself needs a `Context`, so the two steps it applies are tested here directly.
 */
class LayoutFrameBoundaryTest {

    private val storeJson = Json { encodeDefaults = true; ignoreUnknownKeys = true }

    // ---- the normalizing load ------------------------------------------------------------------

    @Test
    fun `no saved layout stays no saved layout`() {
        val empty = EditorLoadResult<PropertyLayoutDocument>()

        val result = empty.normalizedToFloorFileFrame()

        assertNull(result.data)
        assertNull(result.error)
    }

    @Test
    fun `a read failure passes through untouched`() {
        val failure = EditorLoadResult<PropertyLayoutDocument>(error = IOException("offline"))

        assertSame(failure, failure.normalizedToFloorFileFrame())
    }

    @Test
    fun `a legacy layout comes back converted and stamped, with no error`() {
        val result = EditorLoadResult(data = leTopHouse()).normalizedToFloorFileFrame()

        assertNull(result.error)
        assertEquals(PLACEMENT_FRAME_FLOOR_FILE, result.data!!.placementFrame)
        assertEquals(7.080999f, result.data!!.floors.single().placements.single().localTransform.position.y, 1e-5f)
    }

    /**
     * Both editors already refuse to open on any load error (B34), which is exactly what an
     * unresolved conversion needs: saving the document would drop the placements that could not be
     * converted. AR, which never saves, still gets the converted rest to render and counts the others.
     */
    @Test
    fun `an unresolved placement comes back as data plus an error, so editors refuse and AR can count it`() {
        val result = EditorLoadResult(data = leTopHouse()).normalizedToFloorFileFrame { _, _ -> null }

        val error = result.error as LayoutFrameUnresolvedException
        assertEquals(setOf("floor_3"), error.unresolvedFloorIds)
        assertEquals(listOf("stool"), error.unresolved.map { it.placement.placementId })
        assertTrue(result.data!!.floors.single().placements.isEmpty())
    }

    // ---- the stamping save ---------------------------------------------------------------------

    @Test
    fun `the save stamp marks the document floor-file schema 2 and moves nothing`() {
        val legacy = leTopHouse()

        val stamped = legacy.stampedFloorFileFrame()

        assertEquals(PLACEMENT_FRAME_FLOOR_FILE, stamped.placementFrame)
        assertEquals(2, stamped.schemaVersion)
        assertEquals(legacy.floors, stamped.floors)
    }

    /** `DefaultPropertyEditorRepository.saveLayout` is exactly this call, through the real sync. */
    @Test
    fun `saveLayout writes the stamp to both the device and the cloud store`() = runBlocking {
        val local = RecordingStore()
        val cloud = RecordingStore()
        val legacy = leTopHouse()

        PropertyLayoutSync(local = local, cloud = cloud).saveInFloorFileFrame("owner", legacy)

        for (written in listOf(local.saved.single(), cloud.saved.single())) {
            assertEquals(PLACEMENT_FRAME_FLOOR_FILE, written.placementFrame)
            assertEquals(2, written.schemaVersion)
            assertEquals(legacy.floors, written.floors)
        }
    }

    // ---- what the stores write -----------------------------------------------------------------

    @Test
    fun `the cloud document carries placementFrame at the top level for the rules gate`() {
        val document = leTopHouse().stampedFloorFileFrame()

        val fields = firestoreLayoutFields(document, layoutJson = "{}")

        assertEquals(PLACEMENT_FRAME_FLOOR_FILE, fields["placementFrame"])
        assertEquals("{}", fields["layoutJson"])
        assertEquals(document.propertyId, fields["propertyId"])
        assertEquals(document.updatedAtEpochMs, fields["updatedAtEpochMs"])
    }

    @Test
    fun `a stored layout with no placementFrame decodes as legacy`() {
        // Every layout an old build ever wrote looks like this: JsonUtility and ignoreUnknownKeys
        // both drop fields they do not know, so an absent marker can only mean "legacy".
        val raw = """{"schemaVersion":1,"layoutId":"l","propertyId":"p","propertyAssetVersion":1,""" +
            """"lastActiveFloorId":"floor_1","createdAtEpochMs":0,"updatedAtEpochMs":0,"floors":[]}"""

        val decoded = storeJson.decodeFromString(PropertyLayoutDocument.serializer(), raw)

        assertEquals(PLACEMENT_FRAME_LEGACY, decoded.placementFrame)
    }

    @Test
    fun `an encoded layout writes its placementFrame`() {
        val encoded = storeJson.encodeToString(
            PropertyLayoutDocument.serializer(),
            leTopHouse().stampedFloorFileFrame()
        )

        assertTrue(encoded, encoded.contains("\"placementFrame\":\"floor-file\""))
        assertTrue(encoded, encoded.contains("\"schemaVersion\":2"))
    }

    private class RecordingStore : LayoutStore {
        val saved = mutableListOf<PropertyLayoutDocument>()

        override suspend fun load(userId: String, propertyId: String): PropertyLayoutDocument? = null

        override suspend fun save(userId: String, document: PropertyLayoutDocument) {
            saved += document
        }
    }

    private fun leTopHouse() = PropertyLayoutDocument(
        layoutId = "owner::nxgNe4jtnKj8TmQA9r1o",
        propertyId = "nxgNe4jtnKj8TmQA9r1o",
        propertyAssetVersion = 1,
        lastActiveFloorId = "floor_3",
        createdAtEpochMs = 0L,
        updatedAtEpochMs = 5L,
        floors = listOf(
            FloorLayoutDocument(
                floorId = "floor_3",
                updatedAtEpochMs = 0L,
                placements = listOf(
                    FurniturePlacement(
                        placementId = "stool",
                        furnitureId = "pv-bar-stool",
                        floorId = "floor_3",
                        localTransform = Transform3D(position = Vec3(-6.0f, 8.281332f, 3.25f)),
                        createdAtEpochMs = 1_788_970_984_000L,
                        updatedAtEpochMs = 1_788_970_984_000L
                    )
                )
            )
        )
    )
}
