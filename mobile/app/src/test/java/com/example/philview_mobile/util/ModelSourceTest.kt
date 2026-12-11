package com.example.philview_mobile.util

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * The web half is `src/lib/modelPreview.ts` (`storageObjectPathFromUrl`, `isProtectedModelPath`)
 * and `src/__tests__/modelPreview.test.ts`. **There is no build-time link between them** -- these
 * assertions and those are the link, the same arrangement `PasswordPolicyTest` and
 * `GlbValidationTest` already have. The cases below are deliberately the same cases, so a
 * divergence shows up as a failure on one side rather than as a difference nobody looks for.
 */
class ModelSourceTest {

    private val real =
        "https://firebasestorage.googleapis.com/v0/b/philview-f38b8.firebasestorage.app/o/" +
            "properties%2FtCBn5FndsBBDWnAnb2MM%2Far%2Fwhole.glb" +
            "?alt=media&token=444f46bb-e5c2-465d-b307-04bcfe0f6a3d"

    @Test
    fun `returns the object path and discards the download token`() {
        val path = ModelSource.storageObjectPath(real)
        assertEquals("properties/tCBn5FndsBBDWnAnb2MM/ar/whole.glb", path)
        // The whole point: the credential must not survive into what we hand the SDK.
        assertFalse(path!!.contains("token"))
        assertFalse(path.contains("444f46bb"))
    }

    @Test
    fun `handles the storage host as well as the firebasestorage host`() {
        assertEquals(
            "properties/x/ar/floor_1.glb",
            ModelSource.storageObjectPath(
                "https://storage.googleapis.com/v0/b/bucket/o/properties%2Fx%2Far%2Ffloor_1.glb?alt=media"
            )
        )
    }

    @Test
    fun `returns null rather than an empty path for anything unparseable`() {
        val bad = listOf(
            null,
            "",
            "   ",
            "not a url",
            "gs://bucket/properties/x/ar/whole.glb",
            "http://firebasestorage.googleapis.com/v0/b/b/o/x",
            "https://evil.example.com/v0/b/b/o/properties%2Fx%2Far%2Fwhole.glb",
            "https://firebasestorage.googleapis.com/v0/b/bucket/properties/x"
        )
        for (value in bad) {
            assertNull("expected null for: $value", ModelSource.storageObjectPath(value))
        }
    }

    @Test
    fun `refuses a path that climbs out of the bucket root`() {
        assertNull(
            ModelSource.storageObjectPath(
                "https://firebasestorage.googleapis.com/v0/b/b/o/..%2F..%2Fsecret.glb?alt=media"
            )
        )
    }

    @Test
    fun `matches every AR model under a property whatever the key is called`() {
        // `whole` plus `floor_1..3` exist in production; a new key must be covered the day it is
        // uploaded, not the day someone remembers to widen a list.
        for (key in listOf("whole", "floor_1", "floor_2", "floor_3", "something_new")) {
            assertTrue(key, ModelSource.isProtectedModelPath("properties/abc123/ar/$key.glb"))
        }
    }

    @Test
    fun `does not match the public siblings`() {
        for (path in listOf(
            "properties/abc123/image.png",
            "properties/abc123/gallery/0.jpg",
            "properties/abc123/preview/whole-preview.glb"
        )) {
            assertFalse(path, ModelSource.isProtectedModelPath(path))
        }
    }

    @Test
    fun `does not match another user's private folder`() {
        // Without the shape test, any signed-in caller could name ANY object in the bucket --
        // including `users/{uid}/`, which storage.rules restricts to its owner.
        assertFalse(ModelSource.isProtectedModelPath("users/someoneElse/profile.png"))
        assertFalse(ModelSource.isProtectedModelPath("properties/abc/ar/nested/deep.glb"))
        assertFalse(ModelSource.isProtectedModelPath(""))
        assertFalse(ModelSource.isProtectedModelPath(null))
    }

    @Test
    fun `a non-storage url is not attempted through the sdk`() {
        // `tryAuthenticatedDownload` must reject before touching FirebaseStorage, or this test
        // would need an initialised Firebase app. That it returns false without throwing IS the
        // assertion: the HTTP fallback stays reachable.
        assertFalse(
            ModelSource.tryAuthenticatedDownload(
                "https://example.com/model.glb",
                java.io.File("unused"),
                1_000L
            )
        )
    }
}
