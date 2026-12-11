package com.example.philview_mobile.domain.editor.model

import kotlinx.serialization.Serializable

/**
 * B82: which frame a layout's placement positions are in.
 *
 * [PLACEMENT_FRAME_FLOOR_FILE] is the only frame this build writes: the floor GLB's own glTF frame
 * with X mirrored the way Unity (GLTFast) mirrors it. A document without the field was written by an
 * older build -- Unity's JsonUtility and Kotlin's `ignoreUnknownKeys` both drop fields they do not
 * know, so an old build cannot carry the marker through a save -- and is therefore
 * [PLACEMENT_FRAME_LEGACY]: some of its placements may still be in B75's shifted frame.
 * `util/LayoutFrame.kt` converts it on read.
 */
const val PLACEMENT_FRAME_LEGACY = "legacy"
const val PLACEMENT_FRAME_FLOOR_FILE = "floor-file"

/** The schema version stamped together with [PLACEMENT_FRAME_FLOOR_FILE]. */
const val FLOOR_FILE_SCHEMA_VERSION = 2

@Serializable
data class PropertyLayoutDocument(
    val schemaVersion: Int = 1,
    val layoutId: String,
    val propertyId: String,
    val propertyAssetVersion: Int,
    val lastActiveFloorId: String,
    val createdAtEpochMs: Long,
    val updatedAtEpochMs: Long,
    val floors: List<FloorLayoutDocument>,
    val orphanedPlacements: List<OrphanedPlacementDocument> = emptyList(),
    /** Defaults to legacy so that an absent field -- every old-build write -- decodes as legacy. */
    val placementFrame: String = PLACEMENT_FRAME_LEGACY
)

@Serializable
data class FloorLayoutDocument(
    val floorId: String,
    val updatedAtEpochMs: Long,
    val placements: List<FurniturePlacement>
)

@Serializable
data class OrphanedPlacementDocument(
    val originalFloorId: String,
    val placement: FurniturePlacement,
    val reason: String
)
