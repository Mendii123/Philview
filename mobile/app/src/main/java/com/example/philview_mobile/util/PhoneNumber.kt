package com.example.philview_mobile.util

/**
 * Phone-number fields (team QA 2026-10-25): digits only, at most 11 -- a Philippine mobile number
 * such as 09171234567. Mirrors web `src/lib/phoneNumber.ts`; the tests on both sides are the link.
 */
const val PHONE_DIGITS = 11

/** What a phone field shows after a keystroke: everything but digits dropped, cut at 11. */
fun typePhoneNumber(raw: String): String = raw.filter { it.isDigit() }.take(PHONE_DIGITS)

/** Why a submitted phone number is not acceptable, or null. Empty is allowed: the field is optional. */
fun phoneNumberProblem(phone: String): String? {
    val digits = phone.trim()
    if (digits.isEmpty()) return null
    if (!digits.all { it.isDigit() } || digits.length != PHONE_DIGITS) {
        return "Enter an $PHONE_DIGITS-digit mobile number, for example 09171234567."
    }
    return null
}
