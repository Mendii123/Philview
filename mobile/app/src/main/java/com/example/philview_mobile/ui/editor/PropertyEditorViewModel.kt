package com.example.philview_mobile.ui.editor

import android.app.Application
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import com.example.philview_mobile.data.FirebaseProvider
import com.example.philview_mobile.data.editor.DefaultPropertyEditorRepository
import com.example.philview_mobile.data.editor.LayoutFrameUnresolvedException
import com.example.philview_mobile.data.editor.PropertyEditorRepository
import com.example.philview_mobile.ui.unityeditor.layoutSavedMessage
import com.example.philview_mobile.domain.editor.model.CameraMode
import com.example.philview_mobile.domain.editor.model.EditMode
import com.example.philview_mobile.domain.editor.model.EditorUiState
import com.example.philview_mobile.domain.editor.model.FloorLayoutDocument
import com.example.philview_mobile.domain.editor.model.FloorLayoutState
import com.example.philview_mobile.domain.editor.model.FurniturePlacement
import com.example.philview_mobile.domain.editor.model.PropertyLayoutDocument
import com.example.philview_mobile.domain.editor.model.PropertyLayoutState
import com.example.philview_mobile.domain.editor.model.PropertyModel
import com.example.philview_mobile.domain.editor.model.SaveState
import com.example.philview_mobile.domain.editor.model.SelectionState
import com.example.philview_mobile.domain.editor.model.Transform3D
import com.example.philview_mobile.interaction.PlacementValidator
import com.example.philview_mobile.model.Property
import com.example.philview_mobile.util.mirroredForNativeEditor
import com.google.firebase.firestore.FirebaseFirestoreException
import kotlinx.coroutines.Job
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.launch
import java.util.UUID

class PropertyEditorViewModel(
    application: Application
) : AndroidViewModel(application) {

    private val repository: PropertyEditorRepository = DefaultPropertyEditorRepository(application)
    private val placementValidator = PlacementValidator()
    private val userId = FirebaseProvider.auth.currentUser?.uid.orEmpty().ifBlank { "anonymous" }

    private val _propertyModel = MutableStateFlow<PropertyModel?>(null)
    private val _layoutState = MutableStateFlow<PropertyLayoutState?>(null)
    private val _uiState = MutableStateFlow(EditorUiState())
    private val _catalog = MutableStateFlow<List<com.example.philview_mobile.domain.editor.model.FurnitureCatalogItem>>(emptyList())
    private val _armedFurnitureId = MutableStateFlow<String?>(null)

    val screenState: StateFlow<PropertyEditorScreenState> = combine(
        _propertyModel,
        _layoutState,
        _uiState,
        _catalog,
        _armedFurnitureId
    ) { propertyModel, layoutState, uiState, catalog, armedFurnitureId ->
        PropertyEditorScreenState(
            propertyModel = propertyModel,
            layoutState = layoutState,
            uiState = uiState,
            furnitureCatalog = catalog,
            armedFurnitureId = armedFurnitureId
        )
    }.stateIn(
        scope = viewModelScope,
        started = SharingStarted.WhileSubscribed(5_000),
        initialValue = PropertyEditorScreenState()
    )

    private var catalogJob: Job? = null
    private var initializeJob: Job? = null
    private var layoutCreatedAtEpochMs: Long = System.currentTimeMillis()
    private var orphanedPlacements = emptyList<com.example.philview_mobile.domain.editor.model.OrphanedPlacementDocument>()
    private var catalogWarningShown = false

    fun initialize(
        propertyId: String,
        initialFloorId: String?,
        initialProperty: Property?
    ) {
        if (_propertyModel.value?.propertyId == propertyId && _layoutState.value != null) return

        catalogJob?.cancel()
        initializeJob?.cancel()
        catalogWarningShown = false
        _propertyModel.value = null
        _layoutState.value = null
        _catalog.value = emptyList()
        _armedFurnitureId.value = null
        _uiState.value = EditorUiState(
            isLoading = true,
            propertyName = initialProperty?.name.orEmpty()
        )

        if (propertyId.isBlank()) {
            _uiState.value = EditorUiState(
                isLoading = false,
                propertyName = initialProperty?.name.orEmpty(),
                error = "This editor entry is missing a property id."
            )
            return
        }

        catalogJob = viewModelScope.launch {
            repository.observeFurnitureCatalog().collect { result ->
                _catalog.value = result.data.orEmpty().filter { it.modelUri.isNotBlank() }
                if (result.error != null && !catalogWarningShown) {
                    catalogWarningShown = true
                    _uiState.update {
                        it.copy(message = buildCatalogWarning(result.error))
                    }
                }
            }
        }

        initializeJob = viewModelScope.launch {
            val propertyResult = repository.loadProperty(
                propertyId = propertyId,
                fallbackProperty = initialProperty
            )
            val property = propertyResult.data
            if (property == null) {
                _uiState.value = EditorUiState(
                    isLoading = false,
                    propertyName = initialProperty?.name.orEmpty(),
                    error = buildPropertyLoadError(propertyResult.error)
                )
                return@launch
            }
            val propertyModel = repository.resolvePropertyModel(property)
            if (propertyModel.floors.isEmpty()) {
                _uiState.value = EditorUiState(
                    isLoading = false,
                    propertyName = property.name,
                    error = "No editor-ready floor models are available for this property."
                )
                return@launch
            }

            val layoutResult = repository.loadLayout(userId, propertyId)
            if (layoutResult.error != null) {
                // Same guard as the Unity editor: opening empty over a layout we merely failed to
                // read would let the next save destroy it (B34). The same holds for a layout the
                // B82 conversion could not fully convert: saving it would drop what was held back.
                _uiState.value = EditorUiState(
                    isLoading = false,
                    propertyName = property.name,
                    error = if (layoutResult.error is LayoutFrameUnresolvedException) {
                        "Part of your saved layout was made with an older version of the app and " +
                            "could not be converted, so the editor stayed closed to avoid losing it."
                    } else {
                        "Your saved layout could not be loaded, so the editor stayed closed " +
                            "to avoid overwriting it. Please try again later."
                    }
                )
                return@launch
            }
            val saved = layoutResult.data
            layoutCreatedAtEpochMs = saved?.createdAtEpochMs ?: System.currentTimeMillis()
            orphanedPlacements = saved?.orphanedPlacements.orEmpty()

            val initialState = restoreLayoutState(
                propertyModel = propertyModel,
                saved = saved,
                requestedFloorId = initialFloorId
            )
            _propertyModel.value = propertyModel
            _layoutState.value = initialState
            _uiState.value = EditorUiState(
                isLoading = false,
                propertyName = propertyModel.propertyName,
                floorTabs = propertyModel.floors.map { it.floorId to it.floorName },
                activeFloorId = initialState.activeFloorId,
                editMode = EditMode.Select,
                isCatalogOpen = false,
                isTopViewEnabled = initialState.cameraState.mode == CameraMode.TopDownOrtho,
                saveState = SaveState.Idle
            )
        }
    }

    fun onCatalogVisibilityChanged(isOpen: Boolean) {
        _uiState.update { it.copy(isCatalogOpen = isOpen) }
    }

    fun onArmFurniture(furnitureId: String?) {
        _armedFurnitureId.value = furnitureId
        _uiState.update {
            it.copy(
                editMode = if (furnitureId == null) EditMode.Select else EditMode.Add,
                isCatalogOpen = furnitureId == null && it.isCatalogOpen
            )
        }
    }

    fun onFloorSelected(floorId: String) {
        val propertyModel = _propertyModel.value ?: return
        val current = _layoutState.value ?: return
        if (propertyModel.floors.none { it.floorId == floorId } || current.activeFloorId == floorId) return
        _layoutState.value = current.copy(
            activeFloorId = floorId,
            floors = current.floors.mapValues { (id, floor) -> floor.copy(isVisible = id == floorId) },
            selection = SelectionState(selectedFloorId = floorId)
        )
        _uiState.update {
            it.copy(
                activeFloorId = floorId,
                editMode = EditMode.Select
            )
        }
        _armedFurnitureId.value = null
    }

    fun onPlacementSelected(placementId: String?) {
        val current = _layoutState.value ?: return
        val selectedPlacement = current.floors.values
            .asSequence()
            .flatMap { it.placements.asSequence() }
            .firstOrNull { it.placementId == placementId }

        _layoutState.value = current.copy(
            selection = current.selection.copy(
                selectedFloorId = current.activeFloorId,
                selectedPlacementId = placementId,
                selectedFurnitureId = selectedPlacement?.furnitureId
            )
        )
        _uiState.update {
            it.copy(
                editMode = when {
                    placementId == null -> EditMode.Select
                    it.editMode == EditMode.Move -> EditMode.Move
                    else -> EditMode.Select
                }
            )
        }
        _armedFurnitureId.value = null
    }

    fun onPlacementAdded(
        floorId: String,
        furnitureId: String,
        transform: Transform3D
    ) {
        val current = _layoutState.value ?: return
        val updatedPlacement = FurniturePlacement(
            placementId = "placement_${UUID.randomUUID()}",
            furnitureId = furnitureId,
            floorId = floorId,
            localTransform = transform,
            createdAtEpochMs = System.currentTimeMillis(),
            updatedAtEpochMs = System.currentTimeMillis()
        )
        val updated = current.updateFloorPlacements(floorId) { it + updatedPlacement }
            .copy(
                selection = SelectionState(
                    selectedFloorId = floorId,
                    selectedPlacementId = updatedPlacement.placementId,
                    selectedFurnitureId = furnitureId
                ),
                saveState = SaveState.Dirty
            )
        _layoutState.value = updated
        _uiState.update {
            it.copy(
                editMode = EditMode.Select,
                saveState = SaveState.Dirty,
                message = "Added ${catalogLabelFor(furnitureId)}."
            )
        }
        _armedFurnitureId.value = null
    }

    fun onPlacementTransformCommitted(
        placementId: String,
        transform: Transform3D
    ) {
        val current = _layoutState.value ?: return
        var updatedSelectionFurnitureId: String? = null
        val updated = current.mapPlacements { placement ->
            if (placement.placementId == placementId) {
                updatedSelectionFurnitureId = placement.furnitureId
                placement.copy(
                    localTransform = transform,
                    updatedAtEpochMs = System.currentTimeMillis()
                )
            } else {
                placement
            }
        }.copy(
            selection = current.selection.copy(
                selectedPlacementId = placementId,
                selectedFurnitureId = updatedSelectionFurnitureId ?: current.selection.selectedFurnitureId
            ),
            saveState = SaveState.Dirty
        )
        _layoutState.value = updated
        _uiState.update { it.copy(saveState = SaveState.Dirty) }
    }

    fun rotateSelected(deltaYawDegrees: Float) {
        val current = _layoutState.value ?: return
        val selectedPlacementId = current.selection.selectedPlacementId ?: return
        val placement = current.findPlacement(selectedPlacementId) ?: return
        val proposedTransform = placement.localTransform.copy(
            rotationEulerDeg = placement.localTransform.rotationEulerDeg.copy(
                y = normalizeDegrees(placement.localTransform.rotationEulerDeg.y + deltaYawDegrees)
            )
        )
        tryApplyValidatedTransform(
            current = current,
            placement = placement,
            proposedTransform = proposedTransform,
            rejectionMessage = "Rotation would cause a collision."
        )
    }

    fun nudgeSelected(deltaX: Float, deltaZ: Float) {
        val current = _layoutState.value ?: return
        val selectedPlacementId = current.selection.selectedPlacementId ?: return
        val placement = current.findPlacement(selectedPlacementId) ?: return
        val proposedTransform = placementValidator.snapTransform(
            placement.localTransform.copy(
                position = placement.localTransform.position.copy(
                    x = placement.localTransform.position.x + deltaX,
                    z = placement.localTransform.position.z + deltaZ
                )
            )
        )
        tryApplyValidatedTransform(
            current = current,
            placement = placement,
            proposedTransform = proposedTransform,
            rejectionMessage = "Movement would cause a collision."
        )
    }

    fun scaleSelected(scaleValue: Float) {
        val current = _layoutState.value ?: return
        val selectedPlacementId = current.selection.selectedPlacementId ?: return
        val placement = current.findPlacement(selectedPlacementId) ?: return
        val catalogItem = _catalog.value.firstOrNull { it.furnitureId == placement.furnitureId } ?: run {
            showMessage("This furniture can’t be scaled right now.")
            return
        }
        val clampedScale = scaleValue.coerceIn(catalogItem.scaleRange.min, catalogItem.scaleRange.max)
        val proposedTransform = placement.localTransform.copy(
            scale = com.example.philview_mobile.domain.editor.model.Vec3(clampedScale, clampedScale, clampedScale)
        )
        tryApplyValidatedTransform(
            current = current,
            placement = placement,
            proposedTransform = proposedTransform,
            rejectionMessage = "Scaling would cause a collision."
        )
    }

    fun deleteSelected() {
        val current = _layoutState.value ?: return
        val selectedPlacementId = current.selection.selectedPlacementId ?: return
        val updated = current.updateFloorPlacements(current.activeFloorId) { placements ->
            placements.filterNot { it.placementId == selectedPlacementId }
        }.copy(
            selection = SelectionState(selectedFloorId = current.activeFloorId),
            saveState = SaveState.Dirty
        )
        _layoutState.value = updated
        _uiState.update {
            it.copy(
                editMode = EditMode.Select,
                saveState = SaveState.Dirty,
                message = "Deleted furniture."
            )
        }
    }

    fun duplicateSelected() {
        val current = _layoutState.value ?: return
        val selected = current.findPlacement(current.selection.selectedPlacementId ?: return) ?: return
        val propertyModel = _propertyModel.value ?: return
        val floor = propertyModel.floors.firstOrNull { it.floorId == selected.floorId } ?: return
        val catalogById = _catalog.value.associateBy { it.furnitureId }
        val catalogItem = catalogById[selected.furnitureId] ?: run {
            showMessage("This furniture can’t be duplicated right now.")
            return
        }
        val desiredTransform = selected.localTransform.copy(
            position = selected.localTransform.position.copy(
                x = selected.localTransform.position.x + 0.25f,
                z = selected.localTransform.position.z + 0.25f
            )
        )
        val resolvedTransform = placementValidator.findNearestValidTransform(
            floor = floor,
            desiredTransform = desiredTransform,
            candidateCatalogItem = catalogItem,
            siblingPlacements = current.floors[selected.floorId]?.placements.orEmpty(),
            catalogById = catalogById,
            runtimeBounds = floor.renderBounds
        ) ?: run {
            showMessage("Couldn't find space to duplicate this furniture.")
            return
        }
        val duplicated = selected.copy(
            placementId = "placement_${UUID.randomUUID()}",
            localTransform = resolvedTransform,
            createdAtEpochMs = System.currentTimeMillis(),
            updatedAtEpochMs = System.currentTimeMillis()
        )
        val updated = current.updateFloorPlacements(selected.floorId) { placements -> placements + duplicated }
            .copy(
                selection = SelectionState(
                    selectedFloorId = selected.floorId,
                    selectedPlacementId = duplicated.placementId,
                    selectedFurnitureId = duplicated.furnitureId
                ),
                saveState = SaveState.Dirty
            )
        _layoutState.value = updated
        _uiState.update {
            it.copy(
                saveState = SaveState.Dirty,
                message = if (resolvedTransform != desiredTransform) {
                    "Duplicated ${catalogLabelFor(duplicated.furnitureId)} and moved it to the nearest open spot."
                } else {
                    "Duplicated ${catalogLabelFor(duplicated.furnitureId)}."
                }
            )
        }
    }

    fun toggleMoveMode() {
        val current = _layoutState.value ?: return
        if (current.selection.selectedPlacementId == null) return
        _uiState.update {
            it.copy(
                editMode = if (it.editMode == EditMode.Move) EditMode.Select else EditMode.Move
            )
        }
        _armedFurnitureId.value = null
    }

    fun toggleTopView() {
        val current = _layoutState.value ?: return
        val nextMode = if (current.cameraState.mode == CameraMode.TopDownOrtho) {
            CameraMode.PerspectiveOrbit
        } else {
            CameraMode.TopDownOrtho
        }
        _layoutState.value = current.copy(
            cameraState = current.cameraState.copy(mode = nextMode)
        )
        _uiState.update { it.copy(isTopViewEnabled = nextMode == CameraMode.TopDownOrtho) }
    }

    fun setCameraMode(mode: CameraMode) {
        val current = _layoutState.value ?: return
        if (current.cameraState.mode == mode) return
        _layoutState.value = current.copy(
            cameraState = current.cameraState.copy(mode = mode)
        )
        _uiState.update { it.copy(isTopViewEnabled = mode == CameraMode.TopDownOrtho) }
    }

    fun clearSelection() {
        onPlacementSelected(null)
    }

    fun clearMessage() {
        _uiState.update { it.copy(message = null) }
    }

    fun showMessage(message: String) {
        _uiState.update { it.copy(message = message) }
    }

    fun saveLayout() {
        val propertyModel = _propertyModel.value ?: return
        val layoutState = _layoutState.value ?: return
        _uiState.update { it.copy(saveState = SaveState.Saving, message = null, error = null) }
        _layoutState.value = layoutState.copy(saveState = SaveState.Saving)
        viewModelScope.launch {
            runCatching {
                repository.saveLayout(
                    userId = userId,
                    document = PropertyLayoutDocument(
                        layoutId = layoutState.layoutId,
                        propertyId = layoutState.propertyId,
                        propertyAssetVersion = propertyModel.assetVersion,
                        lastActiveFloorId = layoutState.activeFloorId,
                        createdAtEpochMs = layoutCreatedAtEpochMs,
                        updatedAtEpochMs = System.currentTimeMillis(),
                        floors = layoutState.floors.values.map { floor ->
                            FloorLayoutDocument(
                                floorId = floor.floorId,
                                updatedAtEpochMs = System.currentTimeMillis(),
                                // B88: back from this editor's glTF-x to the stored, Unity-mirrored X.
                                placements = floor.placements.map { it.mirroredForNativeEditor() }
                            )
                        },
                        // Never edited here, so still in the stored frame they were loaded in.
                        orphanedPlacements = orphanedPlacements
                    )
                )
            }.onSuccess { outcome ->
                val savedAt = System.currentTimeMillis()
                _layoutState.value = layoutState.markSaved(savedAt)
                _uiState.update {
                    it.copy(
                        saveState = SaveState.Saved,
                        message = layoutSavedMessage(outcome, "Saved layout for ${propertyModel.propertyName}.")
                    )
                }
            }.onFailure { error ->
                _layoutState.value = layoutState.copy(saveState = SaveState.Error)
                _uiState.update {
                    it.copy(
                        saveState = SaveState.Error,
                        message = error.localizedMessage ?: "Unable to save this layout."
                    )
                }
            }
        }
    }

    private fun buildCatalogWarning(error: Throwable): String {
        return when {
            error.isPermissionDenied() -> "Furniture catalog access is not allowed for this account. You can still open the editor, but adding new furniture is unavailable."
            else -> error.localizedMessage ?: "Furniture catalog is temporarily unavailable."
        }
    }

    private fun buildPropertyLoadError(error: Throwable?): String {
        return when {
            error == null -> "The selected property could not be loaded for the editor."
            error.isPermissionDenied() -> "The editor cannot load this property because Firestore access was denied for your account."
            else -> error.localizedMessage ?: "The editor cannot load this property right now."
        }
    }

    private fun Throwable.isPermissionDenied(): Boolean {
        return this is FirebaseFirestoreException && code == FirebaseFirestoreException.Code.PERMISSION_DENIED
    }

    private fun restoreLayoutState(
        propertyModel: PropertyModel,
        saved: PropertyLayoutDocument?,
        requestedFloorId: String?
    ): PropertyLayoutState {
        val validFloorIds = propertyModel.floors.map { it.floorId }.toSet()
        val floorStates = propertyModel.floors.associate { floor ->
            // B88: this editor renders the floor file unmirrored, so it works in glTF-x; the stored
            // layout holds Unity-mirrored X. Converted here and back in saveLayout, nowhere else.
            val placements = saved?.floors
                ?.firstOrNull { it.floorId == floor.floorId }
                ?.placements
                .orEmpty()
                .filter { it.floorId == floor.floorId }
                .map { it.mirroredForNativeEditor() }
            floor.floorId to FloorLayoutState(
                floorId = floor.floorId,
                placements = placements,
                isVisible = false,
                isLoadedInRenderer = false,
                hasUnsavedChanges = false
            )
        }
        val resolvedFloor = when {
            !requestedFloorId.isNullOrBlank() && requestedFloorId in validFloorIds -> requestedFloorId
            !saved?.lastActiveFloorId.isNullOrBlank() && saved?.lastActiveFloorId in validFloorIds -> saved?.lastActiveFloorId.orEmpty()
            else -> propertyModel.floors.first().floorId
        }
        return PropertyLayoutState(
            propertyId = propertyModel.propertyId,
            layoutId = saved?.layoutId ?: "$userId::${propertyModel.propertyId}",
            activeFloorId = resolvedFloor,
            floors = floorStates.mapValues { (floorId, floorState) ->
                floorState.copy(isVisible = floorId == resolvedFloor)
            },
            selection = SelectionState(selectedFloorId = resolvedFloor),
            saveState = SaveState.Idle,
            lastSavedAtEpochMs = saved?.updatedAtEpochMs
        )
    }

    private fun catalogLabelFor(furnitureId: String): String {
        return _catalog.value.firstOrNull { it.furnitureId == furnitureId }?.name ?: "furniture"
    }

    private fun tryApplyValidatedTransform(
        current: PropertyLayoutState,
        placement: FurniturePlacement,
        proposedTransform: Transform3D,
        rejectionMessage: String
    ) {
        val propertyModel = _propertyModel.value ?: return
        val floor = propertyModel.floors.firstOrNull { it.floorId == placement.floorId } ?: return
        val catalogById = _catalog.value.associateBy { it.furnitureId }
        val catalogItem = catalogById[placement.furnitureId] ?: run {
            showMessage("Furniture data is unavailable for this edit.")
            return
        }
        val validation = placementValidator.validate(
            floor = floor,
            candidateTransform = proposedTransform,
            candidateCatalogItem = catalogItem,
            siblingPlacements = current.floors[placement.floorId]
                ?.placements
                .orEmpty()
                .filterNot { it.placementId == placement.placementId },
            catalogById = catalogById,
            runtimeBounds = floor.renderBounds
        )
        if (!validation.isValid) {
            showMessage(validation.reason ?: rejectionMessage)
            return
        }
        onPlacementTransformCommitted(
            placementId = placement.placementId,
            transform = proposedTransform
        )
    }

    private fun PropertyLayoutState.findPlacement(placementId: String): FurniturePlacement? {
        return floors.values.asSequence()
            .flatMap { it.placements.asSequence() }
            .firstOrNull { it.placementId == placementId }
    }

    private fun PropertyLayoutState.updateFloorPlacements(
        floorId: String,
        updater: (List<FurniturePlacement>) -> List<FurniturePlacement>
    ): PropertyLayoutState {
        val updatedFloors = floors.toMutableMap()
        val currentFloor = updatedFloors[floorId] ?: return this
        updatedFloors[floorId] = currentFloor.copy(
            placements = updater(currentFloor.placements),
            hasUnsavedChanges = true,
            isVisible = currentFloor.floorId == activeFloorId
        )
        return copy(
            floors = updatedFloors,
            saveState = SaveState.Dirty
        )
    }

    private fun PropertyLayoutState.mapPlacements(
        transform: (FurniturePlacement) -> FurniturePlacement
    ): PropertyLayoutState {
        val updatedFloors = floors.mapValues { (_, floor) ->
            val newPlacements = floor.placements.map(transform)
            val changed = newPlacements != floor.placements
            floor.copy(
                placements = newPlacements,
                hasUnsavedChanges = floor.hasUnsavedChanges || changed
            )
        }
        return copy(
            floors = updatedFloors,
            saveState = SaveState.Dirty
        )
    }

    private fun PropertyLayoutState.markSaved(savedAt: Long): PropertyLayoutState {
        val updatedFloors = floors.mapValues { (_, floor) -> floor.copy(hasUnsavedChanges = false) }
        return copy(
            floors = updatedFloors,
            saveState = SaveState.Saved,
            lastSavedAtEpochMs = savedAt
        )
    }

    private fun normalizeDegrees(value: Float): Float {
        val mod = value % 360f
        return if (mod < 0f) mod + 360f else mod
    }
}

private inline fun MutableStateFlow<EditorUiState>.update(transform: (EditorUiState) -> EditorUiState) {
    value = transform(value)
}
