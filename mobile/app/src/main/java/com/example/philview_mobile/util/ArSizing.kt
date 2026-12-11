package com.example.philview_mobile.util

import com.example.philview_mobile.model.ArScaleProfile
import com.example.philview_mobile.model.FurnitureItem
import com.example.philview_mobile.model.PropertyArModel
import kotlin.math.max
import kotlin.math.min

private fun roundToTwo(value: Float): Float = kotlin.math.round(value * 100f) / 100f

private fun clamp(value: Float, minValue: Float, maxValue: Float): Float = min(max(value, minValue), maxValue)

private fun buildScaleProfile(
    targetMeters: Float,
    minFactor: Float = 0.6f,
    maxFactor: Float = 1.55f
): ArScaleProfile {
    val safeTarget = roundToTwo(targetMeters)
    val minMeters = roundToTwo(clamp(safeTarget * minFactor, 0.5f, safeTarget))
    val maxMeters = roundToTwo(max(safeTarget * maxFactor, safeTarget + 0.5f))
    return ArScaleProfile(
        targetMeters = safeTarget,
        minMeters = minMeters,
        maxMeters = maxMeters
    )
}

private fun inferPropertyBaseMeters(propertyType: String): Float {
    val normalized = propertyType.trim().lowercase()
    if (normalized.isBlank()) return 8f
    return when {
        Regex("(industrial|warehouse|factory)").containsMatchIn(normalized) -> 10f
        Regex("(commercial|office|retail|mall)").containsMatchIn(normalized) -> 9f
        Regex("(condo|minium|apartment|tower)").containsMatchIn(normalized) -> 8.5f
        Regex("(house|villa|residential|bungalow|home)").containsMatchIn(normalized) -> 7.5f
        Regex("(townhouse|townhome|duplex)").containsMatchIn(normalized) -> 7f
        else -> 8f
    }
}

fun defaultPropertyModelScaleProfile(
    propertyType: String,
    stories: Int,
    variantKey: String
): ArScaleProfile {
    val safeStories = max(1, stories)
    val storyBonus = min(safeStories - 1, 6) * 0.55f
    val wholeTarget = inferPropertyBaseMeters(propertyType) + storyBonus

    return when {
        variantKey == "whole" -> buildScaleProfile(clamp(wholeTarget, 6.5f, 12f))
        variantKey.startsWith("floor_") -> buildScaleProfile(clamp(wholeTarget * 0.82f, 5f, 10.5f))
        else -> buildScaleProfile(clamp(wholeTarget * 0.9f, 5.5f, 11f))
    }
}

fun resolvePropertyModelScaleProfile(
    model: PropertyArModel?,
    propertyType: String,
    stories: Int,
    variantKey: String
): ArScaleProfile {
    return model?.scaleProfile ?: defaultPropertyModelScaleProfile(propertyType, stories, variantKey)
}

fun defaultFurnitureScaleProfile(category: String): ArScaleProfile {
    val normalized = category.trim().lowercase()
    return when {
        Regex("(bed|dining table|conference table)").containsMatchIn(normalized) ->
            buildScaleProfile(2.4f, 0.7f, 1.45f)
        Regex("(sofa|couch|sectional|loveseat)").containsMatchIn(normalized) ->
            buildScaleProfile(2.2f, 0.7f, 1.45f)
        Regex("(wardrobe|cabinet|bookshelf|closet|refrigerator|fridge)").containsMatchIn(normalized) ->
            buildScaleProfile(2.0f, 0.65f, 1.45f)
        Regex("(desk|table|island|counter)").containsMatchIn(normalized) ->
            buildScaleProfile(1.8f, 0.65f, 1.45f)
        Regex("(chair|stool|bench|toilet)").containsMatchIn(normalized) ->
            buildScaleProfile(1.1f, 0.65f, 1.5f)
        Regex("(lamp|plant|decor|decoration|nightstand|side table|shelf|art)").containsMatchIn(normalized) ->
            buildScaleProfile(0.75f, 0.65f, 1.6f)
        Regex("(appliance|tv|television|washer|dryer|oven|microwave)").containsMatchIn(normalized) ->
            buildScaleProfile(1.4f, 0.65f, 1.5f)
        else -> buildScaleProfile(1.5f, 0.65f, 1.5f)
    }
}

fun resolveFurnitureScaleProfile(item: FurnitureItem?): ArScaleProfile {
    return item?.scaleProfile ?: defaultFurnitureScaleProfile(item?.category.orEmpty())
}
