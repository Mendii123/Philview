package com.example.philview_mobile.data.editor

import android.content.Context
import android.util.Log
import com.example.philview_mobile.domain.editor.model.PropertyLayoutDocument
import java.io.File
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlinx.serialization.json.Json

class PropertyLayoutLocalDataSource(
    private val context: Context
) : LayoutStore {
    private val json = Json {
        prettyPrint = true
        encodeDefaults = true
        ignoreUnknownKeys = true
    }

    /**
     * Returns `null` only when this device genuinely has no cached layout. An unreadable or
     * corrupt file throws instead, so [PropertyLayoutSync] can fall through to the cloud rather
     * than mistaking a broken cache for "no saved layout" (B34).
     */
    override suspend fun load(
        userId: String,
        propertyId: String
    ): PropertyLayoutDocument? = withContext(Dispatchers.IO) {
        val file = layoutFile(userId, propertyId)
        if (!file.exists()) return@withContext null
        try {
            json.decodeFromString<PropertyLayoutDocument>(file.readText())
        } catch (error: Exception) {
            Log.w(TAG, "local layout cache unreadable (${file.name}); will try the cloud", error)
            throw error
        }
    }

    override suspend fun save(
        userId: String,
        document: PropertyLayoutDocument
    ): Unit = withContext(Dispatchers.IO) {
        val file = layoutFile(userId, document.propertyId)
        file.parentFile?.mkdirs()
        file.writeText(json.encodeToString(PropertyLayoutDocument.serializer(), document))
    }

    private fun layoutFile(userId: String, propertyId: String): File {
        val safeUser = userId.ifBlank { "anonymous" }.replace(unsafeFileChars, "_")
        val safeProperty = propertyId.ifBlank { "unknown_property" }.replace(unsafeFileChars, "_")
        return File(context.filesDir, "property_layouts/$safeUser/$safeProperty.json")
    }

    private companion object {
        const val TAG = "PhilviewEditor"
        val unsafeFileChars = Regex("[^a-zA-Z0-9._-]")
    }
}
