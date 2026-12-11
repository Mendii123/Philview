package com.example.philview_mobile.ui.components

import android.provider.Settings
import android.os.SystemClock
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.foundation.layout.Column
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import com.example.philview_mobile.util.wordEnds
import com.example.philview_mobile.util.revealedText
import kotlinx.coroutines.delay

@Composable
fun PhilipReply(text: String, startedAt: Long?, modifier: Modifier = Modifier, onAdvance: suspend () -> Unit = {}) {
    val context = LocalContext.current
    val ends = remember(text) { wordEnds(text) }
    var visible by remember(text, startedAt) { mutableStateOf(if (startedAt == null) text else revealedText(text, ends, SystemClock.elapsedRealtime() - startedAt)) }
    var skip by remember(text, startedAt) { mutableStateOf(false) }
    LaunchedEffect(text, startedAt, skip) {
        val reducedMotion = Settings.Global.getFloat(context.contentResolver, Settings.Global.ANIMATOR_DURATION_SCALE, 1f) == 0f
        if (startedAt == null || reducedMotion || skip) { visible = text; return@LaunchedEffect }
        while (visible != text) {
            visible = revealedText(text, ends, SystemClock.elapsedRealtime() - startedAt)
            withFrameNanos { }
            onAdvance()
            delay(30)
        }
    }
    Column(modifier) {
        ChatMessageText(text = visible, color = MaterialTheme.colorScheme.onSurface,
            modifier = Modifier.clearAndSetSemantics { contentDescription = text })
        if (visible != text) TextButton(onClick = { skip = true }) { Text("Show full reply") }
    }
}
