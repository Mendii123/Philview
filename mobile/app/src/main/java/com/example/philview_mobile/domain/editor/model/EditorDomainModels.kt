package com.example.philview_mobile.domain.editor.model

import kotlinx.serialization.Serializable
import kotlinx.serialization.Transient

@Serializable
data class Vec3(
    val x: Float,
    val y: Float,
    val z: Float
)

@Serializable
data class FloorPoint(
    val x: Float,
    val z: Float
)

@Serializable
data class Polygon2D(
    val points: List<FloorPoint>
) {
    companion object {
        fun rectangle(minX: Float, minZ: Float, maxX: Float, maxZ: Float) = Polygon2D(
            points = listOf(
                FloorPoint(minX, minZ),
                FloorPoint(maxX, minZ),
                FloorPoint(maxX, maxZ),
                FloorPoint(minX, maxZ)
            )
        )
    }
}

@Serializable
data class Bounds3D(
    val min: Vec3,
    val max: Vec3
)

@Serializable
data class Transform3D(
    val position: Vec3 = Vec3(0f, 0f, 0f),
    val rotationEulerDeg: Vec3 = Vec3(0f, 0f, 0f),
    val scale: Vec3 = Vec3(1f, 1f, 1f)
)

@Serializable
data class ScaleRange(
    val min: Float = 1f,
    val max: Float = 1f,
    val default: Float = 1f
)

@Serializable
data class RoomBoundary(
    val roomId: String,
    val name: String,
    val polygon: Polygon2D
)

@Serializable
data class FloorModel(
    val floorId: String,
    val floorName: String,
    val levelIndex: Int,
    val elevationMeters: Float,
    val editorModelUri: String,
    val contextModelUri: String? = null,
    val renderBounds: Bounds3D = Bounds3D(
        min = Vec3(-4f, 0f, -4f),
        max = Vec3(4f, 3.2f, 4f)
    ),
    val editableArea: Polygon2D = Polygon2D.rectangle(-3.8f, -3.8f, 3.8f, 3.8f),
    val blockedAreas: List<Polygon2D> = emptyList(),
    val rooms: List<RoomBoundary> = emptyList(),
    val isInitiallyVisible: Boolean = false,
    /**
     * B82: the offset from this floor file's glTF frame to the whole-property model's frame, used
     * only by AR's whole view. For a generated model it is the whole offset (from
     * `arModels.floor_N.wholeFrameOffset`) and overrides the bounding-box rule; for an editor spec it
     * is added on top of [elevationMeters]. Null means "not declared", never "zero".
     */
    val wholeFrameOffset: Vec3? = null
)

/**
 * B82: how a model's floor files relate to its whole-property file, which decides how AR's whole
 * view places each floor's furniture (`util/LayoutFrame.kt` `resolveWholeViewFrameOffset`).
 */
enum class FloorFrameConvention {
    /** Floors authored by an editor spec, each with its own declared `elevationMeters`. */
    EDITOR_SPEC,

    /**
     * Floors generated from `arModels.floor_N`: cumulative cuts of one building, each carrying its
     * storey height inside its own file, so their `elevationMeters` must never be added again.
     */
    CUMULATIVE_CUT
}

@Serializable
data class PropertyModel(
    val propertyId: String,
    val propertyName: String,
    val propertyRoot: Transform3D = Transform3D(),
    val assetVersion: Int = 1,
    val wholePreviewModelUri: String? = null,
    val floors: List<FloorModel>,
    /**
     * Set by the code path that built the model and never read from a spec's JSON: a spec cannot
     * decide which builder produced it. Not sent to Unity either, which has no use for it.
     */
    @Transient
    val floorFrameConvention: FloorFrameConvention = FloorFrameConvention.EDITOR_SPEC
)

@Serializable
data class FurnitureCatalogItem(
    val furnitureId: String,
    val name: String,
    val category: String,
    val modelUri: String,
    val thumbnailUri: String = "",
    val footprintWidthMeters: Float,
    val footprintDepthMeters: Float,
    val heightMeters: Float,
    val floorContactOffsetY: Float = 0f,
    val scaleRange: ScaleRange = ScaleRange(),
    val allowRotation: Boolean = true,
    val allowScaling: Boolean = false,
    /**
     * Opaque version of this catalog row, used only to key the model cache (B69).
     *
     * Sourced from the Firestore document's `updatedAt` (falling back to `createdAt`) — a value the
     * catalog already reads to sort by, so carrying it costs nothing. When a model is re-uploaded
     * the row's timestamp changes, the cache key changes with it, and the stale file is bypassed
     * without a single extra network request. Blank is valid and simply means "no version", which
     * behaves exactly as the cache did before.
     */
    val versionToken: String = ""
)

@Serializable
data class FurniturePlacement(
    val placementId: String,
    val furnitureId: String,
    val floorId: String,
    val localTransform: Transform3D,
    val createdAtEpochMs: Long,
    val updatedAtEpochMs: Long
)

enum class EditMode {
    Select,
    Add,
    Move
}

enum class CameraMode {
    PerspectiveOrbit,
    PerspectivePan,
    TopDownOrtho
}

enum class SaveState {
    Idle,
    Dirty,
    Saving,
    Saved,
    Error
}

enum class FloorVisibilityMode {
    ActiveOnly,
    GhostLowerFloors
}

data class FloorLayoutState(
    val floorId: String,
    val placements: List<FurniturePlacement> = emptyList(),
    val isVisible: Boolean = false,
    val isLoadedInRenderer: Boolean = false,
    val hasUnsavedChanges: Boolean = false
)

data class SelectionState(
    val selectedFloorId: String? = null,
    val selectedPlacementId: String? = null,
    val selectedFurnitureId: String? = null,
    val isDragging: Boolean = false
)

data class FloorCameraSnapshot(
    val target: Vec3,
    val distance: Float,
    val yawDeg: Float,
    val pitchDeg: Float,
    val orthoHalfExtent: Float
)

data class CameraState(
    val mode: CameraMode = CameraMode.PerspectiveOrbit,
    val target: Vec3 = Vec3(0f, 0f, 0f),
    val distance: Float = 8f,
    val yawDeg: Float = 35f,
    val pitchDeg: Float = 50f,
    val orthoHalfExtent: Float = 4f,
    val perFloorSnapshots: Map<String, FloorCameraSnapshot> = emptyMap()
)

data class PropertyLayoutState(
    val propertyId: String,
    val layoutId: String,
    val activeFloorId: String,
    val floors: Map<String, FloorLayoutState>,
    val selection: SelectionState = SelectionState(),
    val cameraState: CameraState = CameraState(),
    val saveState: SaveState = SaveState.Idle,
    val lastSavedAtEpochMs: Long? = null
)

data class EditorUiState(
    val isLoading: Boolean = true,
    val propertyName: String = "",
    val floorTabs: List<Pair<String, String>> = emptyList(),
    val activeFloorId: String? = null,
    val editMode: EditMode = EditMode.Select,
    val floorVisibilityMode: FloorVisibilityMode = FloorVisibilityMode.ActiveOnly,
    val isCatalogOpen: Boolean = false,
    val isTopViewEnabled: Boolean = false,
    val saveState: SaveState = SaveState.Idle,
    val message: String? = null,
    val error: String? = null
)
