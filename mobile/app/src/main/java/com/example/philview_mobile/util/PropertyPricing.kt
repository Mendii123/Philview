package com.example.philview_mobile.util

import com.example.philview_mobile.model.Property

/** Display estimates must not replace published prices in financial writes. Mirrors web. */
fun listingPrice(property: Property): Double? {
    if (property.price.isFinite() && property.price > 0) return property.price
    val area = property.lotArea ?: return null
    if (!isLotOnly(property.type) || !area.isFinite() || area <= 0) return null
    return (area * ESTATE_DEFAULT_PRICE_PER_SQM).takeIf { it.isFinite() && it > 0 }
}

fun formatPropertyPrice(property: Property): String {
    if (property.price.isFinite() && property.price > 0) return if (property.priceBasis == "lot-area-estimate")
        "From ${formatCurrency(property.price)} (estimated)" else formatListingPrice(property.price)
    if (!isLotOnly(property.type)) return "Price not published"
    val total = listingPrice(property) ?: return "Lot area not yet listed"
    return "From ${formatCurrency(total)} (estimated)"
}
