package com.example.philview_mobile.data.editor

import android.content.Context
import android.util.Log
import com.example.philview_mobile.data.FirestoreRepository
import com.example.philview_mobile.domain.editor.model.Bounds3D
import com.example.philview_mobile.domain.editor.model.FloorFrameConvention
import com.example.philview_mobile.domain.editor.model.FloorModel
import com.example.philview_mobile.domain.editor.model.FloorPoint
import com.example.philview_mobile.domain.editor.model.FurnitureCatalogItem
import com.example.philview_mobile.domain.editor.model.Polygon2D
import com.example.philview_mobile.domain.editor.model.PropertyLayoutDocument
import com.example.philview_mobile.domain.editor.model.PropertyModel
import com.example.philview_mobile.domain.editor.model.ScaleRange
import com.example.philview_mobile.domain.editor.model.Transform3D
import com.example.philview_mobile.domain.editor.model.Vec3
import com.example.philview_mobile.model.FurnitureItem
import com.example.philview_mobile.model.Property
import com.example.philview_mobile.util.LayoutFrameNormalization
import com.example.philview_mobile.util.UnresolvedFramePlacement
import com.example.philview_mobile.util.legacyB75ShiftFor
import com.example.philview_mobile.util.normalizeLayoutToFloorFileFrame
import com.example.philview_mobile.util.stampedFloorFileFrame
import com.google.firebase.firestore.ListenerRegistration
import kotlinx.coroutines.channels.awaitClose
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.callbackFlow
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlin.coroutines.resume

data class EditorLoadResult<T>(
    val data: T? = null,
    val error: Throwable? = null
)

/** Same tag the rest of the editor's load/save path logs under. */
private const val EDITOR_LOG_TAG = "PhilviewEditor"

/**
 * B82: part of a legacy layout could not be brought into the floor-file frame. It arrives as the
 * [EditorLoadResult.error] BESIDE the converted rest, never instead of it, so the two kinds of
 * caller can each do the right thing: both editors refuse to open on any load error (B34), which
 * is what this needs -- saving would drop [unresolved] -- while AR, which never saves, renders the
 * rest and counts these in its replay notice. Never shown to a customer as-is.
 */
class LayoutFrameUnresolvedException(
    val unresolved: List<UnresolvedFramePlacement>
) : Exception(
    "${unresolved.size} saved placement(s) could not be converted to the floor-file frame " +
        "(floors: ${unresolved.map { it.floorId.ifBlank { "<none>" } }.distinct()})"
) {
    val unresolvedFloorIds: Set<String> get() = unresolved.mapTo(linkedSetOf()) { it.floorId }
}

/**
 * B82's one read-side conversion, applied to everything [PropertyEditorRepository.loadLayout]
 * returns -- the cloud copy and the device cache alike, since the device copy is read first and a
 * cloud-only migration could never reach it. Top-level so `LayoutFrameBoundaryTest` can reach it
 * without a `Context`. A failed read or "no layout" passes through untouched.
 */
internal fun EditorLoadResult<PropertyLayoutDocument>.normalizedToFloorFileFrame(
    report: (LayoutFrameNormalization) -> Unit = {},
    shiftFor: (propertyId: String, floorId: String) -> Float? = ::legacyB75ShiftFor
): EditorLoadResult<PropertyLayoutDocument> {
    val document = data
    if (error != null || document == null) return this
    val normalization = normalizeLayoutToFloorFileFrame(document, shiftFor)
    report(normalization)
    return EditorLoadResult(
        data = normalization.document,
        error = normalization.unresolved.takeIf { it.isNotEmpty() }?.let(::LayoutFrameUnresolvedException)
    )
}

/**
 * B82's one save-side stamp: what [PropertyEditorRepository.saveLayout] writes, to the device and
 * the cloud alike. Top-level for the same reason as [normalizedToFloorFileFrame].
 */
internal suspend fun PropertyLayoutSync.saveInFloorFileFrame(userId: String, document: PropertyLayoutDocument) =
    save(userId, document.stampedFloorFileFrame())

interface PropertyEditorRepository {
    suspend fun loadProperty(propertyId: String, fallbackProperty: Property? = null): EditorLoadResult<Property>
    /**
     * A live, cache-first subscription. Correct for long-lived consumers that will receive later
     * emissions; **not** for a caller that reads one value and leaves — see
     * [loadFurnitureCatalogOnce].
     */
    fun observeFurnitureCatalog(): Flow<EditorLoadResult<List<FurnitureCatalogItem>>>

    /**
     * Reads the catalog **once**, from the server when it is reachable (B62).
     *
     * Taking `observeFurnitureCatalog().first()` instead served whatever the local Firestore cache
     * held and cancelled the flow before the server answered, so the cache was never refreshed by
     * that path and every launch re-read the same stale catalog.
     */
    suspend fun loadFurnitureCatalogOnce(): EditorLoadResult<List<FurnitureCatalogItem>>
    suspend fun resolvePropertyModel(property: Property): PropertyModel
    /**
     * `data == null && error == null` means "no saved layout". A non-null [EditorLoadResult.error]
     * means the layout could not be read and callers MUST NOT open an empty editor over it (B34).
     *
     * B82: whatever comes back is in the floor-file frame and stamped so. A legacy layout is
     * converted on the way out; any part that could not be converted is held back and reported as
     * a [LayoutFrameUnresolvedException] alongside the converted rest.
     */
    suspend fun loadLayout(userId: String, propertyId: String): EditorLoadResult<PropertyLayoutDocument>

    /**
     * Throws [LayoutCloudSaveException] when the layout saved locally but did not reach the cloud (B33).
     *
     * B82: the single place a layout is stamped `floor-file`. Valid only because every document an
     * editor can save was opened through [loadLayout] and both editors write in that frame.
     */
    suspend fun saveLayout(userId: String, document: PropertyLayoutDocument): LayoutSaveOutcome
}

class DefaultPropertyEditorRepository(
    context: Context
) : PropertyEditorRepository {
    private val appContext = context.applicationContext
    private val binaryCache = ModelBinaryCache(appContext)
    private val specDataSource = PropertyEditorSpecDataSource(binaryCache)
    private val layoutSync = PropertyLayoutSync(
        local = PropertyLayoutLocalDataSource(appContext),
        cloud = FirestoreLayoutStore()
    )
    private val catalogReader = FurnitureCatalogReader(
        primary = FirestoreRepository.primaryFurnitureCatalogSource
    )

    override suspend fun loadProperty(
        propertyId: String,
        fallbackProperty: Property?
    ): EditorLoadResult<Property> {
        if (fallbackProperty?.id == propertyId) {
            return EditorLoadResult(data = fallbackProperty)
        }

        return suspendCancellableCoroutine { continuation ->
            var registration: ListenerRegistration? = null
            registration = FirestoreRepository.listenProperties(
                onUpdate = { properties ->
                    if (continuation.isActive) {
                        continuation.resume(
                            EditorLoadResult(data = properties.firstOrNull { it.id == propertyId })
                        )
                    }
                    registration?.remove()
                },
                onError = { error ->
                    if (continuation.isActive) {
                        continuation.resume(EditorLoadResult(error = error))
                    }
                    registration?.remove()
                }
            )
            continuation.invokeOnCancellation { registration?.remove() }
        }
    }

    override fun observeFurnitureCatalog(): Flow<EditorLoadResult<List<FurnitureCatalogItem>>> = callbackFlow {
        val registration = FirestoreRepository.listenFurnitureItems(
            onUpdate = { items -> trySend(EditorLoadResult(data = items)) },
            onError = { error ->
                trySend(EditorLoadResult(data = emptyList(), error = error))
            }
        )
        awaitClose { registration.remove() }
    }.map { result ->
        EditorLoadResult(
            data = result.data.orEmpty().map(::toFurnitureCatalogItem),
            error = result.error
        )
    }

    override suspend fun loadFurnitureCatalogOnce(): EditorLoadResult<List<FurnitureCatalogItem>> {
        val result = catalogReader.load()
        return EditorLoadResult(
            data = result.data.orEmpty().map(::toFurnitureCatalogItem),
            error = result.error
        )
    }

    override suspend fun resolvePropertyModel(property: Property): PropertyModel {
        val specUrl = property.editorSpecUrl.takeIf { it.isNotBlank() }
        val result = if (specUrl == null) {
            PropertyEditorSpecResult(PropertyEditorSpecOutcome.NOT_CONFIGURED)
        } else {
            specDataSource.load(specUrl)
        }

        // A5: a property that HAS a spec and could not use it now says so. Logged rather than
        // surfaced, on the same rule as B51/B55: the editor still opens on a usable generated
        // model, the customer cannot act on a broken spec URL, and an error at launch about
        // something that worked would be noise. The URL is never logged -- a spec URL can be a
        // signed Storage link carrying its credential in the query string.
        if (result.outcome.isSilentSubstitution) {
            Log.w(
                EDITOR_LOG_TAG,
                "editor spec unusable for property '${property.id}' (${result.outcome}); " +
                    "using generated fallback model"
            )
        }

        return result.model ?: property.toFallbackPropertyModel()
    }

    override suspend fun loadLayout(
        userId: String,
        propertyId: String
    ): EditorLoadResult<PropertyLayoutDocument> =
        layoutSync.load(userId, propertyId).normalizedToFloorFileFrame(report = ::logFrameNormalization)

    override suspend fun saveLayout(
        userId: String,
        document: PropertyLayoutDocument
    ): LayoutSaveOutcome = layoutSync.saveInFloorFileFrame(userId, document)

    /**
     * B82: says what the read-side conversion did, so the AR/editor check can be asserted from
     * logcat rather than from pixels. Silent when there was nothing to do.
     */
    private fun logFrameNormalization(normalization: LayoutFrameNormalization) {
        val propertyId = normalization.document.propertyId
        if (normalization.convertedPlacementIds.isNotEmpty()) {
            Log.i(
                EDITOR_LOG_TAG,
                "layout frame: property=$propertyId converted ${normalization.convertedPlacementIds.size} " +
                    "placement(s) out of B75's frame: ${normalization.convertedPlacementIds.map { it.take(8) }}"
            )
        }
        if (normalization.unresolved.isNotEmpty()) {
            Log.w(
                EDITOR_LOG_TAG,
                "layout frame: property=$propertyId ${normalization.unresolved.size} placement(s) could not " +
                    "be converted and were held back (floors: ${normalization.unresolvedFloorIds})"
            )
        }
    }

    private fun toFurnitureCatalogItem(item: FurnitureItem): FurnitureCatalogItem {
        val name = item.name.ifBlank { item.category.ifBlank { "Furniture" } }
        val category = item.category.ifBlank { "general" }
        val normalized = "$name ${item.category}".lowercase()
        val footprint = when {
            "sofa" in normalized -> Triple(2.2f, 0.95f, 0.9f)
            "chair" in normalized -> Triple(0.7f, 0.7f, 1.0f)
            "bed" in normalized -> Triple(2.1f, 1.8f, 1.1f)
            "table" in normalized -> Triple(1.4f, 1.0f, 0.8f)
            "desk" in normalized -> Triple(1.4f, 0.7f, 0.8f)
            "cabinet" in normalized -> Triple(1.4f, 0.55f, 2.0f)
            "rug" in normalized -> Triple(2.0f, 1.5f, 0.05f)
            else -> Triple(1.0f, 1.0f, 1.0f)
        }
        val allowScaling = "rug" in normalized || "table" in normalized
        val modelUri = item.modelUrl.ifBlank { item.glbUrl }
        return FurnitureCatalogItem(
            furnitureId = item.id,
            name = name,
            category = category,
            modelUri = modelUri,
            thumbnailUri = item.imageUrl,
            footprintWidthMeters = footprint.first,
            footprintDepthMeters = footprint.second,
            heightMeters = footprint.third,
            floorContactOffsetY = 0f,
            scaleRange = if (allowScaling) ScaleRange(min = 0.75f, max = 1.5f, default = 1f) else ScaleRange(),
            allowRotation = true,
            allowScaling = allowScaling,
            // B69: `updatedAt` is already parsed by `orderFurnitureCatalog` for sorting, so this is
            // free. Kept as the raw string rather than a parsed epoch on purpose -- it is an opaque
            // cache-busting token, and hashing the string means an unparseable-but-changed timestamp
            // still busts the cache instead of collapsing to 0 like the sort key does.
            versionToken = item.updatedAt.ifBlank { item.createdAt }
        )
    }

}

/**
 * Builds the editor's floor list for a property with no explicit editor spec.
 *
 * Top-level and `internal` so `PropertyEditorFallbackModelTest` can exercise it directly — the
 * enclosing repository needs a `Context`, which would drag Android into a plain JVM test.
 */
internal fun Property.toFallbackPropertyModel(): PropertyModel {
    val floorEntries = arModels.entries
        .filter { (key, model) -> key.startsWith("floor_") && model.url.isNotBlank() }
        .sortedBy { (key, _) -> key.removePrefix("floor_").toIntOrNull() ?: Int.MAX_VALUE }

    val floors = when {
        floorEntries.isNotEmpty() -> {
            floorEntries.mapIndexed { index, (key, model) ->
                FloorModel(
                    floorId = key,
                    floorName = model.label.ifBlank { defaultFloorName(index + 1) },
                    levelIndex = index,
                    elevationMeters = index * DEFAULT_FLOOR_HEIGHT_METERS,
                    editorModelUri = model.url,
                    renderBounds = DEFAULT_RENDER_BOUNDS,
                    editableArea = DEFAULT_EDITABLE_AREA,
                    wholeFrameOffset = model.wholeFrameOffset
                )
            }
        }

        arModelUrl.isNotBlank() -> {
            listOf(
                FloorModel(
                    floorId = "whole",
                    // B37: this loads the whole-property *exterior* model, so it must never be
                    // labelled as an interior floor — a customer told they are furnishing the
                    // "Main Floor" ends up placing furniture on the driveway and roof. Storey
                    // count is irrelevant: a bungalow's exterior is still its exterior. Matches
                    // ArViewerScreen's own "whole" -> "Whole Property" mapping.
                    floorName = "Whole Property",
                    levelIndex = 0,
                    elevationMeters = 0f,
                    editorModelUri = arModelUrl,
                    renderBounds = DEFAULT_RENDER_BOUNDS,
                    editableArea = DEFAULT_EDITABLE_AREA
                )
            )
        }

        else -> emptyList()
    }

    return PropertyModel(
        propertyId = id,
        propertyName = name,
        propertyRoot = Transform3D(),
        assetVersion = 1,
        wholePreviewModelUri = arModels["whole"]?.url?.takeIf { it.isNotBlank() } ?: arModelUrl.ifBlank { null },
        floors = floors,
        // B82: these floor files are cumulative cuts of one building, each already carrying its
        // storey height, so AR's whole view must offset between file frames and never add the
        // `elevationMeters` above, which exists only to stack floors in the editor.
        floorFrameConvention = FloorFrameConvention.CUMULATIVE_CUT
    )
}

private fun defaultFloorName(floorNumber: Int): String {
    return when (floorNumber) {
        1 -> "Ground Floor"
        2 -> "Second Floor"
        3 -> "Third Floor"
        else -> "Floor $floorNumber"
    }
}

private const val DEFAULT_FLOOR_HEIGHT_METERS = 3.2f

private val DEFAULT_RENDER_BOUNDS = Bounds3D(
    min = Vec3(-4f, 0f, -4f),
    max = Vec3(4f, 3.2f, 4f)
)

private val DEFAULT_EDITABLE_AREA = Polygon2D(
    listOf(
        FloorPoint(-3.8f, -3.8f),
        FloorPoint(3.8f, -3.8f),
        FloorPoint(3.8f, 3.8f),
        FloorPoint(-3.8f, 3.8f)
    )
)
