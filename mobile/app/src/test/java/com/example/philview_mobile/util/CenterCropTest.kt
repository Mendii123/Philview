package com.example.philview_mobile.util

import org.junit.Assert.assertEquals
import org.junit.Test

/**
 * A TextureView stretches its content to the view. These are the per-axis scales that undo the
 * stretch and then cover the frame (web's object-cover), so a phone-shaped clip in a 3:4 frame is
 * cropped, not squashed.
 */
class CenterCropTest {
    @Test
    fun `a tall phone clip in a 3x4 frame is cropped top and bottom, not squashed wide`() {
        val (sx, sy) = centerCropScale(viewW = 300f, viewH = 400f, videoW = 432f, videoH = 936f)
        // Width fills (sx = 1); height grows past the frame by the aspect ratio difference.
        assertEquals(1f, sx, 0.001f)
        assertEquals((936f / 432f) / (400f / 300f), sy, 0.001f)
    }

    @Test
    fun `a wide clip is cropped left and right`() {
        val (sx, sy) = centerCropScale(viewW = 300f, viewH = 400f, videoW = 720f, videoH = 540f)
        assertEquals(1f, sy, 0.001f)
        assertEquals((720f / 540f) / (300f / 400f), sx, 0.001f)
    }

    @Test
    fun `a clip with the frame's own shape is untouched`() {
        assertEquals(1f to 1f, centerCropScale(300f, 400f, 600f, 800f))
    }
}
