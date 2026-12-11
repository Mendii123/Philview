package com.example.philview_mobile.util

import com.example.philview_mobile.domain.editor.model.FLOOR_FILE_SCHEMA_VERSION
import com.example.philview_mobile.domain.editor.model.FloorFrameConvention
import com.example.philview_mobile.domain.editor.model.FloorModel
import com.example.philview_mobile.domain.editor.model.FurniturePlacement
import com.example.philview_mobile.domain.editor.model.PLACEMENT_FRAME_FLOOR_FILE
import com.example.philview_mobile.domain.editor.model.PropertyLayoutDocument
import com.example.philview_mobile.domain.editor.model.Vec3
import java.nio.ByteBuffer
import java.nio.ByteOrder
import kotlin.math.abs
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.doubleOrNull
import kotlinx.serialization.json.intOrNull
import kotlinx.serialization.json.jsonPrimitive

/*
 * B82: the one frame saved furniture positions are in, and the conversions into it.
 *
 * THE CONTRACT. A placement's `localTransform.position` is in the floor GLB's own glTF frame with X
 * mirrored the way Unity (GLTFast) mirrors it: x_saved = -x_file, y_saved = y_file, z_saved = z_file.
 * That is Unity's floor-root-local frame once B75's grounding shift is display-only, the frame every
 * layout saved before B75 already uses, and the frame AR loads a floor_N variant in. A document says
 * so with `placementFrame = "floor-file"` and `schemaVersion = 2`.
 *
 * B75 (a301f40) broke it for a while: when a floor mesh's lowest point sat more than 0.75 from its
 * origin, Unity lifted the mesh INSIDE the saved frame, so every placement created in a B75 build on
 * such a floor was saved that much too high. In production that is exactly one property's floors --
 * the full survey of all 7 properties' floor files found B75 firing on no other -- which is why the
 * shift is a frozen table rather than something re-derived from a GLB: a live asset can be
 * re-uploaded long after a placement was saved against the old one, and re-deriving would then move
 * saved furniture with nothing recording why.
 *
 * Mirrored in the web repo's `src/lib/layoutFrame.ts` with no build-time link. The tests on each side
 * pin the same literal fixtures, and they are the link.
 */

/**
 * a301f40's commit time, 2026-09-09T15:12:10Z. A placement created at or after it, in a legacy
 * document, may be in B75's frame; one created before it cannot be. Frozen: this is history.
 */
const val LEGACY_B75_CUTOVER_EPOCH_MS: Long = 1_788_966_730_000L

/**
 * The only (property, floor) pairs B75 ever shifted, by exactly how much. Measured from the floor
 * files uploaded 2026-09-01, which predate every placement on them (rawMinY -1.200333 on all three).
 */
val LEGACY_B75_SHIFT_BY_FLOOR: Map<String, Map<String, Float>> = mapOf(
    "nxgNe4jtnKj8TmQA9r1o" to mapOf(
        "floor_1" to 1.200333f,
        "floor_2" to 1.200333f,
        "floor_3" to 1.200333f
    )
)

/**
 * How far B75 lifted placements on [floorId] of [propertyId]: the frozen table's value, 0 for any
 * pair not in it, and null -- "cannot tell" -- only for a floorless placement on a property whose
 * floors were shifted, since which floor it was on is the whole question.
 */
fun legacyB75ShiftFor(propertyId: String, floorId: String): Float? {
    val shiftedFloors = LEGACY_B75_SHIFT_BY_FLOOR[propertyId] ?: return 0f
    if (floorId.isBlank()) return null
    return shiftedFloors[floorId] ?: 0f
}

/** A placement whose conversion could not be decided. Carried beside the document, never inside it. */
data class UnresolvedFramePlacement(
    val floorId: String,
    val placement: FurniturePlacement,
    val isOrphan: Boolean
)

data class LayoutFrameNormalization(
    /** Every placement in it is in the floor-file frame, and it is stamped to say so. */
    val document: PropertyLayoutDocument,
    val convertedPlacementIds: Set<String>,
    /** Held OUT of [document], unconverted, so the stamp on it is never a lie. */
    val unresolved: List<UnresolvedFramePlacement>
) {
    val unresolvedFloorIds: Set<String> get() = unresolved.mapTo(linkedSetOf()) { it.floorId }
}

/**
 * Brings a stored layout into the floor-file frame. Pure and idempotent: a document already marked
 * floor-file is returned untouched, and the result is always marked, so a second pass is a no-op.
 *
 * In a legacy document, a placement is moved down by [shiftFor] only when it was created at or
 * after [LEGACY_B75_CUTOVER_EPOCH_MS] AND its y is not exactly 0. Creation time fixes a placement's
 * frame -- Unity's drag and nudge keep the frame a placement was created in -- and y == 0 is Unity's
 * floor-root plane rather than a hit on the mesh, which B75 never shifted.
 *
 * A placement whose shift is unknown (`shiftFor` returns null) is left out of the returned document
 * and reported in [LayoutFrameNormalization.unresolved]. Callers that SAVE must refuse such a
 * result, since saving the document would drop those placements; AR may render the rest.
 */
fun normalizeLayoutToFloorFileFrame(
    document: PropertyLayoutDocument,
    shiftFor: (propertyId: String, floorId: String) -> Float? = ::legacyB75ShiftFor
): LayoutFrameNormalization {
    if (document.placementFrame == PLACEMENT_FRAME_FLOOR_FILE) {
        return LayoutFrameNormalization(document, emptySet(), emptyList())
    }

    val converted = linkedSetOf<String>()
    val unresolved = mutableListOf<UnresolvedFramePlacement>()

    /** The placement in the floor-file frame, or null when it had to be held back as unresolved. */
    fun toFloorFileFrame(floorId: String, placement: FurniturePlacement, isOrphan: Boolean): FurniturePlacement? {
        val position = placement.localTransform.position
        val mayBeShifted = placement.createdAtEpochMs >= LEGACY_B75_CUTOVER_EPOCH_MS && position.y != 0f
        if (!mayBeShifted) return placement

        val shift = shiftFor(document.propertyId, floorId)
        if (shift == null) {
            unresolved += UnresolvedFramePlacement(floorId, placement, isOrphan)
            return null
        }
        if (shift == 0f) return placement

        converted += placement.placementId
        return placement.copy(
            localTransform = placement.localTransform.copy(position = position.copy(y = position.y - shift))
        )
    }

    val floors = document.floors.map { floor ->
        floor.copy(placements = floor.placements.mapNotNull { toFloorFileFrame(floor.floorId, it, isOrphan = false) })
    }
    val orphans = document.orphanedPlacements.mapNotNull { orphan ->
        val floorId = orphan.originalFloorId.ifBlank { orphan.placement.floorId }
        toFloorFileFrame(floorId, orphan.placement, isOrphan = true)?.let { orphan.copy(placement = it) }
    }

    return LayoutFrameNormalization(
        document = document.copy(floors = floors, orphanedPlacements = orphans).stampedFloorFileFrame(),
        convertedPlacementIds = converted,
        unresolved = unresolved
    )
}

/**
 * How many [unresolved] placements AR's current view would have shown: the one floor in a
 * `floor_N` view, every floor in the whole view. Orphans are never rendered by AR, so never counted.
 * Those placements are counted in the replay notice rather than rendered unconverted (B82).
 */
fun countUnresolvedFramePlacementsInView(unresolved: List<UnresolvedFramePlacement>, variantKey: String): Int =
    unresolved.count { item ->
        !item.isOrphan && (!variantKey.startsWith("floor_") || item.floorId == variantKey)
    }

/**
 * The save-time stamp. Valid only because every document an editor can save came through the
 * normalizing load, and both editors now write in the floor-file frame (Unity by construction --
 * and a Unity result that does not itself declare it is refused by `saveUnityEditorLayout`, since
 * a pre-B82 export still shifts -- the native editor through `mirroredForNativeEditor`).
 */
fun PropertyLayoutDocument.stampedFloorFileFrame(): PropertyLayoutDocument =
    copy(schemaVersion = FLOOR_FILE_SCHEMA_VERSION, placementFrame = PLACEMENT_FRAME_FLOOR_FILE)

// ---- GLB bounds ------------------------------------------------------------------------------

/** Axis-aligned bounds of a GLB's default scene, in its own glTF frame (not mirrored). */
data class GlbFrameInfo(val min: Vec3, val max: Vec3)

private const val GLB_MAGIC_LE = 0x46546C67 // "glTF"
private const val GLB_CHUNK_JSON = 0x4E4F534A // "JSON"
private val glbJson = Json { ignoreUnknownKeys = true }

fun readGlbFrameInfo(bytes: ByteArray): GlbFrameInfo? = readGlbFrameInfo(ByteBuffer.wrap(bytes))

/**
 * Reads the bounds of a GLB from its JSON chunk alone: every POSITION accessor's declared min/max
 * box, its 8 corners pushed through the owning node's world matrix. That is the rule Unity's
 * `CalculateLocalRendererBounds` applies to renderer boxes, and it never touches the BIN chunk, so a
 * 16 MB model costs one small parse. Null for anything that is not a readable GLB with geometry.
 *
 * Uses absolute reads on a duplicate, so the caller's buffer (AR's memory-mapped cache file) keeps
 * its position.
 */
fun readGlbFrameInfo(buffer: ByteBuffer): GlbFrameInfo? = runCatching {
    val view = buffer.duplicate().order(ByteOrder.LITTLE_ENDIAN)
    val base = view.position()
    if (view.remaining() < 20) return null
    if (view.getInt(base) != GLB_MAGIC_LE) return null
    val chunkLength = view.getInt(base + 12)
    if (view.getInt(base + 16) != GLB_CHUNK_JSON) return null
    if (chunkLength <= 0 || chunkLength > view.remaining() - 20) return null
    val jsonBytes = ByteArray(chunkLength)
    for (index in 0 until chunkLength) jsonBytes[index] = view.get(base + 20 + index)
    val root = glbJson.parseToJsonElement(jsonBytes.toString(Charsets.UTF_8)) as? JsonObject ?: return null
    GlbBoundsWalker(root).bounds()
}.getOrNull()

private class GlbBoundsWalker(private val root: JsonObject) {
    private val nodes = root.array("nodes")
    private val meshes = root.array("meshes")
    private val accessors = root.array("accessors")
    private val min = doubleArrayOf(Double.POSITIVE_INFINITY, Double.POSITIVE_INFINITY, Double.POSITIVE_INFINITY)
    private val max = doubleArrayOf(Double.NEGATIVE_INFINITY, Double.NEGATIVE_INFINITY, Double.NEGATIVE_INFINITY)

    fun bounds(): GlbFrameInfo? {
        rootNodes().forEach { visit(it, IDENTITY, depth = 0) }
        if (!min.all { it.isFinite() } || !max.all { it.isFinite() }) return null
        return GlbFrameInfo(
            min = Vec3(min[0].toFloat(), min[1].toFloat(), min[2].toFloat()),
            max = Vec3(max[0].toFloat(), max[1].toFloat(), max[2].toFloat())
        )
    }

    /** The default scene's roots; with no scenes at all, every node that is nobody's child. */
    private fun rootNodes(): List<Int> {
        val scenes = root.array("scenes")
        if (scenes.isNotEmpty()) {
            val sceneIndex = root["scene"]?.jsonPrimitive?.intOrNull ?: 0
            val scene = scenes.getOrNull(sceneIndex) as? JsonObject ?: return emptyList()
            return scene.array("nodes").mapNotNull { it.jsonPrimitive.intOrNull }
        }
        val children = nodes.flatMap { node ->
            (node as? JsonObject)?.array("children").orEmpty().mapNotNull { it.jsonPrimitive.intOrNull }
        }.toSet()
        return nodes.indices.filterNot { it in children }
    }

    private fun visit(index: Int, parent: DoubleArray, depth: Int) {
        // A malformed file could make the node graph cyclic; no real hierarchy is this deep.
        if (depth > MAX_NODE_DEPTH) return
        val node = nodes.getOrNull(index) as? JsonObject ?: return
        val world = multiply(parent, localMatrix(node))
        node["mesh"]?.jsonPrimitive?.intOrNull?.let { meshIndex -> includeMesh(meshIndex, world) }
        node.array("children").mapNotNull { it.jsonPrimitive.intOrNull }.forEach { visit(it, world, depth + 1) }
    }

    private fun includeMesh(meshIndex: Int, world: DoubleArray) {
        val mesh = meshes.getOrNull(meshIndex) as? JsonObject ?: return
        mesh.array("primitives").forEach { primitive ->
            val attributes = (primitive as? JsonObject)?.get("attributes") as? JsonObject ?: return@forEach
            val accessorIndex = attributes["POSITION"]?.jsonPrimitive?.intOrNull ?: return@forEach
            val accessor = accessors.getOrNull(accessorIndex) as? JsonObject ?: return@forEach
            val boxMin = accessor.numbers("min") ?: return@forEach
            val boxMax = accessor.numbers("max") ?: return@forEach
            if (boxMin.size < 3 || boxMax.size < 3) return@forEach
            for (corner in 0 until 8) {
                val x = if (corner and 1 == 0) boxMin[0] else boxMax[0]
                val y = if (corner and 2 == 0) boxMin[1] else boxMax[1]
                val z = if (corner and 4 == 0) boxMin[2] else boxMax[2]
                for (axis in 0 until 3) {
                    val value = world[axis * 4] * x + world[axis * 4 + 1] * y + world[axis * 4 + 2] * z + world[axis * 4 + 3]
                    if (value < min[axis]) min[axis] = value
                    if (value > max[axis]) max[axis] = value
                }
            }
        }
    }

    /** Row-major 4x4. glTF's `matrix` is column-major; otherwise T * R * S. */
    private fun localMatrix(node: JsonObject): DoubleArray {
        node.numbers("matrix")?.takeIf { it.size == 16 }?.let { columnMajor ->
            return DoubleArray(16) { index -> columnMajor[(index % 4) * 4 + index / 4] }
        }
        val t = node.numbers("translation")?.takeIf { it.size == 3 } ?: listOf(0.0, 0.0, 0.0)
        val q = node.numbers("rotation")?.takeIf { it.size == 4 } ?: listOf(0.0, 0.0, 0.0, 1.0)
        val s = node.numbers("scale")?.takeIf { it.size == 3 } ?: listOf(1.0, 1.0, 1.0)
        val (x, y, z, w) = q
        val r = doubleArrayOf(
            1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w),
            2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w),
            2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)
        )
        return doubleArrayOf(
            r[0] * s[0], r[1] * s[1], r[2] * s[2], t[0],
            r[3] * s[0], r[4] * s[1], r[5] * s[2], t[1],
            r[6] * s[0], r[7] * s[1], r[8] * s[2], t[2],
            0.0, 0.0, 0.0, 1.0
        )
    }

    private fun multiply(a: DoubleArray, b: DoubleArray): DoubleArray = DoubleArray(16) { index ->
        val row = index / 4
        val column = index % 4
        (0 until 4).sumOf { k -> a[row * 4 + k] * b[k * 4 + column] }
    }

    private companion object {
        const val MAX_NODE_DEPTH = 64
        val IDENTITY = doubleArrayOf(1.0, 0.0, 0.0, 0.0, 0.0, 1.0, 0.0, 0.0, 0.0, 0.0, 1.0, 0.0, 0.0, 0.0, 0.0, 1.0)
    }
}

private fun JsonObject.array(key: String): List<JsonElement> = (this[key] as? JsonArray).orEmpty()

private fun JsonObject.numbers(key: String): List<Double>? =
    (this[key] as? JsonArray)?.map { it.jsonPrimitive.doubleOrNull ?: return null }

// ---- AR's whole-property view ----------------------------------------------------------------

/** How closely two files' horizontal extents must agree before their minimum corners are aligned. */
const val WHOLE_FRAME_EXTENT_TOLERANCE_METERS = 0.01f

/** The floor id a whole-only property's single generated floor uses (`toFallbackPropertyModel`). */
private const val WHOLE_FLOOR_ID = "whole"

/**
 * The offset from a floor file's frame to the whole-property file's frame, by aligning their
 * minimum corners -- but only when their x and z extents agree to within
 * [WHOLE_FRAME_EXTENT_TOLERANCE_METERS], i.e. when the two files plausibly share a footprint.
 * Otherwise null: refusing is safe (the items are counted, not shown), a guess is not.
 *
 * Checked against exact mesh-instance matching on every production floor/whole pair: within 0.5 mm
 * on the 11 it accepts, and it refuses Tierra Vista floor_1, whose whole.glb carries a stray plane.
 */
fun resolveWholeFrameOffset(floor: GlbFrameInfo, whole: GlbFrameInfo): Vec3? {
    val floorWidth = floor.max.x - floor.min.x
    val floorDepth = floor.max.z - floor.min.z
    val wholeWidth = whole.max.x - whole.min.x
    val wholeDepth = whole.max.z - whole.min.z
    if (abs(floorWidth - wholeWidth) > WHOLE_FRAME_EXTENT_TOLERANCE_METERS) return null
    if (abs(floorDepth - wholeDepth) > WHOLE_FRAME_EXTENT_TOLERANCE_METERS) return null
    return Vec3(
        x = whole.min.x - floor.min.x,
        y = whole.min.y - floor.min.y,
        z = whole.min.z - floor.min.z
    )
}

/** True when [resolveWholeViewFrameOffset] needs both files' bounds, so the caller must fetch them. */
fun wholeViewNeedsGlbBounds(floor: FloorModel, convention: FloorFrameConvention): Boolean =
    convention == FloorFrameConvention.CUMULATIVE_CUT &&
        floor.wholeFrameOffset == null &&
        floor.floorId != WHOLE_FLOOR_ID

/**
 * Where AR's whole view must put a floor's furniture, as an offset added to the floor-file position
 * (after X is un-mirrored). Null means "cannot say": the caller counts those items as not shown.
 *
 * - An EDITOR-SPEC model keeps its authored `elevationMeters` (plus any declared offset). Its floor
 *   files may be authored at their own origins, which the bbox rule cannot see.
 * - A GENERATED model's floor files are cumulative cuts that already carry their storey height, so
 *   `levelIndex * 3.2` must never be added: the offset is the declared one, else zero for the whole
 *   file itself, else the bbox rule.
 */
fun resolveWholeViewFrameOffset(
    floor: FloorModel,
    convention: FloorFrameConvention,
    floorFrame: GlbFrameInfo?,
    wholeFrame: GlbFrameInfo?
): Vec3? = when (convention) {
    FloorFrameConvention.EDITOR_SPEC -> {
        val declared = floor.wholeFrameOffset ?: Vec3(0f, 0f, 0f)
        Vec3(declared.x, floor.elevationMeters + declared.y, declared.z)
    }
    FloorFrameConvention.CUMULATIVE_CUT -> when {
        floor.wholeFrameOffset != null -> floor.wholeFrameOffset
        floor.floorId == WHOLE_FLOOR_ID -> Vec3(0f, 0f, 0f)
        floorFrame == null || wholeFrame == null -> null
        else -> resolveWholeFrameOffset(floorFrame, wholeFrame)
    }
}

/**
 * Parses `arModels.floor_N.wholeFrameOffset` as Firestore returns it. Anything short of three finite
 * numbers is ABSENT rather than zero: zero is a confident claim that the frames coincide, while
 * absent falls back to the bbox rule.
 */
fun parseWholeFrameOffset(raw: Any?): Vec3? {
    val map = raw as? Map<*, *> ?: return null
    fun axis(key: String): Float? = (map[key] as? Number)?.toFloat()?.takeIf { it.isFinite() }
    return Vec3(axis("x") ?: return null, axis("y") ?: return null, axis("z") ?: return null)
}
