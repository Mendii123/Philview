package com.example.philview_mobile.util

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Test

class ChatSuggestionsTest {

    @Test
    fun `list matches web's CHAT_SUGGESTIONS in order`() {
        assertEquals(
            listOf(
                "Show me available properties",
                "Book a site visit",
                "What's my balance?",
                "View a property in AR",
                "Where is your office?"
            ),
            CHAT_SUGGESTIONS
        )
    }

    @Test
    fun `no suggestion carries a side-effectful verb`() {
        CHAT_SUGGESTIONS.forEach { s ->
            FORBIDDEN_SUGGESTION_VERBS.forEach { verb -> assertFalse("$s has $verb", s.lowercase().contains(verb)) }
        }
    }
}
