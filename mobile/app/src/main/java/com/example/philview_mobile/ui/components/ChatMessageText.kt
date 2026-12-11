package com.example.philview_mobile.ui.components

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.widthIn
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.dp
import com.example.philview_mobile.ui.theme.PhilviewSpacing
import com.example.philview_mobile.util.ChatBlock
import com.example.philview_mobile.util.ChatSpan
import com.example.philview_mobile.util.parseChatText

/** One of Philip's replies, laid out from [parseChatText] (web: `ChatMessageText.tsx`). */
@Composable
fun ChatMessageText(text: String, color: Color, modifier: Modifier = Modifier) {
    val blocks = remember(text) { parseChatText(text) }
    Column(modifier = modifier, verticalArrangement = Arrangement.spacedBy(PhilviewSpacing.sm)) {
        blocks.forEach { block ->
            when (block) {
                is ChatBlock.Paragraph -> Text(
                    text = buildAnnotatedString {
                        block.lines.forEachIndexed { i, line ->
                            if (i > 0) append('\n')
                            appendSpans(line)
                        }
                    },
                    color = color
                )
                is ChatBlock.Bullets -> ListItems(block.items, color) { "•" }
                is ChatBlock.Numbered -> ListItems(block.items, color) { index -> "${block.start + index}." }
            }
        }
    }
}

@Composable
private fun ListItems(items: List<List<ChatSpan>>, color: Color, marker: (Int) -> String) {
    Column(verticalArrangement = Arrangement.spacedBy(PhilviewSpacing.xs)) {
        items.forEachIndexed { index, item ->
            Row(horizontalArrangement = Arrangement.spacedBy(PhilviewSpacing.sm)) {
                Text(text = marker(index), color = color, modifier = Modifier.widthIn(min = 14.dp))
                Text(text = spansToAnnotated(item), color = color)
            }
        }
    }
}

private fun spansToAnnotated(spans: List<ChatSpan>): AnnotatedString =
    buildAnnotatedString { appendSpans(spans) }

private fun AnnotatedString.Builder.appendSpans(spans: List<ChatSpan>) {
    spans.forEach { span ->
        if (span.bold) {
            withStyle(SpanStyle(fontWeight = FontWeight.SemiBold)) { append(span.text) }
        } else {
            append(span.text)
        }
    }
}
