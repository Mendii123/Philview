package com.example.philview_mobile.util

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class ParcelVisibilityTest {
    @Test
    fun aFullEstateFilterIsBoundedWithoutDroppingOrDuplicatingParcels() {
        val painted = (1..218).associate { "lot-$it" to true }
        val requested = painted.mapValues { false }
        val batches = parcelVisibilityBatches(painted, requested)
        assertTrue(batches.all { it.size <= PARCEL_VISIBILITY_UPDATES_PER_FRAME })
        assertEquals(requested.keys.toList(), batches.flatten().map { it.id })
        val applied = painted.toMutableMap()
        batches.flatten().forEach { applied[it.id] = it.shown }
        assertEquals(requested, applied)
    }

    @Test
    fun aRapidFilterReversalRepairsOnlyChangesAlreadyPainted() {
        val original = (1..40).associate { "lot-$it" to true }
        val firstRequest = original.mapValues { false }
        val partial = original.toMutableMap()
        val firstBatch = parcelVisibilityBatches(partial, firstRequest).first()
        firstBatch.forEach { partial[it.id] = it.shown }
        val reversal = parcelVisibilityBatches(partial, original).flatten()
        assertEquals(firstBatch.map { it.id }, reversal.map { it.id })
        reversal.forEach { partial[it.id] = it.shown }
        assertEquals(original, partial)
    }

    @Test
    fun unchangedParcelsAreNotSentBackToTheSdkAndNewParcelsAreIncluded() {
        val painted = mapOf("kept" to true, "hidden" to false)
        val requested = linkedMapOf("kept" to true, "hidden" to false, "new" to true)
        assertEquals(listOf(ParcelVisibilityUpdate("new", true)), parcelVisibilityBatches(painted, requested).flatten())
        assertEquals(mapOf("kept" to true, "hidden" to false), painted)
        assertEquals(3, requested.size)
    }
}
