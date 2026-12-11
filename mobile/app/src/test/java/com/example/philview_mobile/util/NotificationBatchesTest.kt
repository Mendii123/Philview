package com.example.philview_mobile.util

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class NotificationBatchesTest {
    @Test
    fun `splits a long inbox into batches under the Firestore cap`() {
        val ids = (1..1000).map { "n$it" }
        val batches = notificationBatches(ids)
        assertEquals(listOf(450, 450, 100), batches.map { it.size })
        assertTrue(batches.all { it.size < 500 })
    }

    @Test
    fun `drops blanks and duplicates`() {
        assertEquals(listOf(listOf("a", "b")), notificationBatches(listOf("a", "", "b", "a")))
    }

    @Test
    fun `an empty inbox commits nothing`() {
        assertEquals(emptyList<List<String>>(), notificationBatches(emptyList()))
    }
}
