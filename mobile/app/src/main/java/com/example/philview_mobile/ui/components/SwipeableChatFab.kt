package com.example.philview_mobile.ui.components

import androidx.compose.ui.graphics.RectangleShape

import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.tween
import androidx.compose.foundation.gestures.detectHorizontalDragGestures
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.ChevronLeft
import androidx.compose.material.icons.outlined.ChevronRight
import androidx.compose.material3.ExtendedFloatingActionButton
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.foundation.layout.size
import com.example.philview_mobile.R
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.res.painterResource
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.IntSize
import androidx.compose.ui.unit.dp
import kotlin.math.roundToInt
import kotlinx.coroutines.launch

enum class ChatFabDockSide {
    Start,
    End
}

@Composable
fun SwipeableChatFab(
    expanded: Boolean,
    hidden: Boolean,
    dockSide: ChatFabDockSide,
    onHiddenChange: (Boolean) -> Unit,
    onDockSideChange: (ChatFabDockSide) -> Unit,
    onOpenChat: () -> Unit,
    modifier: Modifier = Modifier,
    bottomPadding: Dp = 8.dp,
    edgeMargin: Dp = 16.dp
) {
    val density = LocalDensity.current
    val scope = rememberCoroutineScope()

    // 48 dp, the minimum touch target; 40 dp measured 43 dp wide on the emulator audit (M2).
    val handleWidth = 48.dp
    val handleHeight = 56.dp
    val handleWidthPx = with(density) { handleWidth.toPx() }
    val edgeMarginPx = with(density) { edgeMargin.toPx() }
    val swipeThresholdPx = with(density) { 48.dp.toPx() }

    var fabSize by remember { mutableStateOf(IntSize.Zero) }
    val fabWidthPx = fabSize.width.toFloat()

    var isDragging by remember { mutableStateOf(false) }
    var dragTotal by remember { mutableFloatStateOf(0f) }
    var hasInitialized by remember { mutableStateOf(false) }

    // X-position in pixels relative to the container's start edge.
    val xPx = remember { Animatable(0f) }

    BoxWithConstraints(modifier = modifier) {
        val containerWidthPx = constraints.maxWidth.toFloat()

        val maxVisibleX = (containerWidthPx - fabWidthPx).coerceAtLeast(0f)
        val visibleStartX = edgeMarginPx.coerceIn(0f, maxVisibleX)
        val visibleEndX = (containerWidthPx - fabWidthPx - edgeMarginPx).coerceIn(0f, maxVisibleX)
        val visibleX = when (dockSide) {
            ChatFabDockSide.Start -> visibleStartX
            ChatFabDockSide.End -> visibleEndX
        }

        val hiddenStartX = 0f
        val hiddenEndX = (containerWidthPx - handleWidthPx).coerceAtLeast(0f)

        val targetX = when {
            hidden && dockSide == ChatFabDockSide.Start -> hiddenStartX
            hidden && dockSide == ChatFabDockSide.End -> hiddenEndX
            else -> visibleX
        }

        val minDragX = if (hidden) hiddenStartX else 0f
        val maxDragX = if (hidden) hiddenEndX else maxVisibleX

        val isReady = hidden || fabWidthPx > 0f

        LaunchedEffect(isReady, targetX, isDragging) {
            if (!isReady) return@LaunchedEffect

            if (!hasInitialized) {
                xPx.snapTo(targetX)
                hasInitialized = true
                return@LaunchedEffect
            }

            if (!isDragging) {
                xPx.animateTo(
                    targetX,
                    animationSpec = tween(durationMillis = 220)
                )
            }
        }

        fun finishDrag() {
            isDragging = false
            val delta = dragTotal
            dragTotal = 0f

            if (!hidden) {
                when {
                    delta <= -swipeThresholdPx -> {
                        onDockSideChange(ChatFabDockSide.Start)
                        onHiddenChange(true)
                    }
                    delta >= swipeThresholdPx -> {
                        onDockSideChange(ChatFabDockSide.End)
                        onHiddenChange(true)
                    }
                }
                return
            }

            // When hidden: swipe back toward the center to restore.
            when (dockSide) {
                ChatFabDockSide.Start -> {
                    if (delta >= swipeThresholdPx) {
                        onHiddenChange(false)
                    }
                }
                ChatFabDockSide.End -> {
                    if (delta <= -swipeThresholdPx) {
                        onHiddenChange(false)
                    }
                }
            }
        }

        Box(
            modifier = Modifier
                .align(Alignment.BottomStart)
                .padding(bottom = bottomPadding)
                .offset { IntOffset(xPx.value.roundToInt(), 0) }
                .pointerInput(hidden, dockSide, minDragX, maxDragX) {
                    detectHorizontalDragGestures(
                        onDragStart = {
                            isDragging = true
                            dragTotal = 0f
                        },
                        onHorizontalDrag = { change, dragAmount ->
                            change.consume()
                            dragTotal += dragAmount
                            if (!hidden) {
                                scope.launch {
                                    xPx.snapTo((xPx.value + dragAmount).coerceIn(minDragX, maxDragX))
                                }
                            }
                        },
                        onDragEnd = { finishDrag() },
                        onDragCancel = { finishDrag() }
                    )
                }
        ) {
            if (hidden) {
                ChatFabHandle(
                    dockSide = dockSide,
                    width = handleWidth,
                    height = handleHeight,
                    onRestore = { onHiddenChange(false) }
                )
            } else {
                ExtendedFloatingActionButton(
                    onClick = onOpenChat,
                    containerColor = MaterialTheme.colorScheme.primary,
                    expanded = expanded,
                    text = { Text(text = "Ask Philip") },
                    icon = {
                        // Philip himself (res/drawable/philip_avatar.xml = web's philip-avatar.svg),
                        // in his own colours -- Color.Unspecified keeps the tint off.
                        Icon(
                            painter = painterResource(R.drawable.philip_avatar),
                            contentDescription = "Ask Philip",
                            tint = Color.Unspecified,
                            modifier = Modifier.size(32.dp)
                        )
                    },
                    modifier = Modifier.onSizeChanged { fabSize = it }, shape = RectangleShape
                )
            }
        }
    }
}

@Composable
private fun ChatFabHandle(
    dockSide: ChatFabDockSide,
    width: Dp,
    height: Dp,
    onRestore: () -> Unit,
    modifier: Modifier = Modifier
) {
    val colorScheme = MaterialTheme.colorScheme
    val shape = RectangleShape

    Surface(
        onClick = onRestore,
        modifier = modifier
            .width(width)
            .height(height),
        color = colorScheme.primary,
        contentColor = colorScheme.onPrimary,
        shape = shape,
        // `shadowElevation = 6.dp` dropped 2026-09-14 -- rules, not blur. No outline is
        // added to replace it: this is a solid `primary` block against the page, so it is
        // already separated by colour rather than by an edge. An outline in `outlineVariant`
        // would be nearly invisible on navy, and one in `onPrimary` would read as a second
        // affordance on a control that is already the loudest thing on screen.
    ) {
        Box(contentAlignment = Alignment.Center) {
            Icon(
                imageVector = when (dockSide) {
                    ChatFabDockSide.Start -> Icons.Outlined.ChevronRight
                    ChatFabDockSide.End -> Icons.Outlined.ChevronLeft
                },
                contentDescription = "Show Ask Philip"
            )
        }
    }
}
