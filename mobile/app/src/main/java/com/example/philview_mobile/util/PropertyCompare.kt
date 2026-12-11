package com.example.philview_mobile.util

import com.example.philview_mobile.model.Property
import java.text.NumberFormat
import java.util.Locale

/**
 * Side-by-side comparison of listings (web `src/lib/propertyCompare.ts`, respondent feedback
 * 2026-10-27 item 14). Only listings a customer may see in full are offered: a house another
 * customer holds shows name, type and status only (`ListingAccess.kt`).
 */
const val MAX_COMPARE = 3

/** Adds or removes [id]; adding past the cap is refused (the list comes back unchanged). */
fun toggleCompare(selected: List<String>, id: String): List<String> = when {
    id in selected -> selected - id
    selected.size >= MAX_COMPARE -> selected
    else -> selected + id
}

data class CompareRow(val label: String, val values: List<String>, val numeric: Boolean = false)

private const val DASH = "—"

private fun sqm(value: Double?): String =
    if (value != null && value > 0) "${NumberFormat.getNumberInstance(Locale("en", "PH")).format(value)} sqm" else DASH

private fun count(value: Int?): String = if (value != null && value >= 0) value.toString() else DASH

/** One row per attribute, one cell per listing, in the order the listings were picked (web's rows). */
fun compareRows(properties: List<Property>): List<CompareRow> = listOf(
    CompareRow("Price", properties.map { formatPropertyPrice(it) }, numeric = true),
    CompareRow("Status", properties.map { it.status }),
    CompareRow("Type", properties.map { it.type.ifBlank { DASH } }),
    CompareRow("Location", properties.map { it.location.ifBlank { DASH } }),
    CompareRow("Lot area", properties.map { sqm(it.lotArea) }, numeric = true),
    CompareRow("Floor area", properties.map { sqm(it.floorArea) }, numeric = true),
    CompareRow(
        "Price per sqm of floor area",
        properties.map { p -> p.floorArea?.takeIf { it > 0 }?.let { formatCurrency(p.price / it) } ?: DASH },
        numeric = true
    ),
    CompareRow("Bedrooms", properties.map { count(it.bedrooms) }, numeric = true),
    CompareRow("Bathrooms", properties.map { count(it.bathrooms) }, numeric = true),
    CompareRow("Parking", properties.map { count(it.parkingSlots) }, numeric = true),
    CompareRow("Storeys", properties.map { count(it.stories) }, numeric = true)
)
