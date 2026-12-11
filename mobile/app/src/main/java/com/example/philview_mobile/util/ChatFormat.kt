package com.example.philview_mobile.util

/**
 * Philip's reply text -> display blocks. **Mirrors web's `src/lib/chatFormat.ts`** (no build-time
 * link; `ChatFormatTest` and web's `chatFormat.test.ts` pin the same cases).
 *
 * A deliberately tiny subset: paragraphs (split on a blank line), single line breaks kept, bullet
 * lists ("- ", "* ", "• "), numbered lists ("1. " / "1) ") and **bold**. Everything else is shown
 * as the literal text.
 */
data class ChatSpan(val text: String, val bold: Boolean)

sealed interface ChatBlock {
    data class Paragraph(val lines: List<List<ChatSpan>>) : ChatBlock
    data class Bullets(val items: List<List<ChatSpan>>) : ChatBlock
    data class Numbered(val items: List<List<ChatSpan>>, val start: Int) : ChatBlock
}

private val BULLET_RE = Regex("""^\s*[-*•]\s+(.*)$""")
private val NUMBER_RE = Regex("""^\s*(\d{1,3})[.)]\s+(.*)$""")

/** `**bold**` spans; an unmatched or empty `**` stays literal text. */
fun parseChatSpans(line: String): List<ChatSpan> {
    val spans = mutableListOf<ChatSpan>()
    var rest = line
    while (rest.isNotEmpty()) {
        val open = rest.indexOf("**")
        val close = if (open == -1) -1 else rest.indexOf("**", open + 2)
        if (open == -1 || close == -1 || close == open + 2) {
            spans += ChatSpan(rest, false)
            break
        }
        if (open > 0) spans += ChatSpan(rest.substring(0, open), false)
        spans += ChatSpan(rest.substring(open + 2, close), true)
        rest = rest.substring(close + 2)
    }
    return spans.ifEmpty { listOf(ChatSpan("", false)) }
}

fun parseChatText(text: String): List<ChatBlock> {
    val blocks = mutableListOf<ChatBlock>()
    var kind: String? = null
    var lines = mutableListOf<List<ChatSpan>>()
    var start = 1

    fun flush() {
        when (kind) {
            "paragraph" -> blocks += ChatBlock.Paragraph(lines)
            "bullets" -> blocks += ChatBlock.Bullets(lines)
            "numbered" -> blocks += ChatBlock.Numbered(lines, start)
        }
        kind = null
        lines = mutableListOf()
    }

    for (raw in text.replace("\r\n", "\n").replace('\r', '\n').split('\n')) {
        val line = raw.trimEnd()
        if (line.isBlank()) {
            flush()
            continue
        }
        val bullet = BULLET_RE.matchEntire(line)
        val numbered = if (bullet == null) NUMBER_RE.matchEntire(line) else null
        when {
            bullet != null -> {
                if (kind != "bullets") { flush(); kind = "bullets" }
                lines += parseChatSpans(bullet.groupValues[1])
            }
            numbered != null -> {
                if (kind != "numbered") { flush(); kind = "numbered"; start = numbered.groupValues[1].toInt() }
                lines += parseChatSpans(numbered.groupValues[2])
            }
            else -> {
                if (kind != "paragraph") { flush(); kind = "paragraph" }
                lines += parseChatSpans(line.trim())
            }
        }
    }
    flush()
    return blocks
}
