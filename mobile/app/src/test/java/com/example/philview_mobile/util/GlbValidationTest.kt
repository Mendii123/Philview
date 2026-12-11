package com.example.philview_mobile.util

import java.io.File
import java.nio.ByteBuffer
import java.nio.ByteOrder
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * Covers [checkGlbHeader] and [readGlbCheck].
 *
 * These rules used to live as a private `looksLikeGlb()` inside `ArViewerScreen`, where the
 * codebase's no-ViewModel architecture left no seam to test them through. The AR path had them
 * and the two editor paths (`ModelBinaryCache`) had nothing at all, so the same bad response was
 * caught in one place and cached as a model in the other.
 */
class GlbValidationTest {

    // ---- checkGlbHeader: the pure rules -------------------------------------------------

    @Test
    fun `a well-formed glb header is accepted`() {
        assertEquals(GlbCheck.Valid, checkGlbHeader(glbHeader(), fileLength = 512L))
    }

    @Test
    fun `an html error page is rejected for its magic number`() {
        // The failure this whole function exists for: a 200 response whose body is an error page.
        val header = "<!DOCTYPE html>".toByteArray(Charsets.US_ASCII).copyOf(12)

        val reason = rejectionReason(checkGlbHeader(header, fileLength = 512L))

        assertTrue("expected the reason to name the magic, was: $reason", reason.contains("magic"))
    }

    @Test
    fun `magic is checked before version so a non-glb never reports a version problem`() {
        val header = glbHeader(magic = 0x00000000, version = 1)

        val reason = rejectionReason(checkGlbHeader(header, fileLength = 512L))

        assertTrue("expected magic, not version, was: $reason", reason.contains("magic"))
    }

    @Test
    fun `glb version 1 is rejected`() {
        val reason = rejectionReason(checkGlbHeader(glbHeader(version = 1), fileLength = 512L))

        assertTrue("expected the reason to name the version, was: $reason", reason.contains("version"))
    }

    @Test
    fun `glb version 2 is accepted`() {
        assertEquals(GlbCheck.Valid, checkGlbHeader(glbHeader(version = 2), fileLength = 512L))
    }

    @Test
    fun `a declared length of zero is rejected`() {
        val result = checkGlbHeader(glbHeader(declaredLength = 0L), fileLength = 512L)

        assertTrue(result is GlbCheck.Rejected)
    }

    @Test
    fun `a declared length longer than the file is rejected as truncated`() {
        // A download cut short mid-transfer: the header still claims the full size.
        val result = checkGlbHeader(glbHeader(declaredLength = 900L), fileLength = 512L)

        assertTrue(result is GlbCheck.Rejected)
    }

    @Test
    fun `a declared length equal to the file is accepted`() {
        assertEquals(GlbCheck.Valid, checkGlbHeader(glbHeader(declaredLength = 512L), fileLength = 512L))
    }

    @Test
    fun `a declared length shorter than the file is accepted`() {
        // Trailing bytes after the declared payload are tolerated, as the AR path always has.
        assertEquals(GlbCheck.Valid, checkGlbHeader(glbHeader(declaredLength = 400L), fileLength = 512L))
    }

    @Test
    fun `a file shorter than a header is rejected`() {
        val result = checkGlbHeader(glbHeader(), fileLength = 11L)

        assertTrue(result is GlbCheck.Rejected)
    }

    @Test
    fun `a file of exactly twelve bytes is accepted`() {
        assertEquals(GlbCheck.Valid, checkGlbHeader(glbHeader(declaredLength = 12L), fileLength = 12L))
    }

    @Test
    fun `a file larger than the cap is rejected`() {
        val result = checkGlbHeader(glbHeader(), fileLength = GLB_MAX_BYTES + 1L)

        assertTrue(result is GlbCheck.Rejected)
    }

    @Test
    fun `a file of exactly the cap is accepted`() {
        val result = checkGlbHeader(
            glbHeader(declaredLength = GLB_MAX_BYTES),
            fileLength = GLB_MAX_BYTES
        )

        assertEquals(GlbCheck.Valid, result)
    }

    @Test
    fun `a header shorter than twelve bytes is rejected`() {
        val result = checkGlbHeader(ByteArray(8), fileLength = 512L)

        assertTrue(result is GlbCheck.Rejected)
    }

    @Test
    fun `a declared length near four gigabytes stays unsigned`() {
        // TRIPWIRE. The declared length is a uint32. Read as a signed Int, 0xFFFFFFFF becomes -1,
        // which still gets rejected -- but as "zero or negative" rather than "longer than the
        // file", so the bug hides behind a passing rejection. Pin the reason, not just the verdict.
        val reason = rejectionReason(
            checkGlbHeader(glbHeader(declaredLength = 0xFFFFFFFFL), fileLength = 512L)
        )

        assertTrue("expected the full unsigned value in: $reason", reason.contains("4294967295"))
    }

    // ---- readGlbCheck: the same rules against a real file -------------------------------

    @Test
    fun `readGlbCheck accepts a real glb file on disk`() {
        val file = tempFileOf(glbHeader(declaredLength = 64L) + ByteArray(52))

        assertEquals(GlbCheck.Valid, readGlbCheck(file, GLB_MAX_BYTES))
    }

    @Test
    fun `readGlbCheck rejects an html error page on disk`() {
        val file = tempFileOf("<!DOCTYPE html><title>404</title>".toByteArray(Charsets.US_ASCII))

        assertTrue(readGlbCheck(file, GLB_MAX_BYTES) is GlbCheck.Rejected)
    }

    @Test
    fun `readGlbCheck rejects an empty file`() {
        assertTrue(readGlbCheck(tempFileOf(ByteArray(0)), GLB_MAX_BYTES) is GlbCheck.Rejected)
    }

    @Test
    fun `readGlbCheck rejects a file that does not exist`() {
        val missing = File(System.getProperty("java.io.tmpdir"), "philview-absent-${System.nanoTime()}.glb")

        assertTrue(readGlbCheck(missing, GLB_MAX_BYTES) is GlbCheck.Rejected)
    }

    // ---- helpers -------------------------------------------------------------------------

    private fun glbHeader(
        magic: Int = 0x46546C67,
        version: Int = 2,
        declaredLength: Long = 512L
    ): ByteArray = ByteBuffer.allocate(12)
        .order(ByteOrder.LITTLE_ENDIAN)
        .putInt(magic)
        .putInt(version)
        .putInt(declaredLength.toInt())
        .array()

    private fun rejectionReason(check: GlbCheck): String {
        assertTrue("expected a rejection, got $check", check is GlbCheck.Rejected)
        return (check as GlbCheck.Rejected).reason
    }

    private fun tempFileOf(bytes: ByteArray): File =
        File.createTempFile("philview-glb-test", ".glb").apply {
            deleteOnExit()
            writeBytes(bytes)
        }
}
