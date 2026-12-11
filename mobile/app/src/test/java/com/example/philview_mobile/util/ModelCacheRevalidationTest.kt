package com.example.philview_mobile.util

import java.io.File
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * AR model cache revalidation, B69 and then B87.
 *
 * B69 made a cached model ask "has this changed?" with a conditional `HEAD` to the model's URL.
 * B87 moved that question to Storage object **metadata** read through the SDK, because the URL is
 * a published download-token URL: once the token is rotated that `HEAD` gets a 403, the old
 * `resolveRevalidationOutcome` mapped a 403 to "keep", and a re-uploaded model could never again
 * reach a device that had cached the old one.
 *
 * The rules that matter, each pinned below:
 * + **any failure to read metadata keeps the cached file** -- offline AR must still render;
 * + a URL that is not a Storage object is **never contacted** for revalidation at all;
 * + an entry with **no validator of any kind is refetched once** (B69's self-heal, unchanged);
 * + a legacy entry holding only a B69 `ETag` **migrates without a download unless its bytes are
 *   provably different** from the current object;
 * + a validator is recorded after a download only if it can describe the bytes on disk.
 */
class ModelCacheRevalidationTest {

    private val v1 = ModelObjectVersion(generation = "1700000000000001", md5Hash = "kAFQmDzST7DWlj99KOF/cg==")
    private val v2 = ModelObjectVersion(generation = "1700000000000002", md5Hash = "1B2M2Y8AsgTpgAmY7PhCfg==")

    private val nothingStored = StoredModelValidator(version = null, hasLegacyETag = false)
    private val legacyOnly = StoredModelValidator(version = null, hasLegacyETag = true)
    private val current = StoredModelValidator(version = v1, hasLegacyETag = false)

    /** A cached-file hasher that fails the test if it is ever asked for. */
    private val mustNotHash: () -> String? = { throw AssertionError("the cached file must not be hashed here") }

    // ---- planModelRevalidation ------------------------------------------------------------

    @Test
    fun `no usable cache file means a plain download whatever is stored beside it`() {
        for (stored in listOf(nothingStored, legacyOnly, current)) {
            for (isStorageObject in listOf(true, false)) {
                assertEquals(
                    ModelRevalidationPlan.Download,
                    planModelRevalidation(hasUsableCacheFile = false, isStorageObject = isStorageObject, stored = stored)
                )
            }
        }
    }

    @Test
    fun `a url that is not a storage object is served from cache and never contacted`() {
        // B87: the only way to revalidate such a url would be to contact it, and it carries its
        // own credential. Whatever is stored beside it, the answer is the same.
        for (stored in listOf(nothingStored, legacyOnly, current)) {
            assertEquals(
                ModelRevalidationPlan.ServeCachedUnchecked,
                planModelRevalidation(hasUsableCacheFile = true, isStorageObject = false, stored = stored)
            )
        }
    }

    @Test
    fun `a cache file with a recorded generation is revalidated against it`() {
        assertEquals(
            ModelRevalidationPlan.Revalidate(v1),
            planModelRevalidation(hasUsableCacheFile = true, isStorageObject = true, stored = current)
        )
    }

    @Test
    fun `a recorded generation wins over a leftover legacy etag`() {
        assertEquals(
            ModelRevalidationPlan.Revalidate(v1),
            planModelRevalidation(
                hasUsableCacheFile = true,
                isStorageObject = true,
                stored = StoredModelValidator(version = v1, hasLegacyETag = true)
            )
        )
    }

    @Test
    fun `an entry holding only a B69 etag is migrated rather than refetched`() {
        assertEquals(
            ModelRevalidationPlan.AdoptLegacyEntry,
            planModelRevalidation(hasUsableCacheFile = true, isStorageObject = true, stored = legacyOnly)
        )
    }

    @Test
    fun `a cache file with no validator at all is refetched once - the B69 self-heal`() {
        assertEquals(
            ModelRevalidationPlan.RefetchUnconditional,
            planModelRevalidation(hasUsableCacheFile = true, isStorageObject = true, stored = nothingStored)
        )
    }

    // ---- resolveModelRevalidation: the steady state -----------------------------------------

    @Test
    fun `metadata that could not be read keeps the cached file so offline AR still renders`() {
        val decision = resolveModelRevalidation(storedVersion = v1, remote = null, cachedFileMd5 = mustNotHash)
        assertEquals(ModelRevalidationOutcome.KEEP_CACHED, decision.outcome)
        assertEquals(ModelRevalidationReason.METADATA_UNAVAILABLE, decision.reason)
        assertNull(decision.record)
    }

    @Test
    fun `an unchanged generation keeps the cached file and records nothing`() {
        val decision = resolveModelRevalidation(
            storedVersion = v1,
            remote = v1.copy(),
            cachedFileMd5 = mustNotHash
        )
        assertEquals(ModelRevalidationOutcome.KEEP_CACHED, decision.outcome)
        assertEquals(ModelRevalidationReason.GENERATION_UNCHANGED, decision.reason)
        assertNull(decision.record)
    }

    @Test
    fun `a new generation with different bytes replaces the cached file`() {
        val decision = resolveModelRevalidation(storedVersion = v1, remote = v2, cachedFileMd5 = mustNotHash)
        assertEquals(ModelRevalidationOutcome.REPLACE_CACHED, decision.outcome)
        assertEquals(ModelRevalidationReason.GENERATION_CHANGED, decision.reason)
        assertNull(decision.record)
    }

    @Test
    fun `a new generation is stale when either side has no md5 to compare`() {
        val cases = listOf(
            v1.copy(md5Hash = null) to v2,
            v1 to v2.copy(md5Hash = null),
            v1.copy(md5Hash = null) to v2.copy(md5Hash = null)
        )
        for ((stored, remote) in cases) {
            val decision = resolveModelRevalidation(storedVersion = stored, remote = remote, cachedFileMd5 = mustNotHash)
            assertEquals(ModelRevalidationOutcome.REPLACE_CACHED, decision.outcome)
        }
    }

    @Test
    fun `a re-upload of identical bytes keeps the cached file and records the new generation`() {
        val sameBytes = v2.copy(md5Hash = v1.md5Hash)
        val decision = resolveModelRevalidation(storedVersion = v1, remote = sameBytes, cachedFileMd5 = mustNotHash)
        assertEquals(ModelRevalidationOutcome.KEEP_CACHED, decision.outcome)
        assertEquals(ModelRevalidationReason.SAME_BYTES_NEW_GENERATION, decision.reason)
        assertEquals(sameBytes, decision.record)
    }

    // ---- resolveModelRevalidation: migrating a legacy ETag-only entry -------------------------

    @Test
    fun `a legacy entry whose bytes match the current object adopts its generation without a download`() {
        val decision = resolveModelRevalidation(storedVersion = null, remote = v1, cachedFileMd5 = { v1.md5Hash })
        assertEquals(ModelRevalidationOutcome.KEEP_CACHED, decision.outcome)
        assertEquals(ModelRevalidationReason.LEGACY_PROVEN_SAME, decision.reason)
        assertEquals(v1, decision.record)
    }

    @Test
    fun `a legacy entry whose bytes provably differ is replaced`() {
        val decision = resolveModelRevalidation(storedVersion = null, remote = v1, cachedFileMd5 = { v2.md5Hash })
        assertEquals(ModelRevalidationOutcome.REPLACE_CACHED, decision.outcome)
        assertEquals(ModelRevalidationReason.LEGACY_PROVEN_DIFFERENT, decision.reason)
        assertNull(decision.record)
    }

    @Test
    fun `a legacy entry that cannot be proven either way is kept and adopts the generation`() {
        // No md5 on the object: nothing to compare, so do not hash the file for nothing.
        val noRemoteMd5 = resolveModelRevalidation(
            storedVersion = null,
            remote = v1.copy(md5Hash = null),
            cachedFileMd5 = mustNotHash
        )
        assertEquals(ModelRevalidationOutcome.KEEP_CACHED, noRemoteMd5.outcome)
        assertEquals(ModelRevalidationReason.LEGACY_UNPROVEN, noRemoteMd5.reason)
        assertEquals(v1.copy(md5Hash = null), noRemoteMd5.record)

        // The cached file could not be read to hash it.
        val unhashable = resolveModelRevalidation(storedVersion = null, remote = v1, cachedFileMd5 = { null })
        assertEquals(ModelRevalidationOutcome.KEEP_CACHED, unhashable.outcome)
        assertEquals(ModelRevalidationReason.LEGACY_UNPROVEN, unhashable.reason)
        assertEquals(v1, unhashable.record)
    }

    @Test
    fun `a legacy entry with unreadable metadata is kept, records nothing and is not hashed`() {
        // Records nothing on purpose: the migration simply runs again on the next launch.
        val decision = resolveModelRevalidation(storedVersion = null, remote = null, cachedFileMd5 = mustNotHash)
        assertEquals(ModelRevalidationOutcome.KEEP_CACHED, decision.outcome)
        assertEquals(ModelRevalidationReason.METADATA_UNAVAILABLE, decision.reason)
        assertNull(decision.record)
    }

    @Test
    fun `md5 comparison ignores surrounding whitespace but not case`() {
        val padded = resolveModelRevalidation(storedVersion = null, remote = v1, cachedFileMd5 = { " ${v1.md5Hash}\n" })
        assertEquals(ModelRevalidationReason.LEGACY_PROVEN_SAME, padded.reason)

        // Base64 is case-sensitive: a case-folded digest is a different digest.
        val folded = resolveModelRevalidation(storedVersion = null, remote = v1, cachedFileMd5 = { v1.md5Hash!!.lowercase() })
        assertEquals(ModelRevalidationReason.LEGACY_PROVEN_DIFFERENT, folded.reason)
    }

    // ---- validatorAfterDownload ------------------------------------------------------------

    @Test
    fun `a download records the metadata when its bytes match it`() {
        assertEquals(v1, validatorAfterDownload(remote = v1, downloadedMd5 = v1.md5Hash))
    }

    @Test
    fun `a download records nothing when metadata could not be read`() {
        assertNull(validatorAfterDownload(remote = null, downloadedMd5 = v1.md5Hash))
    }

    @Test
    fun `a download whose bytes do not match the metadata records nothing`() {
        // The object changed between the download and the metadata read, or the bytes are not the
        // object's. Recording the generation would pin old bytes to a new version for good; recording
        // nothing costs one more download next launch. That is the safe direction.
        assertNull(validatorAfterDownload(remote = v1, downloadedMd5 = v2.md5Hash))
    }

    @Test
    fun `a download is recorded on the metadata's word when there is nothing to compare`() {
        assertEquals(v1.copy(md5Hash = null), validatorAfterDownload(remote = v1.copy(md5Hash = null), downloadedMd5 = null))
        assertEquals(v1, validatorAfterDownload(remote = v1, downloadedMd5 = null))
    }

    // ---- modelObjectVersionOf ---------------------------------------------------------------

    @Test
    fun `metadata with no generation is not a version`() {
        assertNull(modelObjectVersionOf(generation = null, md5Hash = "x"))
        assertNull(modelObjectVersionOf(generation = "   ", md5Hash = "x"))
    }

    @Test
    fun `metadata fields are trimmed and a blank md5 is absent`() {
        assertEquals(ModelObjectVersion("17", null), modelObjectVersionOf(generation = " 17 ", md5Hash = "  "))
        assertEquals(ModelObjectVersion("17", "abc="), modelObjectVersionOf(generation = "17", md5Hash = " abc= "))
    }

    // ---- the sidecar file ---------------------------------------------------------------------

    @Test
    fun `a stored version round-trips with and without an md5`() {
        assertEquals(v1, parseModelObjectVersion(encodeModelObjectVersion(v1)))
        val noMd5 = v1.copy(md5Hash = null)
        assertEquals(noMd5, parseModelObjectVersion(encodeModelObjectVersion(noMd5)))
    }

    @Test
    fun `base64 padding in the md5 survives the round trip`() {
        // The md5 ends in "==", and the format is key=value: split on the FIRST '=' only.
        val parsed = parseModelObjectVersion(encodeModelObjectVersion(v2))
        assertEquals("1B2M2Y8AsgTpgAmY7PhCfg==", parsed?.md5Hash)
    }

    @Test
    fun `a sidecar is read regardless of line endings and unknown keys`() {
        assertEquals(
            ModelObjectVersion("42", "abc="),
            parseModelObjectVersion("future=1\r\ngeneration=42\r\nmd5=abc=\r\n")
        )
    }

    @Test
    fun `an absent, blank or generation-less sidecar is no version`() {
        assertNull(parseModelObjectVersion(null))
        assertNull(parseModelObjectVersion(""))
        assertNull(parseModelObjectVersion("   \n"))
        assertNull(parseModelObjectVersion("md5=abc="))
        // A B69 sidecar held a bare ETag; it must never be mistaken for a generation.
        assertNull(parseModelObjectVersion("\"b5a1a0a4c3e1\""))
    }

    // ---- md5Base64 ----------------------------------------------------------------------------

    @Test
    fun `md5 is the base64 digest storage metadata reports`() {
        // Known vectors, the same encoding Cloud Storage uses for `md5Hash`.
        val empty = tempFileWith(ByteArray(0))
        val abc = tempFileWith("abc".toByteArray(Charsets.US_ASCII))
        try {
            assertEquals("1B2M2Y8AsgTpgAmY7PhCfg==", md5Base64(empty))
            assertEquals("kAFQmDzST7DWlj99KOF/cg==", md5Base64(abc))
        } finally {
            empty.delete()
            abc.delete()
        }
    }

    @Test
    fun `md5 of a file that cannot be read is null, not a digest of nothing`() {
        val missing = File(System.getProperty("java.io.tmpdir"), "philview-no-such-model-${System.nanoTime()}.glb")
        assertFalse(missing.exists())
        assertNull(md5Base64(missing))
    }

    @Test
    fun `md5 streams a file larger than one read buffer`() {
        val bytes = ByteArray(200_000) { (it % 251).toByte() }
        val file = tempFileWith(bytes)
        try {
            val expected = java.util.Base64.getEncoder()
                .encodeToString(java.security.MessageDigest.getInstance("MD5").digest(bytes))
            assertEquals(expected, md5Base64(file))
            assertTrue(expected.endsWith("=="))
        } finally {
            file.delete()
        }
    }

    private fun tempFileWith(bytes: ByteArray): File =
        File.createTempFile("philview-md5-", ".bin").apply { writeBytes(bytes) }
}
