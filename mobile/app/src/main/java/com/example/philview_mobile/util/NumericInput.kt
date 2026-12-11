package com.example.philview_mobile.util

/**
 * Keeps a typed amount numeric (web `src/lib/numericInput.ts`, team QA 2026-10-27 batch 5: the loan
 * calculator took "asdasd"). Drops everything but digits and the first decimal point (commas
 * included), then trims the whole part to [maxIntegerDigits] and the fraction to [maxDecimals]
 * (0 = whole numbers only). Applied on every keystroke, so the field can never hold text.
 */
fun decimalInput(raw: String, maxIntegerDigits: Int, maxDecimals: Int): String {
    val cleaned = raw.filter { it in '0'..'9' || it == '.' }
    val dot = cleaned.indexOf('.')
    val whole = (if (dot == -1) cleaned else cleaned.substring(0, dot)).take(maxIntegerDigits)
    if (dot == -1 || maxDecimals == 0) return whole
    val fraction = cleaned.substring(dot + 1).replace(".", "").take(maxDecimals)
    return "$whole.$fraction"
}
