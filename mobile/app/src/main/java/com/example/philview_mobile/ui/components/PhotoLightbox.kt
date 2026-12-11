package com.example.philview_mobile.ui.components

import androidx.compose.foundation.background
import androidx.compose.foundation.gestures.rememberTransformableState
import androidx.compose.foundation.gestures.transformable
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.wrapContentSize
import androidx.compose.foundation.pager.HorizontalPager
import androidx.compose.foundation.pager.rememberPagerState
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Close
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.RectangleShape
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.unit.dp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import androidx.compose.foundation.Image
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.ui.geometry.isSpecified
import coil.compose.rememberAsyncImagePainter
import com.example.philview_mobile.ui.theme.PhilviewSpacing
import com.example.philview_mobile.ui.theme.figure

/**
 * A property photo enlarged over a dark backdrop, with the close X on the photo's own top-right
 * corner (web: `ImageLightbox.tsx`). Swipe between photos; pinch to zoom, and while zoomed the swipe
 * pans the photo instead of changing it. Back and the X close it.
 */
@Composable
fun PhotoLightbox(
    images: List<String>,
    initialIndex: Int,
    contentDescription: String,
    onDismiss: () -> Unit
) {
    if (images.isEmpty()) return
    val pagerState = rememberPagerState(
        initialPage = initialIndex.coerceIn(0, images.lastIndex),
        pageCount = { images.size }
    )
    var zoomed by remember { mutableStateOf(false) }

    Dialog(
        onDismissRequest = onDismiss,
        properties = DialogProperties(usePlatformDefaultWidth = false)
    ) {
        Box(
            modifier = Modifier
                .fillMaxSize()
                .background(Color.Black.copy(alpha = 0.92f))
        ) {
            HorizontalPager(
                state = pagerState,
                userScrollEnabled = !zoomed,
                modifier = Modifier.fillMaxSize()
            ) { page ->
                ZoomablePhoto(
                    url = images[page],
                    contentDescription = "$contentDescription, photo ${page + 1} of ${images.size}",
                    onZoomChange = { zoomed = it },
                    onClose = onDismiss
                )
            }
            if (images.size > 1) {
                Text(
                    text = "${pagerState.currentPage + 1} / ${images.size}",
                    color = Color.White,
                    style = MaterialTheme.typography.labelMedium.figure(),
                    modifier = Modifier
                        .align(Alignment.BottomCenter)
                        .padding(bottom = PhilviewSpacing.xl)
                )
            }
        }
    }
}

@Composable
private fun ZoomablePhoto(
    url: String,
    contentDescription: String,
    onZoomChange: (Boolean) -> Unit,
    onClose: () -> Unit
) {
    var scale by remember { mutableFloatStateOf(1f) }
    var offset by remember { mutableStateOf(Offset.Zero) }
    val transform = rememberTransformableState { zoomChange, panChange, _ ->
        scale = (scale * zoomChange).coerceIn(1f, 4f)
        offset = if (scale > 1f) offset + panChange else Offset.Zero
        onZoomChange(scale > 1f)
    }

    Box(
        modifier = Modifier
            .fillMaxSize()
            .padding(PhilviewSpacing.md),
        contentAlignment = Alignment.Center
    ) {
        // Enlarged, not just shown: once the photo's size is known the frame takes the largest size
        // with the photo's proportions (aspectRatio fills the bounded constraints), so a small photo
        // is scaled UP and the X sits on the photo's own corner, not on an empty letterbox.
        val painter = rememberAsyncImagePainter(model = url)
        val intrinsic = painter.intrinsicSize
        val frame = if (intrinsic.isSpecified && intrinsic.width > 0f && intrinsic.height > 0f) {
            Modifier.aspectRatio(intrinsic.width / intrinsic.height)
        } else {
            Modifier.wrapContentSize()
        }
        Box(modifier = frame) {
            Image(
                painter = painter,
                contentDescription = contentDescription,
                contentScale = ContentScale.Fit,
                modifier = Modifier
                    .fillMaxSize()
                    // canPan: an unzoomed photo leaves horizontal drags to the pager.
                    .transformable(state = transform, canPan = { scale > 1f })
                    .graphicsLayer(
                        scaleX = scale,
                        scaleY = scale,
                        translationX = offset.x,
                        translationY = offset.y
                    )
            )
            // Square, like every control in the survey-drawing system (no circular icon button).
            Surface(
                onClick = onClose,
                shape = RectangleShape,
                color = MaterialTheme.colorScheme.surface.copy(alpha = 0.95f),
                contentColor = MaterialTheme.colorScheme.onSurface,
                modifier = Modifier
                    .align(Alignment.TopEnd)
                    .padding(PhilviewSpacing.xs)
                    .size(44.dp)
            ) {
                Box(contentAlignment = Alignment.Center) {
                    Icon(imageVector = Icons.Outlined.Close, contentDescription = "Close photo")
                }
            }
        }
    }
}
