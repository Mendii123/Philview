package com.example.philview_mobile.util

/** Mirrors web's philip/intents.ts: a topic word or unanswered question is not a booking request. */
fun appointmentBookingRequested(message: String): Boolean = message.lowercase().replace('’', '\'')
    .split(Regex("""[.!?;]|\b(?:but|pero)\b"""))
    .any { clause ->
        val declined = Regex("""\b(?:don't|dont|do not|not|no need to|never|huwag|wag|ayaw)\b[^.!?]*\b(?:book|schedule|meet|visit|appointment|consultation|viewing)\b""").containsMatchIn(clause)
        !declined && listOf(
            """\b(?:book|schedule|arrange|set up|request|make)\b[^.!?]{0,45}\b(?:appointment|meeting|consultation|viewing|visit|tripping|site tour|call)\b""",
            """^\s*(?:(?:please|pls|paki)\s+)?(?:book|schedule)\s+(?:me\b|us\b|an?\b|one\b|it\b|for\b|tomorrow\b|today\b)""",
            """\b(?:i|we)(?:\s+(?:want|need|would like)|'d like)\s+(?:to\s+)?(?:an?\s+)?(?:appointment|meeting|consultation|viewing|visit|meet|book|schedule)\b""",
            """\b(?:can|could|may|would)\s+(?:i|we|you)\s+(?:please\s+)?(?:meet|visit|book|schedule)\b""",
            """\b(?:let's|lets|let us)\s+(?:meet|visit|book|schedule)\b""",
            """\b(?:magpa-?schedule|magpa-?book|makipagkita)\b""",
        ).any { Regex(it).containsMatchIn(clause) }
    }

/** A cancellation-fee/how-to question must not propose cancelling an appointment either. */
fun appointmentCancellationRequested(message: String): Boolean = Regex(
    """^\s*(?:(?:please|pls|can you|could you|paki)\s+)?cancel\b.{0,45}\bappointment\b|\b(?:i|we)\s+(?:want|need|would like)\s+to\s+cancel\b.{0,45}\bappointment\b""",
    RegexOption.IGNORE_CASE,
).containsMatchIn(message)
