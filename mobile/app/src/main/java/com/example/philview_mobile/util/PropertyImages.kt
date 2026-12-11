package com.example.philview_mobile.util

import java.net.URI
import java.util.Locale

const val LOT_PLACEHOLDER_IMAGE = "android.resource://com.example.philview_mobile/drawable/lot_placeholder"
private const val WEB_LOT_PLACEHOLDER = "https://philview.org/images/lot-placeholder.png"
private val lotTypes = setOf("lot", "lotonly", "residentiallot", "commerciallot", "industriallot", "vacantlot")
private val typeSeparators = Regex("[\\s_-]+")

fun isLotOnly(type: String): Boolean = type.trim().lowercase(Locale.ROOT).replace(typeSeparators, "") in lotTypes

private fun isLegacyHousePlaceholder(url: String): Boolean = runCatching {
    val parsed = URI(url)
    parsed.host.equals("images.unsplash.com", ignoreCase = true) &&
        parsed.path == "/photo-1505693416388-ac5ce068fe85"
}.getOrDefault(false)

private fun isLotPlaceholder(url: String): Boolean = url == LOT_PLACEHOLDER_IMAGE ||
    url == WEB_LOT_PLACEHOLDER || url == "/images/lot-placeholder.png"

fun propertyGalleryImages(type: String, images: List<String>): List<String> = images.map(String::trim).filter {
    it.isNotEmpty() && (!isLotOnly(type) || (!isLegacyHousePlaceholder(it) && !isLotPlaceholder(it)))
}

fun resolvePropertyImage(type: String, image: String, images: List<String> = emptyList()): String {
    val primary = image.trim()
    if (primary.isNotEmpty() && !isLotPlaceholder(primary) && (!isLotOnly(type) || !isLegacyHousePlaceholder(primary))) return primary
    return propertyGalleryImages(type, images).firstOrNull() ?: if (isLotOnly(type)) LOT_PLACEHOLDER_IMAGE else ""
}
