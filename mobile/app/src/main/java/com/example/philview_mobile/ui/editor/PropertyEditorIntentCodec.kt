package com.example.philview_mobile.ui.editor

import com.example.philview_mobile.model.Property
import kotlinx.serialization.decodeFromString
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.Json

internal object PropertyEditorIntentCodec {
    private val json = Json {
        ignoreUnknownKeys = true
        encodeDefaults = true
    }

    fun encodeProperty(property: Property): String {
        return json.encodeToString(property)
    }

    fun decodeProperty(raw: String?): Property? {
        if (raw.isNullOrBlank()) return null
        return runCatching { json.decodeFromString<Property>(raw) }.getOrNull()
    }
}
