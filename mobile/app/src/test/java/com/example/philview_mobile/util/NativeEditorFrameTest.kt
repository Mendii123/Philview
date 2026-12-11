package com.example.philview_mobile.util

import com.example.philview_mobile.domain.editor.model.FurniturePlacement
import com.example.philview_mobile.domain.editor.model.Transform3D
import com.example.philview_mobile.domain.editor.model.Vec3
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

/**
 * B88: the native (Filament) fallback editor must save in the same frame as Unity before its saves
 * can carry the `floor-file` stamp (B82).
 *
 * It works in the floor GLB's own glTF frame, where Unity (through GLTFast) stores X mirrored, and
 * its tap-on-empty-floor fallback returned the floor's WORLD elevation into a floor-LOCAL field, so
 * an upper-floor item placed that way floated a whole storey. `FilamentEditorController` and
 * `PropertyEditorViewModel` have no seam, hence the helpers.
 */
class NativeEditorFrameTest {

    @Test
    fun `a stored Unity placement enters the native editor mirrored, and leaves exactly as it came`() {
        val stored = placement(position = Vec3(-1.5f, 0.65f, 2.25f), rotationY = 90f)

        val native = stored.mirroredForNativeEditor()

        // Mirroring X also reverses rotation about Y -- the same handedness flip AR applies.
        assertEquals(1.5f, native.localTransform.position.x, 0f)
        assertEquals(0.65f, native.localTransform.position.y, 0f)
        assertEquals(2.25f, native.localTransform.position.z, 0f)
        assertEquals(-90f, native.localTransform.rotationEulerDeg.y, 0f)
        assertEquals(stored, native.mirroredForNativeEditor())
    }

    @Test
    fun `the empty-floor fallback hit is floor-local, so an upper floor does not float a storey`() {
        // Floor 3 at elevation 6.4; a ray from (1, 10, 2) straight down and 45 degrees along +x.
        val hit = floorLocalPlaneHit(
            origin = Vec3(1f, 10f, 2f),
            direction = Vec3(0.70710677f, -0.70710677f, 0f),
            floorElevationMeters = 6.4f
        )!!

        assertEquals(0f, hit.y, 0f)
        assertEquals(1f + 3.6f, hit.x, 1e-4f)
        assertEquals(2f, hit.z, 1e-6f)
    }

    @Test
    fun `a ray that never reaches the floor plane has no hit`() {
        assertNull(floorLocalPlaneHit(Vec3(0f, 1f, 0f), Vec3(1f, 0f, 0f), floorElevationMeters = 0f))
        assertNull(floorLocalPlaneHit(Vec3(0f, 1f, 0f), Vec3(0f, 1f, 0f), floorElevationMeters = 0f))
    }

    private fun placement(position: Vec3, rotationY: Float) = FurniturePlacement(
        placementId = "p1",
        furnitureId = "chair",
        floorId = "floor_1",
        localTransform = Transform3D(
            position = position,
            rotationEulerDeg = Vec3(0f, rotationY, 0f),
            scale = Vec3(1.2f, 1.2f, 1.2f)
        ),
        createdAtEpochMs = 1L,
        updatedAtEpochMs = 2L
    )
}
