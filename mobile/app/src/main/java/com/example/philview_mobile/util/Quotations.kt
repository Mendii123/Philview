package com.example.philview_mobile.util

import com.example.philview_mobile.model.Quotation

fun isQuotationExpired(quotation: Quotation, now: Long = System.currentTimeMillis()): Boolean {
    if (quotation.status != "sent") return false
    return quotation.validUntil < now
}

fun canRespondToQuotation(quotation: Quotation, now: Long = System.currentTimeMillis()): String? {
    if (quotation.status != "sent") return "This quotation has already been responded to."
    if (quotation.validUntil < now) return "This quotation has expired."
    return null
}
