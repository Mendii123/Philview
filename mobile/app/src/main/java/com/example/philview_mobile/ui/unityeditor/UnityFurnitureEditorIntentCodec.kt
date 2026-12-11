package com.example.philview_mobile.ui.unityeditor

import kotlinx.serialization.decodeFromString
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.Json

internal object UnityFurnitureEditorIntentCodec {
    private val json = Json {
        ignoreUnknownKeys = true
        encodeDefaults = true
    }

    fun encodeSession(payload: UnityFurnitureEditorSessionPayload): String = json.encodeToString(payload)

    fun decodeSession(raw: String?): UnityFurnitureEditorSessionPayload? {
        if (raw.isNullOrBlank()) return null
        return runCatching { json.decodeFromString<UnityFurnitureEditorSessionPayload>(raw) }.getOrNull()
    }

    fun encodeResult(payload: UnityFurnitureEditorResultPayload): String = json.encodeToString(payload)

    fun decodeResult(raw: String?): UnityFurnitureEditorResultPayload? {
        if (raw.isNullOrBlank()) return null
        return runCatching { json.decodeFromString<UnityFurnitureEditorResultPayload>(raw) }.getOrNull()
    }
}
