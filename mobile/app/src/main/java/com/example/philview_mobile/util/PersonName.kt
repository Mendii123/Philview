package com.example.philview_mobile.util

/**
 * Person-name fields (mock defense 2026-10-21, M14 + M15): no underscores or symbols, and each word
 * capitalised as it is typed. Letters (any script, so "Ñ" and "é" stay), spaces, hyphens,
 * apostrophes and periods are kept. Mirrors web `src/lib/personName.ts`; the tests are the link.
 */
private val NOT_NAME_CHAR = Regex("[^\\p{L}\\p{M} .'-]")
private val WORD_START = Regex("(^|[ \\-'.])(\\p{Ll})")

fun typePersonName(raw: String): String =
    raw.replace(NOT_NAME_CHAR, "")
        .replace(Regex(" {2,}"), " ")
        .trimStart(' ')
        .replace(WORD_START) { it.groupValues[1] + it.groupValues[2].uppercase() }
