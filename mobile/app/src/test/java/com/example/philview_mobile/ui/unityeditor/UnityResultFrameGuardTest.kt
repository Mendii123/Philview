package com.example.philview_mobile.ui.unityeditor

import com.example.philview_mobile.data.editor.EditorLoadResult
import com.example.philview_mobile.data.editor.LayoutCloudSaveException
import com.example.philview_mobile.data.editor.LayoutSaveOutcome
import com.example.philview_mobile.data.editor.PropertyEditorRepository
import com.example.philview_mobile.domain.editor.model.FurnitureCatalogItem
import com.example.philview_mobile.domain.editor.model.PLACEMENT_FRAME_FLOOR_FILE
import com.example.philview_mobile.domain.editor.model.PropertyLayoutDocument
import com.example.philview_mobile.domain.editor.model.PropertyModel
import com.example.philview_mobile.model.Property
import java.io.IOException
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.runBlocking
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Assert.fail
import org.junit.Test

/**
 * B82: a layout the Unity editor returns is saved -- and so stamped floor-file -- only when it
 * itself declares the floor-file frame.
 *
 * Only a Unity export built from B82's C# can: that class declares `placementFrame`, so the marker
 * Android sends round-trips. An export built before it drops the field (JsonUtility keeps only
 * what a class declares) and still lifts floors inside the saved frame, so on Le Top House its new
 * placements come back 1.200333 too high. Stamping those floor-file would hide them from every
 * reader for good, so nothing is saved and the customer is told why.
 *
 * The fixtures are the JSON each export actually writes, decoded through the real codec.
 */
class UnityResultFrameGuardTest {

    @Test
    fun `a result from a pre-B82 Unity export is refused and nothing is saved`() = runBlocking {
        val repository = RecordingRepository()
        val layout = decodeLayout(STALE_EXPORT_RESULT)

        try {
            saveUnityEditorLayout(repository, "u1", layout)
            fail("A layout that does not declare the floor-file frame must not be saved")
        } catch (expected: UnityEditorBuildMismatchException) {
            assertEquals("legacy", expected.returnedPlacementFrame)
        }
        assertTrue("nothing may reach either store", repository.saved.isEmpty())
    }

    @Test
    fun `schemaVersion 2 alone does not pass, because an old export echoes it`() {
        // The old C# class declares schemaVersion, so it hands back the 2 Android sent. Only
        // placementFrame, which it does not declare, tells the two exports apart.
        val layout = decodeLayout(STALE_EXPORT_RESULT)

        assertEquals(2, layout.schemaVersion)
        assertEquals("legacy", layout.placementFrame)
    }

    @Test
    fun `a result from a B82 Unity export is saved unchanged`() = runBlocking {
        val repository = RecordingRepository()
        val layout = decodeLayout(B82_EXPORT_RESULT)

        saveUnityEditorLayout(repository, "u1", layout)

        // Unchanged, and in particular NOT re-normalized: these placements were converted when
        // the layout was loaded, so a second conversion would sink them by 1.200333.
        assertEquals(listOf(layout), repository.saved)
        assertEquals(PLACEMENT_FRAME_FLOOR_FILE, repository.saved.single().placementFrame)
        assertEquals(
            7.080999f,
            repository.saved.single().floors.single().placements.single().localTransform.position.y,
            0f
        )
    }

    @Test
    fun `the refusal reaches the customer as a build mismatch where nothing was saved`() {
        val message = buildLayoutSaveErrorMessage(UnityEditorBuildMismatchException("legacy"))

        assertTrue(message, message.contains("editor build mismatch", ignoreCase = true))
        assertTrue(message, message.contains("nothing was saved"))
    }

    @Test
    fun `the other save failures keep their own wording`() {
        val cloud = LayoutCloudSaveException(IOException("offline"))

        assertEquals(cloud.message, buildLayoutSaveErrorMessage(cloud))
        assertTrue(buildLayoutSaveErrorMessage(IOException("disk full")).contains("could not be saved on this device"))
    }

    // "Takes long to save": a save that stopped waiting for the network must not claim it synced.
    @Test
    fun `a queued save says the layout is on the phone, not in the account`() {
        val queued = layoutSavedMessage(LayoutSaveOutcome.QUEUED, "Saved furniture layout.")
        assertTrue(queued, queued.contains("on this phone") && queued.contains("sync"))
        assertEquals("Saved furniture layout.", layoutSavedMessage(LayoutSaveOutcome.SYNCED, "Saved furniture layout."))
    }

    private fun decodeLayout(raw: String): PropertyLayoutDocument =
        UnityFurnitureEditorIntentCodec.decodeResult(raw)!!.layout!!

    private class RecordingRepository : PropertyEditorRepository {
        val saved = mutableListOf<PropertyLayoutDocument>()

        override suspend fun saveLayout(userId: String, document: PropertyLayoutDocument): LayoutSaveOutcome {
            saved += document
            return LayoutSaveOutcome.SYNCED
        }

        override suspend fun loadProperty(propertyId: String, fallbackProperty: Property?): EditorLoadResult<Property> =
            error("not used")

        override fun observeFurnitureCatalog(): Flow<EditorLoadResult<List<FurnitureCatalogItem>>> = error("not used")

        override suspend fun loadFurnitureCatalogOnce(): EditorLoadResult<List<FurnitureCatalogItem>> = error("not used")

        override suspend fun resolvePropertyModel(property: Property): PropertyModel = error("not used")

        override suspend fun loadLayout(userId: String, propertyId: String): EditorLoadResult<PropertyLayoutDocument> =
            error("not used")
    }

    private companion object {
        // One placement, as JsonUtility writes it: every declared field, in declaration order.
        const val PLACEMENT = """{"placementId":"stool","furnitureId":"pv-bar-stool","floorId":"floor_3",""" +
            """"localTransform":{"position":{"x":-6.0,"y":7.080999,"z":3.25},""" +
            """"rotationEulerDeg":{"x":0.0,"y":90.0,"z":0.0},"scale":{"x":1.0,"y":1.0,"z":1.0}},""" +
            """"createdAtEpochMs":1788970984000,"updatedAtEpochMs":1788970984000}"""

        const val LAYOUT_FIELDS = """"schemaVersion":2,"layoutId":"u1::nxgNe4jtnKj8TmQA9r1o",""" +
            """"propertyId":"nxgNe4jtnKj8TmQA9r1o","propertyAssetVersion":1,"lastActiveFloorId":"floor_3",""" +
            """"createdAtEpochMs":0,"updatedAtEpochMs":5,""" +
            """"floors":[{"floorId":"floor_3","updatedAtEpochMs":5,"placements":[$PLACEMENT]}],""" +
            """"orphanedPlacements":[]"""

        /** The pre-B82 C# `PropertyLayoutDocument` has no `placementFrame`, so none is written. */
        const val STALE_EXPORT_RESULT = """{"propertyId":"nxgNe4jtnKj8TmQA9r1o","status":"Saved",""" +
            """"layout":{$LAYOUT_FIELDS},"message":"Saved furniture layout."}"""

        /** B82's C# declares it last, so JsonUtility writes it last. */
        const val B82_EXPORT_RESULT = """{"propertyId":"nxgNe4jtnKj8TmQA9r1o","status":"Saved",""" +
            """"layout":{$LAYOUT_FIELDS,"placementFrame":"floor-file"},"message":"Saved furniture layout."}"""
    }
}
