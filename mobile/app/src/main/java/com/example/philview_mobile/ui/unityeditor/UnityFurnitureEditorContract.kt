package com.example.philview_mobile.ui.unityeditor

import com.example.philview_mobile.domain.editor.model.FurnitureCatalogItem
import com.example.philview_mobile.domain.editor.model.PropertyLayoutDocument
import com.example.philview_mobile.domain.editor.model.PropertyModel
import kotlinx.serialization.Serializable

internal object UnityFurnitureEditorContract {
    const val EXTRA_SESSION_PAYLOAD = "unityFurnitureEditor.sessionPayload"
    const val EXTRA_RESULT_PAYLOAD = "unityFurnitureEditor.resultPayload"
    const val EXTRA_RESULT_FILE_PATH = "unityFurnitureEditor.resultFilePath"
    const val UNITY_PLAYER_ACTIVITY_CLASS = "com.example.philview_mobile.unity.UnityFurniturePlayerActivity"
}

@Serializable
internal data class UnityFurnitureEditorSessionPayload(
    val property: PropertyModel,
    val furnitureCatalog: List<FurnitureCatalogItem>,
    val layout: PropertyLayoutDocument,
    val entrySource: String
)

@Serializable
internal data class UnityFurnitureEditorResultPayload(
    val propertyId: String,
    val status: UnityFurnitureEditorResultStatus,
    val layout: PropertyLayoutDocument? = null,
    val message: String? = null
)

@Serializable
internal enum class UnityFurnitureEditorResultStatus {
    Saved,
    Cancelled,
    Error
}
