package com.example.philview_mobile.util

import org.junit.Assert.*
import org.junit.Test

class WordRevealTest {
    @Test fun preservesWordsWhitespaceAndMarkdown() {
        val text = "  Hello, **Maria**!\n\n- Open properties.\n"
        val ends = wordEnds(text)
        assertEquals("  Hello, ", revealedText(text, ends, 0))
        assertEquals("  Hello, **Maria**!\n\n", revealedText(text, ends, 36))
        assertEquals(text, revealedText(text, ends, 6000))
    }
    @Test fun boundsLongRepliesAndBlankText() {
        val text = "word ".repeat(2000)
        assertEquals(text, revealedText(text, wordEnds(text), 6000))
        assertEquals(" \n", revealedText(" \n", emptyList(), 0))
    }
}
