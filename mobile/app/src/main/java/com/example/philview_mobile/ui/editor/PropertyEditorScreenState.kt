package com.example.philview_mobile.ui.editor

import com.example.philview_mobile.domain.editor.model.EditorUiState
import com.example.philview_mobile.domain.editor.model.FloorModel
import com.example.philview_mobile.domain.editor.model.FurnitureCatalogItem
import com.example.philview_mobile.domain.editor.model.FurniturePlacement
import com.example.philview_mobile.domain.editor.model.PropertyLayoutState
import com.example.philview_mobile.domain.editor.model.PropertyModel

data class PropertyEditorScreenState(
    val propertyModel: PropertyModel? = null,
    val layoutState: PropertyLayoutState? = null,
    val uiState: EditorUiState = EditorUiState(),
    val furnitureCatalog: List<FurnitureCatalogItem> = emptyList(),
    val armedFurnitureId: String? = null
) {
    val activeFloor: FloorModel?
        get() = propertyModel?.floors?.firstOrNull { it.floorId == layoutState?.activeFloorId }

    val activePlacements: List<FurniturePlacement>
        get() = layoutState
            ?.floors
            ?.get(layoutState.activeFloorId)
            ?.placements
            .orEmpty()

    val selectedPlacement: FurniturePlacement?
        get() {
            val selectedId = layoutState?.selection?.selectedPlacementId ?: return null
            return layoutState.floors.values
                .asSequence()
                .flatMap { it.placements.asSequence() }
                .firstOrNull { it.placementId == selectedId }
        }
}
