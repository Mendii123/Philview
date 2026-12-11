package com.example.philview_mobile.util

import kotlin.math.pow

/**
 * The AR placement "build-up" as data. ArViewerScreen measures the placed model's renderable pieces
 * (heights above the model's base) and asks what should be visible at a given moment, so the timing
 * rules live here where JUnit can reach them rather than inside a 2,700-line composable.
 *
 * Floor by floor comes from HEIGHT, not names: the property GLBs are flat CAD assemblies with no
 * per-floor nodes (Tierra Vista: 603 nodes, 307 meshes, all unnamed), so a piece belongs to the storey
 * its base sits in. Stacking the per-floor GLBs instead would download every floor file before the
 * animation could start, which would delay placement (plan 2026-09-27, design decision 2).
 */
data class BuildUpPiece(val index: Int, val baseY: Float, val topY: Float)

data class RevealStep(val atMs: Long, val pieceIndices: List<Int>)

sealed interface BuildUpPlan {
    val durationMs: Long

    /** Storey bands bottom to top; within a band, pieces appear bottom-up in up to [MAX_BEATS] beats. */
    data class Bands(val bandCount: Int, val steps: List<RevealStep>, override val durationMs: Long) : BuildUpPlan

    /** Too few pieces to band: the whole model rises from the ground (a scale-Y multiplier). */
    data class RiseWhole(override val durationMs: Long) : BuildUpPlan

    /** Animations are off (animator duration scale 0) or there is nothing to show. */
    data object Instant : BuildUpPlan {
        override val durationMs = 0L
    }
}

const val BUILD_UP_BASE_MS = 1_600L
const val RISE_WHOLE_BASE_MS = 1_200L
const val MIN_PIECES_FOR_BANDS = 6
private const val MAX_BEATS = 6
private const val MAX_BANDS = 8
private const val MIN_RISE = 0.02f

private fun scaled(baseMs: Long, animatorScale: Float) = (baseMs * animatorScale).toLong()

/**
 * [pieces] is null when no piece's height could be read (design decision 3): there are no storeys
 * to band, so the whole model rises rather than playing empty bands.
 */
fun planBuildUp(pieces: List<BuildUpPiece>?, stories: Int, animatorScale: Float): BuildUpPlan {
    if (animatorScale <= 0f) return BuildUpPlan.Instant
    if (pieces == null) return BuildUpPlan.RiseWhole(scaled(RISE_WHOLE_BASE_MS, animatorScale))
    if (pieces.isEmpty()) return BuildUpPlan.Instant
    if (pieces.size < MIN_PIECES_FOR_BANDS) return BuildUpPlan.RiseWhole(scaled(RISE_WHOLE_BASE_MS, animatorScale))

    val total = scaled(BUILD_UP_BASE_MS, animatorScale)
    val bottom = pieces.minOf { it.baseY }
    val height = (pieces.maxOf { it.topY } - bottom).coerceAtLeast(1e-3f)
    val bands = stories.coerceIn(1, MAX_BANDS)
    val bandMs = total / bands
    val byBand = pieces.groupBy { ((it.baseY - bottom) / height * bands).toInt().coerceIn(0, bands - 1) }

    val steps = (0 until bands).flatMap { band ->
        val inBand = byBand[band].orEmpty().sortedBy { it.baseY }
        if (inBand.isEmpty()) return@flatMap emptyList()
        val perBeat = (inBand.size + MAX_BEATS - 1) / MAX_BEATS
        val beats = inBand.chunked(perBeat)
        beats.mapIndexed { i, beat ->
            RevealStep(atMs = band * bandMs + i * bandMs / beats.size, pieceIndices = beat.map { it.index })
        }
    }
    return BuildUpPlan.Bands(bands, steps, total)
}

fun visibleAt(plan: BuildUpPlan.Bands, elapsedMs: Long): Set<Int> =
    plan.steps.filter { it.atMs <= elapsedMs }.flatMapTo(mutableSetOf()) { it.pieceIndices }

/** Ease-out cubic from [MIN_RISE] to 1 -- never 0, which would hand Filament a degenerate matrix. */
fun riseFraction(plan: BuildUpPlan.RiseWhole, elapsedMs: Long): Float {
    if (plan.durationMs <= 0L) return 1f
    val t = (elapsedMs.toFloat() / plan.durationMs).coerceIn(0f, 1f)
    val eased = 1f - (1f - t).pow(3)
    return MIN_RISE + (1f - MIN_RISE) * eased
}
