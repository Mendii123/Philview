package com.example.philview_mobile.util

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class BuildUpAnimationTest {
    private fun piece(i: Int, base: Float, top: Float = base + 0.5f) = BuildUpPiece(i, base, top)

    // Two storeys, 3 m each: 6 pieces on the ground floor, 6 upstairs.
    private val twoStoreys =
        (0 until 6).map { piece(it, it * 0.4f) } + (6 until 12).map { piece(it, 3f + (it - 6) * 0.4f) }

    @Test
    fun animationsOff_isInstant() {
        assertEquals(BuildUpPlan.Instant, planBuildUp(twoStoreys, stories = 2, animatorScale = 0f))
    }

    @Test
    fun nothingToShow_isInstant() {
        assertEquals(BuildUpPlan.Instant, planBuildUp(emptyList(), stories = 2, animatorScale = 1f))
    }

    @Test
    fun unreadableBounds_riseAsOneModel() {
        // Design decision 3: when no piece's height can be read there are no storeys to band, so
        // the whole model rises -- not a Bands plan whose later bands wait out empty (final review).
        assertEquals(BuildUpPlan.RiseWhole(1_200L), planBuildUp(null, stories = 2, animatorScale = 1f))
        assertEquals(BuildUpPlan.Instant, planBuildUp(null, stories = 2, animatorScale = 0f))
    }

    @Test
    fun fewPieces_riseAsOneModel() {
        val plan = planBuildUp(listOf(piece(0, 0f, 6f), piece(1, 0f, 3f)), stories = 2, animatorScale = 1f)
        assertEquals(BuildUpPlan.RiseWhole(1_200L), plan)
    }

    @Test
    fun animatorScale_multipliesDuration() {
        val plan = planBuildUp(twoStoreys, stories = 2, animatorScale = 2f)
        assertEquals(3_200L, plan.durationMs)
    }

    @Test
    fun groundFloorFinishesBeforeUpstairsStarts() {
        val plan = planBuildUp(twoStoreys, stories = 2, animatorScale = 1f) as BuildUpPlan.Bands
        val shownAt = plan.steps.flatMap { step -> step.pieceIndices.map { it to step.atMs } }.toMap()
        val lastGround = (0 until 6).maxOf { shownAt.getValue(it) }
        val firstUp = (6 until 12).minOf { shownAt.getValue(it) }
        assertTrue("ground $lastGround < upstairs $firstUp", lastGround < firstUp)
    }

    @Test
    fun everyPieceAppearsExactlyOnce_andAllAreVisibleAtTheEnd() {
        val plan = planBuildUp(twoStoreys, stories = 2, animatorScale = 1f) as BuildUpPlan.Bands
        val all = plan.steps.flatMap { it.pieceIndices }
        assertEquals(twoStoreys.size, all.size)
        assertEquals(twoStoreys.map { it.index }.toSet(), all.toSet())
        assertEquals(all.toSet(), visibleAt(plan, plan.durationMs))
        assertTrue(plan.steps.all { it.atMs < plan.durationMs })
    }

    @Test
    fun atTimeZero_onlyTheFirstBeatIsVisible() {
        val plan = planBuildUp(twoStoreys, stories = 2, animatorScale = 1f) as BuildUpPlan.Bands
        assertEquals(plan.steps.first().pieceIndices.toSet(), visibleAt(plan, 0L))
    }

    @Test
    fun storiesBelowOne_isTreatedAsOne() {
        val plan = planBuildUp(twoStoreys, stories = 0, animatorScale = 1f) as BuildUpPlan.Bands
        assertEquals(1, plan.bandCount)
    }

    @Test
    fun rise_startsAboveZero_endsAtOne_andNeverGoesBack() {
        val plan = BuildUpPlan.RiseWhole(1_200L)
        assertEquals(0.02f, riseFraction(plan, 0L), 1e-4f)
        assertEquals(1f, riseFraction(plan, 1_200L), 1e-4f)
        assertEquals(1f, riseFraction(plan, 5_000L), 1e-4f)
        val samples = (0..24).map { riseFraction(plan, it * 50L) }
        assertTrue(samples.zipWithNext().all { (a, b) -> b >= a })
    }
}
