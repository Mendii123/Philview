package com.example.philview_mobile.util

import com.example.philview_mobile.domain.editor.model.FurnitureCatalogItem
import com.example.philview_mobile.domain.editor.model.PropertyLayoutDocument

fun summarizeInteriorLayout(
    layout: PropertyLayoutDocument,
    floorNames: Map<String, String>,
    catalogItems: Map<String, FurnitureCatalogItem>
): String {
    val floorSummaries = layout.floors
        .filter { it.placements.isNotEmpty() }
        .map { floor ->
            val floorName = floorNames[floor.floorId] ?: floor.floorId
            val itemNames = floor.placements.map { placement ->
                catalogItems[placement.furnitureId]?.name ?: "Unknown item"
            }
            val itemLabel = if (itemNames.size == 1) "item" else "items"
            "$floorName: ${itemNames.joinToString(", ")} — ${itemNames.size} $itemLabel"
        }

    return if (floorSummaries.isEmpty()) "No furniture placed yet." else floorSummaries.joinToString(" | ")
}
