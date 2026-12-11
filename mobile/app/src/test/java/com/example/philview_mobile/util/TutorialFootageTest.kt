package com.example.philview_mobile.util

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

/** Bench, 2026-10-03: the intro shows the real AR placement and Unity furnishing, like web's homepage. */
class TutorialFootageTest {
    @Test
    fun `the AR card shows the placement clip and the furniture editor clip`() {
        assertEquals(listOf(TutorialClip.AR_PLACE, TutorialClip.UNITY_FURNISH), tutorialFootage(TutorialCardIds.AR))
    }

    @Test
    fun `cards without real footage keep their icon`() {
        assertTrue(tutorialFootage(TutorialCardIds.BROWSE).isEmpty())
        assertTrue(tutorialFootage(TutorialCardIds.BALANCE).isEmpty())
    }

    @Test
    fun `system animations off means the still, never a playing clip`() {
        assertEquals(false, shouldPlayTutorialClip(animatorDurationScale = 0f))
        assertEquals(true, shouldPlayTutorialClip(animatorDurationScale = 1f))
    }
}
