package com.example.philview_mobile.util

import android.content.Context
import android.provider.Settings

/**
 * The system "Animator duration scale" (Developer options, and Accessibility > Remove animations,
 * which sets it to 0). Android's own animators multiply their durations by it; Compose-drawn and
 * SceneView-driven motion does not, so anything we animate by hand reads it here. Defaults to 1
 * when the setting cannot be read.
 */
fun animatorDurationScale(context: Context): Float =
    runCatching {
        Settings.Global.getFloat(context.contentResolver, Settings.Global.ANIMATOR_DURATION_SCALE, 1f)
    }.getOrDefault(1f)
