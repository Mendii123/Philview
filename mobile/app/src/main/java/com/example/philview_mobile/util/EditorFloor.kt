package com.example.philview_mobile.util

/**
 * The floor the 3D furniture editor opens on: `floor_1` when the property has it, else (multi-storey)
 * the first `floor_*` model, else the whole model. Lifted unchanged out of PropertyDetailScreen so
 * the interior request list's "View in 3D" opens on the same floor.
 */
fun defaultEditorFloorId(arModelKeys: Set<String>, stories: Int): String = when {
    "floor_1" in arModelKeys -> "floor_1"
    stories > 1 && arModelKeys.any { it.startsWith("floor_") } ->
        arModelKeys.filter { it.startsWith("floor_") }.sorted().firstOrNull() ?: "whole"
    else -> "whole"
}
