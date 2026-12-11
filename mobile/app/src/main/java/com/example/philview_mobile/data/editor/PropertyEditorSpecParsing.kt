package com.example.philview_mobile.data.editor

import com.example.philview_mobile.domain.editor.model.FloorModel
import com.example.philview_mobile.domain.editor.model.PropertyModel
import kotlinx.serialization.json.Json

/**
 * What happened when a property's `editorSpecUrl` was resolved.
 *
 * A5. `PropertyEditorSpecDataSource.load` used to return `null` for **three** unrelated situations —
 * the fetch failed, the JSON did not parse, or it parsed but described no floors — and the caller
 * did `explicit ?: toFallbackPropertyModel()`. Nothing anywhere distinguished "this property has no
 * spec, as intended" from "this property has a spec and we could not read it", so a broken spec
 * silently became a *different, generated* building and looked exactly like normal operation.
 *
 * That is the same collapse `LayoutStore` exists to prevent (B33/B34), one layer over.
 */
enum class PropertyEditorSpecOutcome {
    /** The spec was fetched, parsed, and describes at least one floor. */
    LOADED,

    /** The property carries no `editorSpecUrl`. The fallback model is the correct, intended answer. */
    NOT_CONFIGURED,

    /** The spec URL is set but the bytes could not be fetched (network, 404, an HTML error page). */
    FETCH_FAILED,

    /** The bytes arrived but are not a valid `PropertyModel`. */
    PARSE_FAILED,

    /** Valid JSON that declares no floors — structurally fine, unusable as an editor model. */
    NO_FLOORS;

    /** True when a generated fallback was substituted for a spec that was *supposed* to load. */
    val isSilentSubstitution: Boolean
        get() = this == FETCH_FAILED || this == PARSE_FAILED || this == NO_FLOORS
}

data class PropertyEditorSpecResult(
    val outcome: PropertyEditorSpecOutcome,
    val model: PropertyModel? = null
)

/** The one parser configuration, shared by the data source and its tests so the two cannot drift. */
internal val propertyEditorSpecJson = Json {
    ignoreUnknownKeys = true
    explicitNulls = false
}

/**
 * Turns a fetched spec payload into a named outcome.
 *
 * Pure on purpose: the interesting behaviour here is *which* of the failure modes a given payload
 * is, and that should be testable without a network, a cache directory or an Android runtime —
 * the same reason `PropertyLayoutSync`'s decisions were lifted behind a seam.
 *
 * @param payload the spec body, or `null` when the fetch itself failed.
 */
fun parsePropertyEditorSpec(payload: String?): PropertyEditorSpecResult {
    if (payload == null) {
        return PropertyEditorSpecResult(PropertyEditorSpecOutcome.FETCH_FAILED)
    }

    val parsed = runCatching {
        propertyEditorSpecJson.decodeFromString<PropertyModel>(payload)
    }.getOrNull() ?: return PropertyEditorSpecResult(PropertyEditorSpecOutcome.PARSE_FAILED)

    if (parsed.floors.isEmpty()) {
        return PropertyEditorSpecResult(PropertyEditorSpecOutcome.NO_FLOORS)
    }

    return PropertyEditorSpecResult(
        outcome = PropertyEditorSpecOutcome.LOADED,
        // Floors arrive in whatever order the spec author wrote them; the editor's floor bar and
        // the layout document both assume level order.
        model = parsed.copy(floors = parsed.floors.sortedBy(FloorModel::levelIndex))
    )
}
