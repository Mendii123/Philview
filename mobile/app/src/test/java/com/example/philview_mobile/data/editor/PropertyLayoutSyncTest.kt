package com.example.philview_mobile.data.editor

import com.example.philview_mobile.domain.editor.model.PropertyLayoutDocument
import java.io.IOException
import kotlinx.coroutines.delay
import kotlinx.coroutines.runBlocking
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertSame
import org.junit.Assert.assertTrue
import org.junit.Assert.fail
import org.junit.Test

/**
 * Covers B33 (a failed cloud save must be reportable, not silently swallowed) and
 * B34 (a failed load must be distinguishable from "this user has no saved layout").
 */
class PropertyLayoutSyncTest {

    private fun document(propertyId: String = "prop-1") = PropertyLayoutDocument(
        layoutId = "user-1::$propertyId",
        propertyId = propertyId,
        propertyAssetVersion = 1,
        lastActiveFloorId = "whole",
        createdAtEpochMs = 1_000L,
        updatedAtEpochMs = 2_000L,
        floors = emptyList()
    )

    private class FakeLayoutStore(
        var stored: PropertyLayoutDocument? = null,
        var loadError: Throwable? = null,
        var saveError: Throwable? = null,
        /** How long the write takes to be acknowledged -- a slow or absent network. */
        var saveDelayMs: Long = 0L
    ) : LayoutStore {
        var loadCount = 0
        var saveCount = 0

        override suspend fun load(userId: String, propertyId: String): PropertyLayoutDocument? {
            loadCount++
            loadError?.let { throw it }
            return stored
        }

        override suspend fun save(userId: String, document: PropertyLayoutDocument) {
            saveCount++
            if (saveDelayMs > 0) delay(saveDelayMs)
            saveError?.let { throw it }
            stored = document
        }
    }

    // ---------- save (B33) ----------

    @Test
    fun `save throws when the cloud write fails`() = runBlocking {
        val local = FakeLayoutStore()
        val cloud = FakeLayoutStore(saveError = IOException("PERMISSION_DENIED"))
        val sync = PropertyLayoutSync(local = local, cloud = cloud)

        try {
            sync.save("user-1", document())
            fail("Expected a cloud save failure to be reported to the caller")
        } catch (expected: LayoutCloudSaveException) {
            assertTrue(expected.cause is IOException)
        }
    }

    @Test
    fun `save keeps the local copy even when the cloud write fails`() = runBlocking {
        val local = FakeLayoutStore()
        val cloud = FakeLayoutStore(saveError = IOException("offline"))
        val sync = PropertyLayoutSync(local = local, cloud = cloud)

        runCatching { sync.save("user-1", document()) }

        assertNotNull("the customer's work must survive a failed cloud sync", local.stored)
    }

    @Test
    fun `save writes both stores when the cloud write succeeds`() = runBlocking {
        val local = FakeLayoutStore()
        val cloud = FakeLayoutStore()
        val sync = PropertyLayoutSync(local = local, cloud = cloud)

        val outcome = sync.save("user-1", document())

        assertEquals(1, local.saveCount)
        assertEquals(1, cloud.saveCount)
        assertEquals(LayoutSaveOutcome.SYNCED, outcome)
    }

    /**
     * Bench, 2026-09-28: "takes long to save". Firestore's write only completes when the SERVER
     * acknowledges it, so on weak mobile data the Save spinner waited on the network -- offline, for
     * ever -- although the layout was already on the phone and Firestore keeps the write queued
     * and sends it itself. The wait is now bounded.
     */
    @Test
    fun `save stops waiting for a slow network and reports the layout queued`() = runBlocking {
        val local = FakeLayoutStore()
        val cloud = FakeLayoutStore(saveDelayMs = 60_000L)
        val sync = PropertyLayoutSync(local = local, cloud = cloud, cloudAckTimeoutMs = 50L)

        val started = System.nanoTime()
        val outcome = sync.save("user-1", document())
        val waitedMs = (System.nanoTime() - started) / 1_000_000

        assertEquals(LayoutSaveOutcome.QUEUED, outcome)
        assertNotNull("the device copy is written before the network is awaited", local.stored)
        assertTrue("waited ${waitedMs}ms for a 60s acknowledgement", waitedMs < 5_000)
    }

    @Test
    fun `a failure that arrives inside the wait is still reported`() = runBlocking {
        val cloud = FakeLayoutStore(saveError = IOException("PERMISSION_DENIED"), saveDelayMs = 10L)
        val sync = PropertyLayoutSync(local = FakeLayoutStore(), cloud = cloud, cloudAckTimeoutMs = 5_000L)

        try {
            sync.save("user-1", document())
            fail("A rejected write must not be reported as queued")
        } catch (expected: LayoutCloudSaveException) {
            assertTrue(expected.cause is IOException)
        }
    }

    @Test
    fun `save skips the cloud for a blank user id`() = runBlocking {
        val local = FakeLayoutStore()
        val cloud = FakeLayoutStore(saveError = IOException("should never be called"))
        val sync = PropertyLayoutSync(local = local, cloud = cloud)

        val outcome = sync.save("", document())

        assertEquals(0, cloud.saveCount)
        assertEquals(1, local.saveCount)
        assertEquals(LayoutSaveOutcome.DEVICE_ONLY, outcome)
    }

    // ---------- load (B34) ----------

    @Test
    fun `load returns the local layout without querying the cloud`() = runBlocking {
        val saved = document()
        val local = FakeLayoutStore(stored = saved)
        val cloud = FakeLayoutStore()
        val sync = PropertyLayoutSync(local = local, cloud = cloud)

        val result = sync.load("user-1", "prop-1")

        assertSame(saved, result.data)
        assertNull(result.error)
        assertEquals(0, cloud.loadCount)
    }

    @Test
    fun `load falls back to the cloud when there is no local layout`() = runBlocking {
        val saved = document()
        val local = FakeLayoutStore(stored = null)
        val cloud = FakeLayoutStore(stored = saved)
        val sync = PropertyLayoutSync(local = local, cloud = cloud)

        val result = sync.load("user-1", "prop-1")

        assertSame(saved, result.data)
        assertNull(result.error)
    }

    @Test
    fun `load reports no layout when neither store has one`() = runBlocking {
        val sync = PropertyLayoutSync(local = FakeLayoutStore(), cloud = FakeLayoutStore())

        val result = sync.load("user-1", "prop-1")

        assertNull(result.data)
        assertNull("absence is not an error", result.error)
    }

    @Test
    fun `load surfaces a cloud failure instead of reporting no layout`() = runBlocking {
        val failure = IOException("PERMISSION_DENIED")
        val local = FakeLayoutStore(stored = null)
        val cloud = FakeLayoutStore(loadError = failure)
        val sync = PropertyLayoutSync(local = local, cloud = cloud)

        val result = sync.load("user-1", "prop-1")

        assertNull(result.data)
        assertSame(
            "a failed load must never look like 'no saved layout' — that overwrites real work",
            failure,
            result.error
        )
    }

    @Test
    fun `load recovers from the cloud when the local cache is unreadable`() = runBlocking {
        val saved = document()
        val local = FakeLayoutStore(loadError = IllegalStateException("corrupt json"))
        val cloud = FakeLayoutStore(stored = saved)
        val sync = PropertyLayoutSync(local = local, cloud = cloud)

        val result = sync.load("user-1", "prop-1")

        assertSame("a bad local cache must not hide the real layout", saved, result.data)
        assertNull(result.error)
        assertEquals(1, cloud.loadCount)
    }

    @Test
    fun `load reports no layout when the local cache is unreadable and the cloud has none`() =
        runBlocking {
            val local = FakeLayoutStore(loadError = IllegalStateException("corrupt json"))
            val cloud = FakeLayoutStore(stored = null)
            val sync = PropertyLayoutSync(local = local, cloud = cloud)

            val result = sync.load("user-1", "prop-1")

            assertNull(result.data)
            assertNull("nothing exists to overwrite, so this is absence, not failure", result.error)
        }

    @Test
    fun `load surfaces the cloud failure when the local cache is also unreadable`() = runBlocking {
        val cloudFailure = IOException("PERMISSION_DENIED")
        val local = FakeLayoutStore(loadError = IllegalStateException("corrupt json"))
        val cloud = FakeLayoutStore(loadError = cloudFailure)
        val sync = PropertyLayoutSync(local = local, cloud = cloud)

        val result = sync.load("user-1", "prop-1")

        assertNull(result.data)
        assertSame(cloudFailure, result.error)
    }

    @Test
    fun `load reports no layout for a blank user id without touching either store`() = runBlocking {
        val local = FakeLayoutStore(loadError = IOException("should never be called"))
        val cloud = FakeLayoutStore(loadError = IOException("should never be called"))
        val sync = PropertyLayoutSync(local = local, cloud = cloud)

        val result = sync.load("", "prop-1")

        assertNull(result.data)
        assertNull(result.error)
    }
}
