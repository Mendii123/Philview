package com.example.philview_mobile.ui.unityeditor

import android.app.Application
import android.util.Log
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import com.example.philview_mobile.data.FirebaseProvider
import com.example.philview_mobile.data.editor.DefaultPropertyEditorRepository
import com.example.philview_mobile.data.editor.LayoutCloudSaveException
import com.example.philview_mobile.data.editor.LayoutSaveOutcome
import com.example.philview_mobile.data.editor.LayoutFrameUnresolvedException
import com.example.philview_mobile.data.editor.ModelBinaryCache
import com.example.philview_mobile.data.editor.PropertyEditorRepository
import com.example.philview_mobile.domain.editor.model.FloorModel
import com.example.philview_mobile.domain.editor.model.FurnitureCatalogItem
import com.example.philview_mobile.domain.editor.model.FloorLayoutDocument
import com.example.philview_mobile.domain.editor.model.PLACEMENT_FRAME_FLOOR_FILE
import com.example.philview_mobile.domain.editor.model.PropertyLayoutDocument
import com.example.philview_mobile.domain.editor.model.PropertyModel
import com.example.philview_mobile.model.Property
import com.example.philview_mobile.util.UnityAvailability
import com.example.philview_mobile.util.stampedFloorFileFrame
import com.google.firebase.firestore.FirebaseFirestoreException
import kotlinx.coroutines.async
import kotlinx.coroutines.awaitAll
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Semaphore
import kotlinx.coroutines.sync.withPermit
import java.util.concurrent.atomic.AtomicInteger

/** Same tag the rest of the editor's save/load path logs under. */
private const val EDITOR_LOG_TAG = "PhilviewEditor"

/**
 * How many furniture models may download at once while preparing an editor launch (U12).
 *
 * Eight rather than "all of them": the catalog is 217 items, and an unbounded `awaitAll` would try
 * to open a socket for every one of them at once -- worse on mobile data than it sounds, and every
 * reason for the storage backend to start refusing. Eight keeps the connection pool sane while
 * still collapsing the wait by roughly an order of magnitude against the old serial loop.
 */
private const val MAX_PARALLEL_MODEL_DOWNLOADS = 8

/**
 * The layout the editor opens on when the customer has none saved yet. Top-level and `internal`
 * so `EmptyLayoutDocumentTest` can reach it without an `Application`.
 *
 * B82: stamped floor-file from birth. It holds no placements yet, and every one Unity adds is
 * saved in its floor root's local frame, which is the floor file's own frame.
 */
internal fun createEmptyLayoutDocument(
    userId: String,
    propertyModel: PropertyModel,
    initialFloorId: String?,
    nowEpochMs: Long
): PropertyLayoutDocument {
    val floorIds = propertyModel.floors.map { it.floorId }.toSet()
    val activeFloorId = when {
        !initialFloorId.isNullOrBlank() && initialFloorId in floorIds -> initialFloorId
        else -> propertyModel.floors.first().floorId
    }
    return PropertyLayoutDocument(
        layoutId = "$userId::${propertyModel.propertyId}",
        propertyId = propertyModel.propertyId,
        propertyAssetVersion = propertyModel.assetVersion,
        lastActiveFloorId = activeFloorId,
        createdAtEpochMs = nowEpochMs,
        updatedAtEpochMs = nowEpochMs,
        floors = propertyModel.floors.map { floor ->
            FloorLayoutDocument(
                floorId = floor.floorId,
                updatedAtEpochMs = nowEpochMs,
                placements = emptyList()
            )
        }
    ).stampedFloorFileFrame()
}

/**
 * B82: the Unity editor handed back a layout that does not say it is in the floor-file frame.
 *
 * Only a Unity export built from B82's C# can say so: that class declares `placementFrame`, so the
 * marker Android sends round-trips. An export built before it drops the field (JsonUtility keeps
 * only what a class declares) -- and that same export still lifts a floor inside the saved frame,
 * so on Le Top House its new placements come back 1.200333 too high. The result's frame is then
 * mixed, per placement, with nothing recording which, so it is refused whole: saving it would
 * stamp it floor-file and no reader could ever tell again. The message is customer-facing.
 */
internal class UnityEditorBuildMismatchException(
    val returnedPlacementFrame: String
) : Exception(
    "Editor build mismatch: this version of the app's 3D editor is out of date, so nothing was " +
        "saved. Please update the app and try again."
)

/**
 * Saves what the Unity editor returned -- only if it declares the floor-file frame, see
 * [UnityEditorBuildMismatchException]. Top-level so `UnityResultFrameGuardTest` can drive it with a
 * fake repository. Deliberately NOT normalized again: its placements were converted when the layout
 * was loaded, so a second conversion would sink them.
 */
internal suspend fun saveUnityEditorLayout(
    repository: PropertyEditorRepository,
    userId: String,
    layout: PropertyLayoutDocument
): LayoutSaveOutcome {
    if (layout.placementFrame != PLACEMENT_FRAME_FLOOR_FILE) {
        throw UnityEditorBuildMismatchException(layout.placementFrame)
    }
    return repository.saveLayout(userId, layout)
}

/** What the customer reads after a save: never "synced" when only the phone has it. */
internal fun layoutSavedMessage(outcome: LayoutSaveOutcome, savedMessage: String): String =
    when (outcome) {
        LayoutSaveOutcome.QUEUED ->
            "Saved on this phone. It will sync to your account as soon as you're online."
        LayoutSaveOutcome.SYNCED, LayoutSaveOutcome.DEVICE_ONLY -> savedMessage
    }

/**
 * A cloud failure already arrives with customer-facing wording from `LayoutCloudSaveException`
 * (the layout is safe on the device, only the sync failed), and so does a B82 build mismatch
 * (nothing was saved at all). A *local* failure did not -- it used to reach the customer as a raw
 * `localizedMessage`, so the **less** recoverable failure got the **worse** message. All are worded
 * here.
 */
internal fun buildLayoutSaveErrorMessage(error: Throwable): String {
    val worded = when (error) {
        is LayoutCloudSaveException, is UnityEditorBuildMismatchException -> error.message
        else -> null
    }
    if (!worded.isNullOrBlank()) return worded
    return "Your furniture layout could not be saved on this device, so the changes you just " +
        "made were not kept. Please open the editor and try again."
}

internal data class UnityFurnitureEditorUiState(
    val isLoading: Boolean = true,
    val propertyName: String = "",
    val statusMessage: String = "Preparing Unity editor...",
    val warningMessage: String? = null,
    val errorMessage: String? = null,
    val launchPayloadJson: String? = null,
    val canOpenFallback: Boolean = false,
    /** A Unity result is being written. No exits: closing now would cancel the save mid-way. */
    val isSaving: Boolean = false,
    /** Unity has been launched and has not answered yet. */
    val waitingForUnity: Boolean = false
)

internal class UnityFurnitureEditorViewModel(
    application: Application
) : AndroidViewModel(application) {

    private val repository: PropertyEditorRepository = DefaultPropertyEditorRepository(application)
    private val binaryCache = ModelBinaryCache(application)
    private val userId = FirebaseProvider.auth.currentUser?.uid.orEmpty().ifBlank { "anonymous" }

    private val _uiState = MutableStateFlow(UnityFurnitureEditorUiState())
    val uiState: StateFlow<UnityFurnitureEditorUiState> = _uiState.asStateFlow()

    fun initialize(
        propertyId: String,
        initialFloorId: String?,
        entrySource: String,
        initialProperty: Property?
    ) {
        if (_uiState.value.launchPayloadJson != null) return

        viewModelScope.launch {
            _uiState.value = UnityFurnitureEditorUiState(
                isLoading = true,
                propertyName = initialProperty?.name.orEmpty()
            )

            if (propertyId.isBlank()) {
                _uiState.value = UnityFurnitureEditorUiState(
                    isLoading = false,
                    propertyName = initialProperty?.name.orEmpty(),
                    errorMessage = "This editor entry is missing a property id.",
                    canOpenFallback = false
                )
                return@launch
            }

            val propertyResult = repository.loadProperty(
                propertyId = propertyId,
                fallbackProperty = initialProperty
            )
            val property = propertyResult.data
            if (property == null) {
                _uiState.value = UnityFurnitureEditorUiState(
                    isLoading = false,
                    propertyName = initialProperty?.name.orEmpty(),
                    errorMessage = buildPropertyLoadError(propertyResult.error),
                    canOpenFallback = false
                )
                return@launch
            }

            val propertyModel = repository.resolvePropertyModel(property)
            if (propertyModel.floors.isEmpty()) {
                _uiState.value = UnityFurnitureEditorUiState(
                    isLoading = false,
                    propertyName = property.name,
                    errorMessage = "No editor-ready floor models are available for this property.",
                    canOpenFallback = false
                )
                return@launch
            }

            // One-shot, server-backed. Reading the live flow's first emission here served the
            // local Firestore cache and unsubscribed before the server answered, so the editor
            // opened on a stale catalog and nothing in this path ever refreshed it (B62).
            val catalogResult = repository.loadFurnitureCatalogOnce()
            val catalog = catalogResult.data.orEmpty().filter { it.modelUri.isNotBlank() }
            val layoutResult = repository.loadLayout(userId, propertyId)
            if (layoutResult.error != null) {
                // Never fall through to an empty layout here: the customer may already have a
                // saved design, and opening empty would let the next save wipe it (B34).
                _uiState.value = UnityFurnitureEditorUiState(
                    isLoading = false,
                    propertyName = property.name,
                    errorMessage = buildLayoutLoadError(layoutResult.error),
                    canOpenFallback = false
                )
                return@launch
            }
            val layoutDocument = layoutResult.data ?: createEmptyLayoutDocument(
                userId = userId,
                propertyModel = propertyModel,
                initialFloorId = initialFloorId,
                nowEpochMs = System.currentTimeMillis()
            )
            val warning = catalogResult.error?.let(::buildCatalogWarning)

            // A4: the two unavailable cases are reported separately because their remedies are
            // opposites -- one is fixed by rebuilding, the other cannot be fixed by rebuilding at
            // all. Before this, the gate could only see MODULE_MISSING, so on a non-ARM device the
            // launch went ahead and Unity died on `libmain.so` instead of landing here.
            val availability = UnityFurnitureEditorAvailability.resolve(getApplication())
            if (!availability.canOpenEditor) {
                val isAbiMismatch = availability == UnityAvailability.UNSUPPORTED_ABI
                Log.w(EDITOR_LOG_TAG, "unity editor unavailable: $availability")
                _uiState.value = UnityFurnitureEditorUiState(
                    isLoading = false,
                    propertyName = property.name,
                    statusMessage = if (isAbiMismatch) {
                        "The 3D editor cannot run on this device."
                    } else {
                        "Unity furniture editor is not bundled in this build yet."
                    },
                    warningMessage = warning,
                    errorMessage = if (isAbiMismatch) {
                        "This device's processor is not supported by the 3D editor. You can still design the layout in the built-in editor."
                    } else {
                        "This build cannot find the bundled Unity runtime. Rebuild the app after exporting `unityLibrary`, or open the current native editor instead."
                    },
                    canOpenFallback = true
                )
                return@launch
            }

            _uiState.value = UnityFurnitureEditorUiState(
                isLoading = true,
                propertyName = property.name,
                statusMessage = "Preparing your 3D design..."
            )

            // B73: cacheUnityPropertyAssets used to swallow a genuine download failure and pass
            // the same unreachable URL through to Unity anyway ("let Unity try to stream it").
            // Unity's own attempt then failed silently -- no retry, no timeout, no message -- so
            // the editor sat on a blank scene forever with nothing telling the customer why. A
            // required floor model that could not be cached is a hard failure now, caught here
            // before Unity is ever launched and before the 217-item catalog cache runs at all.
            val unityPropertyModel = cacheUnityPropertyAssets(propertyModel)
            if (unityPropertyModel == null) {
                Log.e(EDITOR_LOG_TAG, "unity editor: a required floor model could not be fetched")
                _uiState.value = UnityFurnitureEditorUiState(
                    isLoading = false,
                    propertyName = property.name,
                    statusMessage = "This property's 3D model could not be loaded.",
                    errorMessage = "This property's 3D model could not be reached right now. " +
                        "Please try again later, or use the built-in editor instead.",
                    canOpenFallback = true
                )
                return@launch
            }
            val unityCatalog = cacheUnityCatalogAssets(catalog, layoutDocument)

            val payload = UnityFurnitureEditorSessionPayload(
                property = unityPropertyModel,
                furnitureCatalog = unityCatalog,
                layout = layoutDocument,
                entrySource = entrySource
            )

            // U13: started only now, with the payload already built, so it can never delay the
            // launch it is meant to speed up. It makes the NEXT launch fully local.
            warmRemainingCatalogInBackground(catalog)

            _uiState.value = UnityFurnitureEditorUiState(
                isLoading = false,
                propertyName = property.name,
                statusMessage = "Launching Unity furniture editor...",
                warningMessage = warning,
                launchPayloadJson = UnityFurnitureEditorIntentCodec.encodeSession(payload),
                canOpenFallback = true
            )
        }
    }

    fun markLaunchConsumed() {
        val current = _uiState.value
        if (current.launchPayloadJson == null) return
        _uiState.value = current.copy(
            launchPayloadJson = null,
            isLoading = true,
            statusMessage = "Waiting for Unity furniture editor...",
            waitingForUnity = true
        )
    }

    fun onUnityLaunchFailed(message: String) {
        val current = _uiState.value
        _uiState.value = current.copy(
            isLoading = false,
            statusMessage = "Unity furniture editor could not be launched.",
            errorMessage = message,
            canOpenFallback = true,
            launchPayloadJson = null,
            waitingForUnity = false
        )
    }

    suspend fun persistUnityResult(resultPayload: UnityFurnitureEditorResultPayload): String {
        val layout = resultPayload.layout
            ?: error("Unity editor returned ${resultPayload.status} without a layout payload.")

        val startedAt = System.currentTimeMillis()
        val outcome = try {
            saveUnityEditorLayout(repository, userId, layout)
        } catch (mismatch: UnityEditorBuildMismatchException) {
            // B82: the bundled Unity export predates the fix. Loud on purpose -- a shipped APK in
            // this state refuses every Unity save, and this line is how to tell why.
            Log.e(
                EDITOR_LOG_TAG,
                "unity result refused, nothing saved: layout placementFrame=" +
                    "'${mismatch.returnedPlacementFrame}', expected '$PLACEMENT_FRAME_FLOOR_FILE' -- " +
                    "the bundled Unity export predates B82 (property=${layout.propertyId})"
            )
            throw mismatch
        }
        // "Takes long to save": the save's own share of the wait, so a phone run can tell it apart
        // from the Unity teardown before it and the AR relaunch after it.
        Log.i(
            EDITOR_LOG_TAG,
            "unity result saved: outcome=$outcome in ${System.currentTimeMillis() - startedAt}ms " +
                "(property=${layout.propertyId})"
        )
        return layoutSavedMessage(outcome, resultPayload.message ?: "Saved furniture layout.")
    }

    /**
     * Bench, 2026-09-28: "takes long to save". Between Unity closing and AR opening this screen still
     * read "Waiting for Unity furniture editor..." with Open and Close buttons -- the save looked
     * like the editor loading again, and Close would have abandoned it mid-write.
     */
    fun markSaving() {
        _uiState.value = _uiState.value.copy(
            isLoading = true,
            isSaving = true,
            statusMessage = "Saving your layout...",
            errorMessage = null,
            canOpenFallback = false,
            launchPayloadJson = null,
            waitingForUnity = false
        )
    }

    /**
     * Surface a failed save as a persistent state rather than a Toast that vanishes.
     *
     * A3: on failure the activity used to show only a Toast, leaving this screen on its spinner and
     * the words "Waiting for Unity furniture editor..." -- which by then actively misdescribes what
     * happened. A save failure is the one moment the customer most needs to know the layout did not
     * land, because their work is still recoverable only if they realise it.
     *
     * `canOpenFallback` stays true so the screen keeps an exit; `launchPayloadJson` stays null so
     * Unity is not relaunched behind the message.
     */
    fun reportSaveFailure(error: Throwable) {
        _uiState.value = _uiState.value.copy(
            isLoading = false,
            isSaving = false,
            statusMessage = "Saving your layout failed.",
            errorMessage = buildLayoutSaveErrorMessage(error),
            canOpenFallback = true,
            launchPayloadJson = null
        )
    }

    private fun buildCatalogWarning(error: Throwable): String {
        return when {
            error.isPermissionDenied() -> "Furniture catalog access is not allowed for this account. Unity can still open the session, but new furniture items will be unavailable."
            else -> error.localizedMessage ?: "Furniture catalog is temporarily unavailable."
        }
    }

    private fun buildLayoutLoadError(error: Throwable): String {
        val reason = when {
            error.isPermissionDenied() -> "your account was denied access to it"
            // B82: part of it was saved by an older version of the app in a way this version
            // cannot convert safely. Opening would save the rest without those items.
            error is LayoutFrameUnresolvedException -> "some of it was saved by an older version of the app"
            else -> "it could not be read right now"
        }
        return "Your saved furniture layout could not be loaded because $reason. " +
            "Opening the editor now could overwrite that layout, so please try again later."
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

    private suspend fun cacheUnityPropertyAssets(propertyModel: PropertyModel): PropertyModel? {
        // B73: contextModelUri is optional (a floor can be edited with no context model), but
        // editorModelUri is the floor's own editable geometry -- Unity has nothing to show without
        // it. `cacheModelUri` returns the URL unchanged only when the download genuinely failed
        // (see its own comment), which is the one signal available here without a second request.
        var requiredModelUnreachable = false
        val cachedFloors = propertyModel.floors.map { floor ->
            val cachedEditorUri = cacheModelUri(floor.editorModelUri, bucket = "unity_property_floor_models")
            if (floor.editorModelUri.isNotBlank() && cachedEditorUri == floor.editorModelUri) {
                requiredModelUnreachable = true
            }
            floor.copy(
                editorModelUri = cachedEditorUri,
                contextModelUri = floor.contextModelUri
                    ?.takeIf { it.isNotBlank() }
                    ?.let { cacheModelUri(it, bucket = "unity_property_context_models") }
            )
        }
        if (requiredModelUnreachable) return null

        // U11: this used to pre-download the whole-property preview model on every editor launch.
        // Nothing consumed it -- Unity's `BuildWholePreviewContext()` has never had a caller, so
        // `wholePreviewModelUri` reaches the editor and is ignored. Measured on `rubypro`:
        // `cache/unity_property_preview_models` held **54 MB** across 7 files, more than three times
        // the entire 217-item furniture catalog (16.4 MB), downloaded for nobody.
        //
        // The URI is still passed through, so wiring the Unity side up later is a Unity change and
        // a decision about caching -- not something this removal forecloses.
        return propertyModel.copy(floors = cachedFloors)
    }

    /**
     * Downloads the furniture catalog into the on-disk cache before Unity starts.
     *
     * U12: this used to be a plain `catalog.map { }` over a suspend call -- i.e. **217 downloads
     * one after another**, each its own `HttpURLConnection` with its own connect and read timeout.
     * The whole catalog is about 16.4 MB, so the wait was never bandwidth; it was 217 serial round
     * trips, paid on the launch path with the customer watching a spinner.
     *
     * Concurrency is safe at the cache layer with no lock of its own, and that is worth stating
     * rather than assuming: `ModelBinaryCache` names every file after a SHA-256 of its URL and
     * stages each download at `<that name>.download`, so two items in flight at once cannot touch
     * the same path. The one genuinely shared state was the two counters, which is why they are now
     * derived from the results after `awaitAll` instead of incremented from inside the lambda.
     *
     * Order is preserved: `awaitAll` returns in the order the deferreds were created, so Unity is
     * still handed the catalog in the order Firestore gave it.
     */
    private suspend fun cacheUnityCatalogAssets(
        catalog: List<FurnitureCatalogItem>,
        layout: PropertyLayoutDocument
    ): List<FurnitureCatalogItem> {
        // U13: the launch waits only on what this customer's saved design actually contains.
        //
        // U12 made the 217 downloads parallel, which helped, but the launch was still gated on all
        // of them -- and it never needed to be. Unity only *renders* the items in the layout; the
        // rest of the catalog exists so the customer can browse and add something new, which is a
        // later interaction with its own natural pause. A typical layout is a handful of items.
        //
        // Everything outside the layout is PEEKED, never fetched: already-cached items still get
        // their local file (free, no request), and the rest pass through as remote URLs, which Unity
        // streams. That fallback is not new -- it is the same graceful path B63 made visible in the
        // log -- so an un-cached item is a slightly slower first render, never a missing item.
        val neededFurnitureIds = layout.floors
            .flatMap { floor -> floor.placements }
            .map { placement -> placement.furnitureId }
            .toSet()

        val downloadGate = Semaphore(MAX_PARALLEL_MODEL_DOWNLOADS)
        val prepared = coroutineScope {
            catalog.map { item ->
                async {
                    if (item.modelUri.isBlank()) return@async item
                    downloadGate.withPermit {
                        // B69: keyed by the catalog row's version, so a re-uploaded model is picked
                        // up on the next launch instead of the stale file being served forever.
                        // Free -- no extra request.
                        val resolved = if (item.furnitureId in neededFurnitureIds) {
                            cacheModelUri(
                                item.modelUri,
                                bucket = "unity_furniture_models",
                                quiet = true,
                                version = item.versionToken
                            )
                        } else {
                            binaryCache.peekCachedFileUri(
                                item.modelUri,
                                bucket = "unity_furniture_models",
                                version = item.versionToken
                            ) ?: item.modelUri
                        }
                        item.copy(modelUri = resolved)
                    }
                }
            }.awaitAll()
        }

        // An item whose URI came back unchanged is one `cacheModelUri` gave up on and left pointing
        // at the remote URL; a blank one was never a download at all and belongs in neither count.
        var cached = 0
        var remote = 0
        catalog.forEachIndexed { index, original ->
            if (original.modelUri.isBlank()) return@forEachIndexed
            if (prepared[index].modelUri == original.modelUri) remote++ else cached++
        }

        // B63: the fallback to a remote URL was silent, so "Unity is streaming 200 models" and
        // "the whole catalog is on disk" looked identical from here. Counted rather than logged
        // per item -- with 217 entries a per-item line would be 217 lines of noise in exactly the
        // situation you most need to read the log. No URL is logged at all: a model URL can carry
        // a signed credential in its query string.
        Log.i(
            EDITOR_LOG_TAG,
            "unity furniture catalog: cached=$cached servedRemote=$remote of ${catalog.size}"
        )
        return prepared
    }

    /**
     * Fills in the rest of the catalog after the editor has already been handed its payload (U13).
     *
     * This is the half of Bench's own suggestion that survives contact with the data: pre-downloading
     * "the property's model" does not help, because the slow asset is the 217-item furniture catalog
     * and that is not property-specific. Warming it off the launch path is what actually pays.
     *
     * Deliberately fire-and-forget and deliberately silent. Nothing waits on it, the payload Unity
     * received is already final, and a failure here costs nothing that was not already handled -- an
     * item that stays un-cached is served from its remote URL exactly as before. Logging each failure
     * would put 217 lines of noise into the log for a path whose whole contract is "best effort".
     *
     * It is bounded by the same semaphore budget as the launch path so a warm running behind an open
     * editor cannot starve a foreground fetch of connections.
     */
    private fun warmRemainingCatalogInBackground(catalog: List<FurnitureCatalogItem>) {
        viewModelScope.launch {
            val gate = Semaphore(MAX_PARALLEL_MODEL_DOWNLOADS)
            // Atomic, not a plain var: these coroutines run concurrently, and a ++ across them is
            // the same data race U12 had to remove from the launch path.
            val warmed = AtomicInteger(0)
            runCatching {
                coroutineScope {
                    catalog.forEach { item ->
                        if (item.modelUri.isBlank()) return@forEach
                        launch {
                            gate.withPermit {
                                val local = binaryCache.loadCachedFileUri(
                                    item.modelUri,
                                    bucket = "unity_furniture_models",
                                    version = item.versionToken
                                )
                                if (local != null) warmed.incrementAndGet()
                            }
                        }
                    }
                }
            }
            Log.i(EDITOR_LOG_TAG, "unity furniture catalog: background warm finished, ${warmed.get()} of ${catalog.size} local")
        }
    }

    private suspend fun cacheModelUri(
        modelUri: String,
        bucket: String,
        quiet: Boolean = false,
        version: String = ""
    ): String {
        if (modelUri.isBlank()) return modelUri
        val cachedUri = binaryCache.loadCachedFileUri(modelUri, bucket = bucket, version = version)
        if (cachedUri == null && !quiet) {
            // The property-model buckets hold a handful of entries each, so a line apiece is
            // signal rather than noise. The catalog opts out via `quiet` and reports a count.
            Log.w(EDITOR_LOG_TAG, "model not cached, serving remote URL (bucket=$bucket)")
        }
        return cachedUri ?: modelUri
    }
}
