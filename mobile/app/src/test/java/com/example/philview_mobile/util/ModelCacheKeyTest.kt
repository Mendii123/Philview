package com.example.philview_mobile.util

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertTrue
import org.junit.Test

/** B69, second half: the version token in the cache key, and the pruning that keeps it bounded. */
class ModelCacheKeyTest {

    private val url = "https://storage.googleapis.com/bucket/furniture-models/pv-bed-king.glb"

    @Test
    fun `no version keeps the historic name, so existing entries are not orphaned wholesale`() {
        val name = modelCacheFileName(url, version = "", extension = "glb")
        assertTrue(name.endsWith(".glb"))
        assertFalse(name.contains("-"))
    }

    @Test
    fun `a blank version is treated as no version`() {
        assertEquals(
            modelCacheFileName(url, version = "", extension = "glb"),
            modelCacheFileName(url, version = "   ", extension = "glb")
        )
    }

    @Test
    fun `a new version produces a different file - the whole point of the row`() {
        val v1 = modelCacheFileName(url, version = "2026-08-24T10:00:00.000Z", extension = "glb")
        val v2 = modelCacheFileName(url, version = "2026-09-01T10:00:00.000Z", extension = "glb")
        assertNotEquals(v1, v2)
    }

    @Test
    fun `the same version is stable, so an unchanged catalog is a cache hit`() {
        assertEquals(
            modelCacheFileName(url, version = "2026-09-01T10:00:00.000Z", extension = "glb"),
            modelCacheFileName(url, version = "2026-09-01T10:00:00.000Z", extension = "glb")
        )
    }

    @Test
    fun `different urls never collide even at the same version`() {
        val other = "https://storage.googleapis.com/bucket/furniture-models/pv-sofa.glb"
        assertNotEquals(
            modelCacheFileName(url, version = "v1", extension = "glb"),
            modelCacheFileName(other, version = "v1", extension = "glb")
        )
    }

    @Test
    fun `an older version of the same url is superseded`() {
        val old = modelCacheFileName(url, version = "old", extension = "glb")
        val current = modelCacheFileName(url, version = "new", extension = "glb")
        assertTrue(isSupersededCacheEntry(old, url, current))
    }

    @Test
    fun `the current file is never superseded by itself`() {
        val current = modelCacheFileName(url, version = "new", extension = "glb")
        assertFalse(isSupersededCacheEntry(current, url, current))
    }

    @Test
    fun `an unversioned entry for the same url is superseded once a version appears`() {
        val legacy = modelCacheFileName(url, version = "", extension = "glb")
        val current = modelCacheFileName(url, version = "new", extension = "glb")
        assertTrue(isSupersededCacheEntry(legacy, url, current))
    }

    @Test
    fun `an entry for a different url is never superseded`() {
        val other = "https://storage.googleapis.com/bucket/furniture-models/pv-sofa.glb"
        val otherFile = modelCacheFileName(other, version = "old", extension = "glb")
        val current = modelCacheFileName(url, version = "new", extension = "glb")
        assertFalse(isSupersededCacheEntry(otherFile, url, current))
    }

    @Test
    fun `an in-flight download temp file is never pruned`() {
        val current = modelCacheFileName(url, version = "new", extension = "glb")
        val inFlight = modelCacheFileName(url, version = "old", extension = "glb") + ".download"
        assertFalse(isSupersededCacheEntry(inFlight, url, current))
    }
}
