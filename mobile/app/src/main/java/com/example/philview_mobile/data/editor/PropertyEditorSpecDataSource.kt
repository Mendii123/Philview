package com.example.philview_mobile.data.editor

class PropertyEditorSpecDataSource(
    private val binaryCache: ModelBinaryCache
) {
    /**
     * A5. Reports *which* outcome occurred instead of collapsing fetch failure, parse failure and
     * "no floors" into a single `null` that the caller could only read as "no spec". The parsing
     * rules themselves live in [parsePropertyEditorSpec] so they can be unit-tested.
     *
     * Note `loadText` passes `requireGlb = false` internally — a spec is JSON, and applying the GLB
     * header check here would reject every valid spec.
     */
    suspend fun load(specUrl: String): PropertyEditorSpecResult {
        val payload = binaryCache.loadText(url = specUrl, bucket = "property_editor_specs")
        return parsePropertyEditorSpec(payload)
    }
}
