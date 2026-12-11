package com.example.philview_mobile.util

/**
 * Real footage on the customer tutorial (Bench, 2026-10-03: "visuals in the introductory features
 * including the AR and Unity placement ... like the one in the unsigned home page in web"). The clips
 * are byte-identical copies of web's `public/showcase/` files: `res/raw/ar_place.mp4` (a house placed
 * in a real room on a phone) and `res/raw/unity_furnish.mp4` (the furniture editor), with their
 * posters as `res/drawable/showcase_*.jpg`. Cards without captured footage keep their icon.
 */
enum class TutorialClip { AR_PLACE, UNITY_FURNISH }

fun tutorialFootage(cardId: String): List<TutorialClip> = when (cardId) {
    TutorialCardIds.AR -> listOf(TutorialClip.AR_PLACE, TutorialClip.UNITY_FURNISH)
    else -> emptyList()
}

/** "Remove animations" (animator scale 0) shows the poster still -- web's reduced-motion rule. */
fun shouldPlayTutorialClip(animatorDurationScale: Float): Boolean = animatorDurationScale > 0f

/**
 * Per-axis scales that turn a TextureView's stretch-to-fit into a centre-crop (web's object-cover):
 * one uniform scale that covers the frame, expressed relative to the stretched size.
 */
fun centerCropScale(viewW: Float, viewH: Float, videoW: Float, videoH: Float): Pair<Float, Float> {
    val cover = maxOf(viewW / videoW, viewH / videoH)
    return (videoW * cover / viewW) to (videoH * cover / viewH)
}
