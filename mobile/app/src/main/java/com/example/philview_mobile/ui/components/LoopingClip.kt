package com.example.philview_mobile.ui.components

import android.graphics.Matrix
import android.graphics.SurfaceTexture
import com.example.philview_mobile.util.centerCropScale
import android.media.MediaPlayer
import android.provider.Settings
import android.view.Surface
import android.view.TextureView
import androidx.annotation.DrawableRes
import androidx.annotation.RawRes
import androidx.compose.foundation.Image
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clipToBounds
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.viewinterop.AndroidView
import com.example.philview_mobile.util.shouldPlayTutorialClip

private fun centerCropMatrix(viewW: Float, viewH: Float, videoW: Float, videoH: Float): Matrix {
    val matrix = Matrix()
    if (viewW <= 0f || viewH <= 0f || videoW <= 0f || videoH <= 0f) return matrix
    val (sx, sy) = centerCropScale(viewW, viewH, videoW, videoH)
    matrix.setScale(sx, sy, viewW / 2f, viewH / 2f)
    return matrix
}

/**
 * A muted, looping, control-less clip (web's `ShowcaseVideo`): an illustration, not media to watch.
 * The poster shows until the first frame renders, and stays when the system's "remove animations"
 * setting is on.
 *
 * **A `TextureView`, not `VideoView`.** VideoView draws through a SurfaceView, which punches a hole
 * through the window: on the emulator (2026-10-03) the whole tutorial page behind the two clips went
 * black. A TextureView composites like any other view. Platform MediaPlayer, so no new dependency.
 */
@Composable
fun LoopingClip(
    @RawRes clip: Int,
    @DrawableRes poster: Int,
    contentDescription: String,
    modifier: Modifier = Modifier
) {
    val context = LocalContext.current
    val play = remember {
        shouldPlayTutorialClip(
            Settings.Global.getFloat(context.contentResolver, Settings.Global.ANIMATOR_DURATION_SCALE, 1f)
        )
    }
    var started by remember { mutableStateOf(false) }

    // clipToBounds: the centre-crop scales the texture past the frame, and nothing else clips it.
    Box(modifier = modifier.clipToBounds().semantics { this.contentDescription = contentDescription }) {
        if (play) {
            AndroidView(
                modifier = Modifier.fillMaxSize().clipToBounds(),
                factory = { ctx ->
                    TextureView(ctx).apply {
                        var player: MediaPlayer? = null
                        surfaceTextureListener = object : TextureView.SurfaceTextureListener {
                            override fun onSurfaceTextureAvailable(texture: SurfaceTexture, width: Int, height: Int) {
                                player = MediaPlayer.create(ctx, clip)?.apply {
                                    setSurface(Surface(texture))
                                    // Centre-crop, like web's object-cover: a TextureView otherwise
                                    // stretches the clip to the frame.
                                    setOnVideoSizeChangedListener { _, videoW, videoH ->
                                        setTransform(centerCropMatrix(width.toFloat(), height.toFloat(), videoW.toFloat(), videoH.toFloat()))
                                    }
                                    isLooping = true
                                    setVolume(0f, 0f)
                                    setOnInfoListener { _, what, _ ->
                                        if (what == MediaPlayer.MEDIA_INFO_VIDEO_RENDERING_START) started = true
                                        false
                                    }
                                    start()
                                }
                            }

                            override fun onSurfaceTextureSizeChanged(texture: SurfaceTexture, width: Int, height: Int) = Unit

                            override fun onSurfaceTextureDestroyed(texture: SurfaceTexture): Boolean {
                                player?.release()
                                player = null
                                return true
                            }

                            override fun onSurfaceTextureUpdated(texture: SurfaceTexture) = Unit
                        }
                    }
                }
            )
        }
        if (!started) {
            Image(
                painter = painterResource(poster),
                contentDescription = null,
                contentScale = ContentScale.Crop,
                modifier = Modifier.fillMaxSize()
            )
        }
    }
}
