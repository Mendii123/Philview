package com.example.philview_mobile.util

import org.junit.Assert.assertEquals
import org.junit.Test

/** The floor the 3D editor opens on -- the rule PropertyDetailScreen always used, now shared. */
class EditorFloorTest {
    @Test
    fun `floor_1 wins when present`() {
        assertEquals("floor_1", defaultEditorFloorId(setOf("floor_2", "floor_1", "whole"), stories = 2))
    }

    @Test
    fun `a multi-storey property without floor_1 opens its first floor model`() {
        assertEquals("floor_2", defaultEditorFloorId(setOf("floor_3", "floor_2"), stories = 3))
    }

    @Test
    fun `a single-storey property or one with no floor models opens the whole model`() {
        assertEquals("whole", defaultEditorFloorId(setOf("floor_2"), stories = 1))
        assertEquals("whole", defaultEditorFloorId(emptySet(), stories = 2))
    }
}
