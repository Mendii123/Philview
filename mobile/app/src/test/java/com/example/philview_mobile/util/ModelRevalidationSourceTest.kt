package com.example.philview_mobile.util

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File

/**
 * B87 tripwires on the two files the pure rules in `ModelCacheRevalidation.kt` cannot reach.
 *
 * `ArViewerScreen` has no seam (see DEVELOPER_GUIDE.md, Screen & Data Pattern), so the one property that
 * matters most about its revalidation -- **it never contacts the model's URL to ask whether the
 * model changed** -- is pinned here as text, the same way `TypographyFamilyTest` pins `Type.kt`.
 * The URL is a published download-token URL: once the token is rotated a `HEAD` to it returns
 * 403, which is exactly how a re-uploaded model stopped being able to reach a cached device.
 *
 * Comments are stripped first, and a control proves the stripper works, because the screen's own
 * documentation explains the `HEAD` it no longer sends.
 */
class ModelRevalidationSourceTest {

    private val moduleDir = File(System.getProperty("user.dir") ?: ".")

    private fun source(relative: String): String {
        val f = File(moduleDir, "src/main/java/com/example/philview_mobile/$relative")
        assertTrue("$relative not found at ${f.absolutePath}", f.exists())
        return stripComments(f.readText())
    }

    private fun stripComments(text: String): String =
        text
            .replace(Regex("/\\*[\\s\\S]*?\\*/"), " ")
            .replace(Regex("//[^\\n]*"), " ")

    private fun String.countOf(needle: String): Int = windowed(needle.length) { it == needle }.count { it }

    @Test
    fun `control - the stripper removes code quoted only in prose`() {
        assertEquals(0, stripComments("/* requestMethod = \"HEAD\" */").countOf("\"HEAD\""))
        assertEquals(0, stripComments("// If-None-Match used to go here").countOf("If-None-Match"))
        assertEquals(1, stripComments("connection.requestMethod = \"HEAD\"").countOf("\"HEAD\""))
    }

    @Test
    fun `the AR viewer sends no conditional request to a model url`() {
        val screen = source("ui/screens/ArViewerScreen.kt")
        assertFalse("ArViewerScreen must not send a HEAD to a model url", screen.contains("\"HEAD\""))
        assertFalse("ArViewerScreen must not send If-None-Match", screen.contains("If-None-Match"))
    }

    @Test
    fun `the AR viewer revalidates through storage metadata`() {
        val screen = source("ui/screens/ArViewerScreen.kt")
        assertTrue(
            "ArViewerScreen should read Storage metadata to revalidate",
            screen.contains("ModelSource.readObjectVersion(")
        )
        assertTrue(
            "ArViewerScreen should decide through the pure rules",
            screen.contains("resolveModelRevalidation(")
        )
    }

    @Test
    fun `metadata and download resolve the storage reference the same way`() {
        // One resolution path, so revalidation can never ask about a different object than the
        // one the SDK download fetched.
        val modelSource = source("util/ModelSource.kt")
        assertEquals(
            "ModelSource should resolve a StorageReference in exactly one place",
            1,
            modelSource.countOf("FirebaseStorage.getInstance()")
        )
    }
}
