package com.example.philview_mobile.ui.screens

import android.Manifest
import android.app.Activity
import android.content.Context
import android.content.pm.ApplicationInfo
import android.content.pm.PackageManager
import android.net.ConnectivityManager
import android.net.NetworkCapabilities
import android.net.Uri
import android.util.Log
import android.view.MotionEvent
import android.widget.Toast
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.ui.graphics.RectangleShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.CameraAlt
import androidx.compose.material.icons.outlined.ChevronLeft
import androidx.compose.material.icons.outlined.ExpandLess
import androidx.compose.material.icons.outlined.ExpandMore
import androidx.compose.material.icons.automirrored.outlined.RotateLeft
import androidx.compose.material.icons.automirrored.outlined.RotateRight
import androidx.compose.material.icons.outlined.ScreenRotation
import androidx.compose.material.icons.outlined.SwapHoriz
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import com.example.philview_mobile.ui.components.SquareIconButton as IconButton
import androidx.compose.material3.FilterChip
import androidx.compose.material3.FilterChipDefaults
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Slider
import androidx.compose.material3.SliderDefaults
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.runtime.withFrameNanos
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.example.philview_mobile.R
import com.example.philview_mobile.data.FirebaseProvider
import com.example.philview_mobile.data.FirestoreRepository
import com.example.philview_mobile.data.editor.DefaultPropertyEditorRepository
import com.example.philview_mobile.data.editor.LayoutFrameUnresolvedException
import com.example.philview_mobile.domain.editor.model.FloorLayoutDocument
import com.example.philview_mobile.domain.editor.model.FloorModel
import com.example.philview_mobile.domain.editor.model.FurnitureCatalogItem
import com.example.philview_mobile.domain.editor.model.FurniturePlacement
import com.example.philview_mobile.domain.editor.model.PropertyLayoutDocument
import com.example.philview_mobile.domain.editor.model.PropertyModel
import com.example.philview_mobile.domain.editor.model.Vec3
import com.example.philview_mobile.model.ArScaleProfile
import com.example.philview_mobile.model.Property
import com.example.philview_mobile.model.UserProfile
import com.example.philview_mobile.ui.components.OutlineButton
import com.example.philview_mobile.ui.components.PhilviewCard
import com.example.philview_mobile.ui.components.PrimaryButton
import com.example.philview_mobile.ui.unityeditor.UnityFurnitureEditorActivity
import com.example.philview_mobile.ui.theme.PhilviewBlue
import com.example.philview_mobile.ui.theme.PhilviewWhite
import com.example.philview_mobile.util.shouldNotifyDirectorsOfInteriorSubmit
import com.example.philview_mobile.util.MOUNTED_FURNITURE_IDS
import com.example.philview_mobile.util.interiorRequestDocId
import com.example.philview_mobile.util.AR_DATASET_DIR
import com.example.philview_mobile.util.BuildUpPiece
import com.example.philview_mobile.util.BuildUpPlan
import com.example.philview_mobile.util.animatorDurationScale
import com.example.philview_mobile.util.planBuildUp
import com.example.philview_mobile.util.riseFraction
import com.example.philview_mobile.util.visibleAt
import com.example.philview_mobile.util.ArDatasetMode
import com.example.philview_mobile.util.FurnitureModelBox
import com.example.philview_mobile.util.GlbCheck
import com.example.philview_mobile.util.GlbFrameInfo
import com.example.philview_mobile.util.RECORD_MARKER
import com.example.philview_mobile.util.UnresolvedFramePlacement
import com.example.philview_mobile.util.countUnresolvedFramePlacementsInView
import com.example.philview_mobile.util.resolveArDatasetMode
import com.example.philview_mobile.util.ModelSource
import com.example.philview_mobile.util.defaultPropertyModelScaleProfile
import com.example.philview_mobile.util.defaultLifeSize
import com.example.philview_mobile.util.formatScaleRatio
import com.example.philview_mobile.util.MeasuredLifeSize
import com.example.philview_mobile.util.arSliderScaleProfile
import com.example.philview_mobile.util.carryScaleAcrossViewSwitch
import com.example.philview_mobile.util.lifeSizeMeters
import com.example.philview_mobile.util.propertyArScaleProfile
import com.example.philview_mobile.util.resolveArModelSizeMeters
import com.example.philview_mobile.util.FloorSlab
import com.example.philview_mobile.util.resolveLifeSizeFloorY
import com.example.philview_mobile.util.resolveLifeSizeFocus
import com.example.philview_mobile.util.hasAnyArModel
import com.example.philview_mobile.util.hasEditorEntry
import com.example.philview_mobile.util.ModelObjectVersion
import com.example.philview_mobile.util.ModelRevalidationOutcome
import com.example.philview_mobile.util.ModelRevalidationPlan
import com.example.philview_mobile.util.ModelRevalidationReason
import com.example.philview_mobile.util.StoredModelValidator
import com.example.philview_mobile.util.encodeModelObjectVersion
import com.example.philview_mobile.util.md5Base64
import com.example.philview_mobile.util.parseModelObjectVersion
import com.example.philview_mobile.util.parseTrustedModelUrl
import com.example.philview_mobile.util.planArReplay
import com.example.philview_mobile.util.planModelRevalidation
import com.example.philview_mobile.util.resolveModelRevalidation
import com.example.philview_mobile.util.validatorAfterDownload
import com.example.philview_mobile.util.readGlbCheck
import com.example.philview_mobile.util.readGlbFrameInfo
import com.example.philview_mobile.util.normalizeRotationDegrees
import com.example.philview_mobile.util.resolveArPlacementTransform
import com.example.philview_mobile.util.resolveRotatedPlaneOffset
import com.example.philview_mobile.util.resolveWholeViewFrameOffset
import com.example.philview_mobile.util.wholeViewNeedsGlbBounds
import com.example.philview_mobile.util.resolvePropertyModelScaleProfile
import com.example.philview_mobile.util.summarizeInteriorLayout
import com.google.ar.core.ArCoreApk
import com.google.ar.core.Config
import com.google.ar.core.Plane
import com.google.ar.core.RecordingConfig
import com.google.ar.core.Session
import com.google.ar.core.TrackingState
import io.github.sceneview.ar.ARScene
import io.github.sceneview.ar.ARSceneView
import io.github.sceneview.ar.node.AnchorNode
import io.github.sceneview.math.centerPosition
import io.github.sceneview.math.halfExtentSize
import io.github.sceneview.math.Position
import io.github.sceneview.math.Rotation
import io.github.sceneview.math.Scale
import io.github.sceneview.math.times
import io.github.sceneview.node.ModelNode
import io.github.sceneview.node.Node
import io.github.sceneview.ar.rememberARCameraStream
import io.github.sceneview.rememberEngine
import io.github.sceneview.rememberEnvironmentLoader
import io.github.sceneview.rememberMaterialLoader
import io.github.sceneview.rememberModelLoader
import androidx.core.content.ContextCompat
import java.io.File
import java.io.FileInputStream
import java.io.FileOutputStream
import java.net.HttpURLConnection
import java.net.URL
import java.nio.ByteBuffer
import java.nio.ByteOrder
import java.nio.channels.FileChannel
import java.security.MessageDigest
import java.util.Locale
import kotlin.coroutines.resume
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.collect
import kotlinx.coroutines.launch
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlinx.coroutines.withContext
import org.json.JSONArray
import org.json.JSONObject
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import kotlin.math.roundToInt

private data class ArModelVariant(
    val key: String,
    val label: String,
    val url: String,
    val scaleProfile: ArScaleProfile
)

/**
 * A build-up that is playing on [node]. A plain class, not a data class: LaunchedEffect keys compare
 * with equals(), and two build-ups of the same plan on the same node must still be two runs.
 */
private class ActiveBuildUp(val plan: BuildUpPlan, val node: ModelNode)

private data class ArFurnitureReplayPlacement(
    val placement: FurniturePlacement,
    val floor: FloorModel,
    val catalogItem: FurnitureCatalogItem,
    /** B82: floor-file frame -> the property node's frame. Zero in a floor_N view. */
    val frameOffset: Vec3 = Vec3(0f, 0f, 0f)
)

@Composable
fun ArViewerScreen(
    user: UserProfile,
    propertyId: String?,
    initialFloorKey: String? = null,
    refreshToken: String? = null,
    onBack: () -> Unit
) {
    var isArActive by remember { mutableStateOf(false) }
    val properties = remember { mutableStateListOf<Property>() }
    // Q34: this screen had no loading flag at all, so the picker claimed "No properties available
    // yet." before the first snapshot had arrived -- and permanently after a rejected read, since
    // `onUpdate` never fires on a failed listener.
    var arePropertiesLoaded by remember { mutableStateOf(false) }
    var selectedPropertyId by remember { mutableStateOf(propertyId.orEmpty()) }
    var errorMessage by remember { mutableStateOf<String?>(null) }
    val isDirectProperty = !propertyId.isNullOrBlank()
    // Auto-start AR only once for deep-linked property views. Otherwise the "Exit Property AR"
    // button would immediately re-enter AR (because the screen still has a selected property).
    var allowAutoStartAr by remember(propertyId) { mutableStateOf(true) }
    var isDirectLaunchPending by remember(propertyId) { mutableStateOf(isDirectProperty) }

    val engine = rememberEngine()
    val environmentLoader = rememberEnvironmentLoader(engine)
    val modelLoader = rememberModelLoader(engine)
    // Built here instead of left to ARScene's defaults (which are these same two calls) so AR
    // record/replay can hand the camera stream's texture names back to ARCore after switching to a
    // playback dataset -- see applyArDatasetMode(). `sceneView` is still null when the session is
    // created, so it cannot be the source.
    val materialLoader = rememberMaterialLoader(engine)
    val cameraStream = rememberARCameraStream(materialLoader)
    var modelNode by remember { mutableStateOf<ModelNode?>(null) }
    var isModelLoading by remember { mutableStateOf(false) }
    var modelError by remember { mutableStateOf<String?>(null) }
    var sessionError by remember { mutableStateOf<String?>(null) }
    // AR record/replay (debug builds): "REC" / "REPLAY" while a dataset drives the session, else null.
    var arDatasetBadge by remember { mutableStateOf<String?>(null) }
    // B35: furniture that cannot be rendered used to vanish with no explanation, and the count
    // disagreed with the summary the Director reviews. Surface it instead of dropping it.
    var replayNotice by remember { mutableStateOf<String?>(null) }
    var isSurfaceDetected by remember { mutableStateOf(false) }
    var placementNode by remember { mutableStateOf<AnchorNode?>(null) }
    var sceneNodes by remember { mutableStateOf<List<Node>>(emptyList()) }
    var sceneView by remember { mutableStateOf<ARSceneView?>(null) }
    var modelSizeMeters by remember { mutableStateOf(8f) }
    // Bench, 2026-09-28: furniture in AR did not match the editor, because AR drew every house as a
    // scale model (util/ArLifeSize.kt). Life size renders the house -- and the furniture parented to
    // it -- at 1:1. `modelLifeSizeMeters` is the loaded model's own largest dimension, null until
    // a model has loaded.
    var isLifeSize by remember { mutableStateOf(false) }
    var modelLifeSizeMeters by remember { mutableStateOf<Float?>(null) }
    // QA #15: the life size of the last view that actually loaded, for carrying the scale ratio to
    // the next one. Unlike `modelLifeSizeMeters` it is NOT cleared when a model is destroyed, so a
    // switch cancelled mid-load still carries from the view the customer last saw; it is tagged
    // with its property, so a different house never inherits a scale.
    var lastMeasuredLifeSize by remember { mutableStateOf<MeasuredLifeSize?>(null) }
    // QA #15: the property whose opening size and mode have been set. Only a different property
    // resets them -- never a view-mode switch.
    var sizeInitializedForPropertyId by remember { mutableStateOf<String?>(null) }
    // QA #15: the size the showing view was carried in at, which fixes the slider's range for as
    // long as that view shows (util/ArLifeSize.kt, arSliderScaleProfile). Set by each model load,
    // cleared with the size on a different property -- and never written by the slider itself.
    var carriedSizeMeters by remember { mutableStateOf<Float?>(null) }
    // C34. Plain `remember`, not `rememberSaveable`, and deliberately so: both of these describe
    // the current AR session, and an AR session does not survive activity recreation -- the anchor
    // and the tracked plane are gone, so restoring a rotation or a lock for a placement that no
    // longer exists would be restoring state about nothing.
    var modelRotationDeg by remember { mutableStateOf(0f) }
    // Gates RE-ANCHORING only, never rotation. Bench asked for the rotate buttons to keep working
    // while locked, and that is also the honest reading of the control: it protects the position
    // the customer chose, it does not freeze the screen.
    var isPlacementLocked by remember { mutableStateOf(false) }
    // Plan 2026-09-27 (M6): the placement build-up. Non-null only while it plays. The frame loop
    // below is the only writer of piece visibility, and the rise is folded into the size/rotation
    // effect so nothing else writes the node's scale (C34's one-writer rule). Placement itself --
    // the anchor, the info card, every control -- never waits for it.
    var buildUp by remember { mutableStateOf<ActiveBuildUp?>(null) }
    var buildUpRiseY by remember { mutableStateOf(1f) }
    // Final review: leaving the screen mid-build (back gesture, config change) disposes
    // rememberEngine's Engine BEFORE the cancelled frame loop's `finally` runs, and `modelNode`
    // still points at the old node -- so the restore would call into a destroyed Engine, a native
    // fault runCatching cannot catch. A plain flag, flipped on dispose, gates every such call.
    val isScreenAlive = remember { java.util.concurrent.atomic.AtomicBoolean(true) }
    DisposableEffect(Unit) { onDispose { isScreenAlive.set(false) } }
    // Final review: a gesture that STARTS during the build-up is swallowed to its end, even if the
    // build finishes between finger-down and finger-up -- or that ACTION_UP would re-anchor.
    val swallowBuildUpGesture = remember { java.util.concurrent.atomic.AtomicBoolean(false) }
    val context = LocalContext.current
    val editorRepository = remember(context) { DefaultPropertyEditorRepository(context) }
    val replayFurnitureNodes = remember { mutableStateListOf<ModelNode>() }
    var replayPropertyModel by remember { mutableStateOf<PropertyModel?>(null) }
    var replayLayoutDocument by remember { mutableStateOf<PropertyLayoutDocument?>(null) }
    // B82: saved placements the frame conversion could not convert. Never rendered unconverted;
    // counted in `replayNotice` instead, like any other item AR cannot show.
    var replayUnresolvedFrame by remember { mutableStateOf<List<UnresolvedFramePlacement>>(emptyList()) }
    // B82: floor/whole GLB bounds for the whole view's frame offsets, by URL. Successes only, so a
    // failed read is retried on the next replay rather than remembered.
    val replayFrameInfoCache = remember { mutableMapOf<String, GlbFrameInfo>() }
    var replayCatalogItems by remember { mutableStateOf<Map<String, FurnitureCatalogItem>>(emptyMap()) }
    val coroutineScope = rememberCoroutineScope()
    var showSubmitConfirmDialog by remember { mutableStateOf(false) }
    var isSubmittingInterior by remember { mutableStateOf(false) }
    // The status of this customer's interior request per property, from the same listener
    // InteriorRequestsScreen uses -- read to decide whether a submit starts a new review (and
    // notifies the directors) or only updates one already Pending (util/InteriorNotice.kt).
    var interiorStatusByProperty by remember { mutableStateOf<Map<String, String>>(emptyMap()) }
    DisposableEffect(user.id) {
        val registration = FirestoreRepository.listenInteriorRequestsByUserId(
            userId = user.id,
            onUpdate = { requests -> interiorStatusByProperty = requests.associate { it.propertyId to it.status } },
            onError = { /* Unknown status -> notify, the pre-2026-10-03 behaviour; the server dedupes. */ }
        )
        onDispose { registration.remove() }
    }
    var submitInteriorMessage by remember { mutableStateOf<String?>(null) }
    var hasRequestedPermission by remember { mutableStateOf(false) }
    var hasCameraPermission by remember {
        mutableStateOf(
            ContextCompat.checkSelfPermission(
                context,
                Manifest.permission.CAMERA
            ) == PackageManager.PERMISSION_GRANTED
        )
    }
    var arcoreInstallRequested by remember { mutableStateOf(false) }

    fun tryStartAr() {
        sessionError = null
        if (!hasCameraPermission) {
            sessionError = "Camera permission is required to start Property AR."
            return
        }
        if (!isGooglePlayServicesAvailable(context)) {
            sessionError =
                "Google Play services is missing or disabled. Please enable or update it to use Property AR."
            return
        }

        val availability = ArCoreApk.getInstance().checkAvailability(context)
        when {
            availability.isTransient -> {
                sessionError = "Checking AR availability. Please try again in a moment."
                return
            }
            !availability.isSupported -> {
                sessionError = "This device does not support AR."
                return
            }
        }

        val activity = context as? Activity
        if (activity == null) {
            sessionError = "Unable to start AR from this screen."
            return
        }

        when (ArCoreApk.getInstance().requestInstall(activity, !arcoreInstallRequested)) {
            ArCoreApk.InstallStatus.INSTALLED -> {
                isArActive = true
            }
            ArCoreApk.InstallStatus.INSTALL_REQUESTED -> {
                arcoreInstallRequested = true
                sessionError = "AR services update requested. Please complete the install and try again."
            }
        }
    }

    val permissionLauncher =
        rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { granted ->
            hasCameraPermission = granted
            if (granted) {
                allowAutoStartAr = false
                tryStartAr()
                if (!isArActive) {
                    isDirectLaunchPending = false
                }
            } else {
                allowAutoStartAr = false
                isDirectLaunchPending = false
                sessionError = "Camera permission is required to start Property AR."
            }
        }

    val arEnvironment = remember(environmentLoader) {
        runCatching {
            environmentLoader.createKTX1Environment(
                iblAssetFile = "environments/neutral/neutral_ibl.ktx",
                skyboxAssetFile = null
            )
        }.getOrElse {
            ARSceneView.createAREnvironment(engine)
        }
    }

    DisposableEffect(arEnvironment) {
        onDispose {
            runCatching { environmentLoader.destroyEnvironment(arEnvironment) }
        }
    }

    fun destroyReplayFurnitureNodes() {
        replayFurnitureNodes.toList().forEach { node ->
            node.parent = null
            runCatching { modelLoader.destroyModel(node.model) }
            runCatching { node.destroy() }
        }
        replayFurnitureNodes.clear()
    }

    fun clearPlacement() {
        buildUp = null
        destroyReplayFurnitureNodes()
        placementNode?.detachAnchor()
        modelNode?.parent = null
        placementNode = null
        sceneNodes = emptyList()
    }

    fun destroyModelNode() {
        buildUp = null
        destroyReplayFurnitureNodes()
        modelNode?.let { node ->
            modelLoader.destroyModel(node.model)
            node.destroy()
        }
        modelNode = null
        modelLifeSizeMeters = null
    }

    DisposableEffect(Unit) {
        val listener = FirestoreRepository.listenProperties(
            onUpdate = { list ->
                arePropertiesLoaded = true
                properties.clear()
                properties.addAll(list)
            },
            onError = { error ->
                // Q25's rule: cleared on failure too. `onUpdate` never fires on a rejected
                // listener, so a flag set only on success leaves the picker spinning forever.
                arePropertiesLoaded = true
                errorMessage = error.localizedMessage
            }
        )
        onDispose { listener.remove() }
    }

    LaunchedEffect(propertyId) {
        if (!propertyId.isNullOrBlank()) {
            selectedPropertyId = propertyId
        }
    }

    // `properties` is a `SnapshotStateList`, so its object reference never changes across
    // `.clear()`/`.addAll()` -- passing it as a key meant this effect could NOT restart when the
    // first snapshot landed, so the auto-selection below never ran. Same shape as the
    // `remember(properties, ...)` pitfall in DEVELOPER_GUIDE.md, in `LaunchedEffect` form. Keying on `size`
    // catches the empty -> loaded transition, which is the only one this reacts to.
    //
    // The guard narrowed at the same time, and that half matters more than the key. Reviving the
    // original condition verbatim would have made the *direct* path worse: open AR for property X,
    // find X missing from the catalog, and it would silently select a different property Y and show
    // the customer that instead. Today they correctly get "AR is not available for this property."
    // from the `!hasArModel` branch below. So auto-selection is now scoped to the picker flow --
    // where "pick something sensible for me" is the whole point -- and a directly requested property
    // is never silently substituted.
    LaunchedEffect(properties.size, selectedPropertyId) {
        if (properties.isEmpty()) return@LaunchedEffect
        val selectedExists = properties.any { it.id == selectedPropertyId }
        val shouldAutoSelect = selectedPropertyId.isBlank() || (!selectedExists && !isDirectProperty)
        if (shouldAutoSelect) {
            selectedPropertyId =
                properties.firstOrNull { it.hasAnyArModel() }?.id.orEmpty()
        }
    }

    LaunchedEffect(isArActive) {
        if (!isArActive) {
            sceneView = null
            modelError = null
            isModelLoading = false
            sessionError = null
            isSurfaceDetected = false
            arcoreInstallRequested = false
            clearPlacement()
            destroyModelNode()
        }
    }

    val selectedProperty = properties.firstOrNull { it.id == selectedPropertyId }
    val arVariantOptions = run {
        val property = selectedProperty
        val stories = (property?.stories ?: 1).coerceAtLeast(1)
        val arModels = property?.arModels.orEmpty()
        val options = buildList {
            arModels["whole"]?.url?.takeIf { it.isNotBlank() }?.let { url ->
                val model = arModels["whole"]
                val label = model?.label.orEmpty().ifBlank { "Whole" }
                add(
                    ArModelVariant(
                        key = "whole",
                        label = label,
                        url = url,
                        scaleProfile = resolvePropertyModelScaleProfile(
                            model = model,
                            propertyType = property?.type.orEmpty(),
                            stories = stories,
                            variantKey = "whole"
                        )
                    )
                )
            }
            for (floor in 1..stories) {
                val key = "floor_$floor"
                val model = arModels[key]
                val url = model?.url?.takeIf { it.isNotBlank() } ?: continue
                val label = model.label.ifBlank { "Floor $floor" }
                add(
                    ArModelVariant(
                        key = key,
                        label = label,
                        url = url,
                        scaleProfile = resolvePropertyModelScaleProfile(
                            model = model,
                            propertyType = property?.type.orEmpty(),
                            stories = stories,
                            variantKey = key
                        )
                    )
                )
            }
        }
        if (options.isNotEmpty()) {
            options
        } else {
            val legacyUrl = property?.arModelUrl.orEmpty()
            if (legacyUrl.isNotBlank()) {
                listOf(
                    ArModelVariant(
                        key = "whole",
                        label = "Whole",
                        url = legacyUrl,
                        scaleProfile = defaultPropertyModelScaleProfile(
                            propertyType = property?.type.orEmpty(),
                            stories = stories,
                            variantKey = "whole"
                        )
                    )
                )
            } else {
                emptyList()
            }
        }
    }

    var selectedVariantKey by remember(selectedPropertyId, initialFloorKey, refreshToken) {
        mutableStateOf(initialFloorKey.orEmpty())
    }
    val variantKeys = arVariantOptions.map { it.key }
    LaunchedEffect(selectedPropertyId, variantKeys, initialFloorKey, refreshToken) {
        if (variantKeys.isEmpty()) {
            selectedVariantKey = ""
            return@LaunchedEffect
        }
        if (selectedVariantKey in variantKeys) return@LaunchedEffect
        val preferred = when {
            !initialFloorKey.isNullOrBlank() && initialFloorKey in variantKeys -> initialFloorKey
            "whole" in variantKeys -> "whole"
            else -> variantKeys.first()
        }
        selectedVariantKey = preferred
    }

    val selectedVariant = arVariantOptions.firstOrNull { it.key == selectedVariantKey }
    val selectedVariantUrl = selectedVariant?.url.orEmpty()
    val selectedVariantLabel = selectedVariant?.label.orEmpty()
    // QA #15: ONE size profile per property (the whole view's), not one per view -- each view used
    // to bring its own target and range, so a switch resized the model and the Range line jumped
    // (a floor's stored target is 0.82x the whole's). See util/ArLifeSize.kt.
    val propertyScaleProfile = propertyArScaleProfile(arVariantOptions.associate { it.key to it.scaleProfile })
        ?: defaultPropertyModelScaleProfile(
            propertyType = selectedProperty?.type.orEmpty(),
            stories = selectedProperty?.stories ?: 1,
            variantKey = "whole"
        )
    // Widened only to take in a size carried from another view, so a carried scale is drawn as
    // carried instead of being clamped back into the range. Built from the size the view ARRIVED
    // at, not from the live slider value: a range that follows the value moves under the finger.
    val sliderScaleProfile = arSliderScaleProfile(propertyScaleProfile, carriedSizeMeters)
    val minModelSizeMeters = sliderScaleProfile.minMeters
    val maxModelSizeMeters = sliderScaleProfile.maxMeters
    val effectiveModelSizeMeters = resolveArModelSizeMeters(
        requestedMeters = modelSizeMeters,
        profile = sliderScaleProfile,
        lifeSizeMeters = modelLifeSizeMeters,
        lifeSize = isLifeSize
    )
    val modelScaleRatio = formatScaleRatio(effectiveModelSizeMeters, modelLifeSizeMeters)
    // At life size a floor view is seated on its furniture, not on the bottom of the building: the
    // floor file carries the storeys below it, so floor 3's room would otherwise stand 7 m up. Only
    // a floor view -- its node IS the floor file, the frame the placements are saved in.
    val lifeSizeFocus = if (isLifeSize && selectedVariantKey.startsWith("floor_")) {
        replayLayoutDocument?.floors
            ?.firstOrNull { it.floorId == selectedVariantKey }
            ?.let { floor -> resolveLifeSizeFocus(floor.placements.filterNot { it.furnitureId in MOUNTED_FURNITURE_IDS }.map { it.localTransform }) }
    } else null
    // No furniture to seat on: life size stands on the floor the geometry shows, never on the
    // model's lowest point (util/ArLifeSize.kt `resolveLifeSizeFloorY`).
    val modelFloorSlabs = remember(modelNode) { modelNode?.let(::measureFloorSlabs) }
    val lifeSizeFloorY = if (isLifeSize && lifeSizeFocus == null) {
        modelFloorSlabs?.let { slabs ->
            resolveLifeSizeFloorY(slabs, selectedVariantKey.removePrefix("floor_").toIntOrNull()?.takeIf { selectedVariantKey.startsWith("floor_") })
        }
    } else null

    // Plan 2026-09-27 (M6). Called on the FIRST placement and when a new model appears while placed
    // (a view-mode switch) -- never on re-anchor, rotate or resize, which would make moving the
    // house slow. A floor view is one storey, so it builds as one band.
    fun startBuildUp(node: ModelNode) {
        val stories = if (selectedVariantKey.startsWith("floor_")) 1 else (selectedProperty?.stories ?: 1)
        val pieces = measureBuildUpPieces(node)
        val plan = planBuildUp(pieces, stories, animatorDurationScale(context))
        val bands = (plan as? BuildUpPlan.Bands)?.let { " bands=${it.bandCount}" }.orEmpty()
        Log.i(
            AR_LOG_TAG,
            "buildup: plan=${plan.javaClass.simpleName}$bands pieces=${pieces?.size ?: "unreadable"} durationMs=${plan.durationMs}"
        )
        when (plan) {
            is BuildUpPlan.Instant -> {
                buildUp = null
                return
            }
            is BuildUpPlan.Bands -> {
                // Hide everything above the first beat BEFORE the next frame, so nothing flashes.
                val shown = visibleAt(plan, 0L)
                node.renderableNodes.forEachIndexed { i, r -> r.isVisible = i in shown }
            }
            is BuildUpPlan.RiseWhole -> buildUpRiseY = riseFraction(plan, 0L)
        }
        buildUp = ActiveBuildUp(plan, node)
    }
    val selectedViewModeLabel = formatViewModeLabel(selectedVariantKey, selectedVariantLabel)

    LaunchedEffect(selectedProperty?.id, refreshToken) {
        val property = selectedProperty ?: run {
            replayPropertyModel = null
            replayLayoutDocument = null
            replayUnresolvedFrame = emptyList()
            return@LaunchedEffect
        }
        replayPropertyModel = runCatching { editorRepository.resolvePropertyModel(property) }.getOrNull()
        val userId = FirebaseProvider.auth.currentUser?.uid?.takeIf { it.isNotBlank() } ?: return@LaunchedEffect
        val layoutResult = runCatching { editorRepository.loadLayout(userId, property.id) }.getOrNull()
        // B82: an unresolved conversion still comes with the converted rest as `data`, which AR
        // renders; the held-back placements are only counted. It is not a failed load, so it is
        // not logged as one.
        when (val error = layoutResult?.error) {
            null -> Unit
            is LayoutFrameUnresolvedException -> Log.w(
                AR_LOG_TAG,
                "replay: ${error.unresolved.size} saved placement(s) held back (unresolved frame) " +
                    "(property=${property.id}, floors=${error.unresolvedFloorIds})"
            )
            else -> Log.w(AR_LOG_TAG, "saved layout could not be loaded for replay (property=${property.id})", error)
        }
        replayUnresolvedFrame = (layoutResult?.error as? LayoutFrameUnresolvedException)?.unresolved.orEmpty()
        replayLayoutDocument = layoutResult?.data
    }

    LaunchedEffect(Unit) {
        editorRepository.observeFurnitureCatalog().collect { result ->
            replayCatalogItems = result.data.orEmpty().associateBy { it.furnitureId }
        }
    }

    fun openFurnitureEditor() {
        val property = selectedProperty ?: return
        val floorKey = when {
            selectedVariantKey.startsWith("floor_") -> selectedVariantKey
            property.stories > 1 -> "floor_1"
            else -> "whole"
        }
        context.startActivity(
            UnityFurnitureEditorActivity.createIntent(
                context = context,
                propertyId = property.id,
                floorId = floorKey,
                propertySnapshot = property
            )
        )
    }
    val hasArModel = arVariantOptions.isNotEmpty()
    val isModelPlaced = modelNode != null && placementNode != null
    val showDirectLaunchPlaceholder = isDirectLaunchPending && !isArActive

    val hasControls = arVariantOptions.size > 1 || isModelPlaced
    val showInteractionControls = placementNode != null && hasControls
    var areControlsMinimized by remember { mutableStateOf(true) }

    LaunchedEffect(
        isDirectProperty,
        allowAutoStartAr,
        selectedPropertyId,
        selectedProperty?.id,
        hasArModel,
        isArActive,
        hasCameraPermission,
        errorMessage
    ) {
        if (!isDirectProperty) {
            isDirectLaunchPending = false
            return@LaunchedEffect
        }
        if (isArActive) {
            isDirectLaunchPending = false
            return@LaunchedEffect
        }
        if (selectedPropertyId.isBlank()) return@LaunchedEffect
        if (!errorMessage.isNullOrBlank()) {
            isDirectLaunchPending = false
            return@LaunchedEffect
        }
        if (selectedProperty == null) return@LaunchedEffect
        if (!hasArModel) {
            isDirectLaunchPending = false
            return@LaunchedEffect
        }
        if (!allowAutoStartAr) {
            isDirectLaunchPending = false
            return@LaunchedEffect
        }
        // Consume the auto-start attempt so user intent (Exit) wins.
        allowAutoStartAr = false
        if (!hasCameraPermission) {
            if (!hasRequestedPermission) {
                hasRequestedPermission = true
                permissionLauncher.launch(Manifest.permission.CAMERA)
            }
            return@LaunchedEffect
        }
        tryStartAr()
        if (!isArActive) {
            isDirectLaunchPending = false
        }
    }

    LaunchedEffect(selectedPropertyId, isArActive) {
        if (!isArActive) return@LaunchedEffect
        // Switching properties while AR is active should reset placement to avoid mixing anchors/models.
        modelError = null
        isModelLoading = false
        clearPlacement()
        destroyModelNode()
    }

    // QA #15 (Bench, 2026-10-01): the opening size and the Scale model / Life size mode are set
    // ONCE per property, from the view AR opens on, and from then on they are the customer's.
    // This used to run on every view-mode switch -- resetting the size to that view's own target
    // and forcing floors to Life size -- which is what made the model jump. A switch now keeps the
    // mode, and the load effect below carries the scale ratio across. It waits until the opening
    // view is known: the key is resolved by the effect above, and the property may still be loading.
    LaunchedEffect(selectedPropertyId, selectedVariantKey, variantKeys) {
        if (sizeInitializedForPropertyId == selectedPropertyId) return@LaunchedEffect
        if (selectedVariantKey !in variantKeys) return@LaunchedEffect
        modelSizeMeters = propertyScaleProfile.targetMeters
        carriedSizeMeters = null
        isLifeSize = defaultLifeSize(selectedVariantKey)
        sizeInitializedForPropertyId = selectedPropertyId
    }

    LaunchedEffect(selectedVariantUrl, isArActive, sceneView, hasCameraPermission) {
        if (!isArActive || sceneView == null || !hasCameraPermission) return@LaunchedEffect
        modelError = null
        isModelLoading = false
        destroyModelNode()

        if (selectedVariantUrl.isBlank()) return@LaunchedEffect
        isModelLoading = true
        try {
            Log.i(AR_LOG_TAG, "load: start url=${redactUrl(selectedVariantUrl)}")
            val buffer = fetchGlbBuffer(context, selectedVariantUrl)
            if (buffer == null) {
                Log.e(AR_LOG_TAG, "load: FAILED - fetchGlbBuffer returned null (see prior fetch: line)")
                modelError = "Unable to load this property model."
            } else {
                Log.i(AR_LOG_TAG, "load: buffer ok bytes=${buffer.capacity()}, calling createModelInstance")
                val instance = modelLoader.createModelInstance(buffer)
                Log.i(AR_LOG_TAG, "load: createModelInstance returned, building ModelNode")
                val halfExtent = instance.asset.boundingBox.halfExtent
                val lifeSize = lifeSizeMeters(maxOf(halfExtent[0], halfExtent[1], halfExtent[2]))
                modelLifeSizeMeters = lifeSize
                // QA #15: keep the scale RATIO of the view being left, so a floor is drawn exactly as
                // it stands inside the whole house and switching back returns the same size. A no-op
                // on the first load of a property, and whenever either life size is unknown.
                val carriedMeters = carryScaleAcrossViewSwitch(
                    scaleModelMeters = modelSizeMeters,
                    leaving = lastMeasuredLifeSize,
                    arrivingPropertyId = selectedPropertyId,
                    arrivingLifeSizeMeters = lifeSize
                )
                modelSizeMeters = carriedMeters
                // Fixes the slider's range for this view. Written beside the size, in the same
                // snapshot, so the value is never outside the range it is drawn against.
                carriedSizeMeters = carriedMeters
                if (lifeSize != null) lastMeasuredLifeSize = MeasuredLifeSize(selectedPropertyId, lifeSize)
                // Computed here rather than read from `effectiveModelSizeMeters`, which still holds
                // the previous model's life size until the next composition. This only sizes the
                // node at birth; the scale effect below stays the one place that rescales it (C34).
                val scaleInMeters = resolveArModelSizeMeters(
                    carriedMeters,
                    arSliderScaleProfile(propertyScaleProfile, carriedMeters),
                    lifeSize,
                    isLifeSize
                )
                Log.i(AR_LOG_TAG, "load: lifeSize=$lifeSize lifeSizeOn=$isLifeSize scaleModel=$carriedMeters renderAt=$scaleInMeters")
                val node = ModelNode(
                    modelInstance = instance,
                    scaleToUnits = scaleInMeters
                )
                // Prefer texture readability over "realistic" shadowing.
                node.isShadowCaster = false
                node.isShadowReceiver = false
                // Seed with the customer's current rotation so a freshly loaded variant does not
                // snap back to 0 degrees when they switch floors mid-session.
                node.rotation = Rotation(y = modelRotationDeg)
                alignModelToPlane(node, modelRotationDeg, lifeSizeFocus)
                modelNode = node
                placementNode?.let { anchorNode ->
                    node.parent = anchorNode
                    sceneNodes = listOf(anchorNode)
                    startBuildUp(node)
                }
            }
        } catch (cancellation: CancellationException) {
            // B36: a cancelled LaunchedEffect is ordinary Compose lifecycle, not a load
            // failure. The catch below used to swallow it and stamp its internal message
            // ("The coroutine scope left the composition") over an already-loaded model.
            // CancellationException must always be rethrown.
            throw cancellation
        } catch (ex: Exception) {
            // B36: this used to discard `ex` entirely, so an instantiation failure and a
            // fetch failure were indistinguishable both to the user and in logcat.
            Log.e(AR_LOG_TAG, "load: FAILED - exception during model instantiation", ex)
            modelError = ex.localizedMessage ?: "Unable to load this property model."
        } finally {
            // Must run on cancellation too, or a cancelled run leaves the spinner stuck:
            // the next run early-returns before it reaches its own reset.
            isModelLoading = false
        }
    }

    // C34 folds rotation into this effect rather than adding a second one, because scale,
    // rotation and the plane offset are one calculation: `alignModelToPlane` reads the node's
    // scale and needs the rotation, so two effects racing over the same node would leave the
    // model's position derived from a stale value of whichever ran first.
    LaunchedEffect(lifeSizeFloorY) { Log.i(AR_LOG_TAG, "seat: view=$selectedVariantKey lifeSizeFloorY=$lifeSizeFloorY") }
    LaunchedEffect(modelNode, effectiveModelSizeMeters, modelRotationDeg, buildUpRiseY, lifeSizeFocus, lifeSizeFloorY) {
        modelNode?.let { node ->
            node.scaleToUnitCube(effectiveModelSizeMeters)
            // The build-up's whole-model rise. `alignModelToPlane` seats the base at
            // `-bottomY * s.y`, so scaling Y here grows the house from the floor, not its pivot.
            if (buildUpRiseY < 1f) node.scale = node.scale.copy(y = node.scale.y * buildUpRiseY)
            node.rotation = Rotation(y = modelRotationDeg)
            alignModelToPlane(node, modelRotationDeg, lifeSizeFocus, lifeSizeFloorY)
        }
    }

    // Plan 2026-09-27 (M6): plays the build-up frame by frame. `finally` runs on completion AND on
    // cancellation (a skip, a view-mode switch, leaving AR), so a house is never left half-built --
    // and it only touches the node if it is still the live one, because a switch destroys the old
    // node first. No `catch`: cancellation must propagate (B36).
    LaunchedEffect(buildUp) {
        val active = buildUp ?: return@LaunchedEffect
        val node = active.node
        try {
            val start = withFrameNanos { it }
            while (true) {
                val elapsedMs = (withFrameNanos { it } - start) / 1_000_000L
                if (elapsedMs >= active.plan.durationMs) break
                when (val plan = active.plan) {
                    is BuildUpPlan.Bands -> {
                        val shown = visibleAt(plan, elapsedMs)
                        node.renderableNodes.forEachIndexed { i, r ->
                            val visible = i in shown
                            if (r.isVisible != visible) r.isVisible = visible
                        }
                    }
                    is BuildUpPlan.RiseWhole -> buildUpRiseY = riseFraction(plan, elapsedMs)
                    is BuildUpPlan.Instant -> break
                }
            }
            Log.i(AR_LOG_TAG, "buildup: done")
        } finally {
            if (isScreenAlive.get() && modelNode === node) {
                runCatching { node.renderableNodes.forEach { it.isVisible = true } }
            }
            buildUpRiseY = 1f
            if (buildUp === active) buildUp = null
        }
    }

    LaunchedEffect(
        modelNode,
        placementNode,
        replayPropertyModel,
        replayLayoutDocument,
        replayUnresolvedFrame,
        replayCatalogItems,
        selectedVariantKey,
        refreshToken,
        buildUp
    ) {
        destroyReplayFurnitureNodes()
        // Furniture is parented to the property node, so mid-build it would float in empty storeys:
        // it appears once the building is complete (this effect re-runs when `buildUp` clears).
        if (buildUp != null) return@LaunchedEffect

        val propertyNode = modelNode ?: return@LaunchedEffect
        placementNode ?: return@LaunchedEffect
        val propertyModel = replayPropertyModel ?: return@LaunchedEffect
        val layout = replayLayoutDocument ?: return@LaunchedEffect
        if (replayCatalogItems.isEmpty()) return@LaunchedEffect

        val floorMap = propertyModel.floors.associateBy { it.floorId }
        val floorLayouts = layout.floors.associateBy(FloorLayoutDocument::floorId)
        // B35: count what cannot be resolved instead of silently dropping it. planArReplay is
        // unit-tested against summarizeInteriorLayout so the two never disagree on item count.
        // B82: that includes placements held back for an unresolved frame -- by the conversion on
        // load, or below by a floor the whole view cannot align. Tallied apart for the log.
        var heldBackForFrame = countUnresolvedFramePlacementsInView(replayUnresolvedFrame, selectedVariantKey)
        var unresolvedCount = heldBackForFrame

        // B82: the bounds of a GLB, for the whole view's floor -> whole frame offset. Read from the
        // JSON chunk only, through AR's own model cache (the same files the floor views render).
        suspend fun frameInfoFor(url: String): GlbFrameInfo? {
            if (url.isBlank()) return null
            replayFrameInfoCache[url]?.let { return it }
            val info = fetchGlbBuffer(context, url)?.let { buffer -> readGlbFrameInfo(buffer) }
            if (info != null) replayFrameInfoCache[url] = info
            return info
        }
        val replayPlacements = when {
            selectedVariantKey.startsWith("floor_") -> {
                // B67 (2026-09-03): Bench reports the interior view shows no furniture, and this
                // early return is why nobody could say why. `floorMap` is keyed by the EDITOR
                // SPEC's floor ids while the variant key comes from the property's `arModels`
                // map -- two different sources with nothing keeping them in step. When they
                // disagree, every placement disappears with no log, no `replayNotice` and no
                // customer-facing message: the "collapse a failure into nothing" shape this
                // project has already paid for three times. Report it either way.
                val floor = floorMap[selectedVariantKey]
                if (floor == null) {
                    Log.w(
                        AR_LOG_TAG,
                        "replay: variant '$selectedVariantKey' has no matching floor in the " +
                            "property model (model has ${floorMap.keys}); nothing replayed"
                    )
                    return@LaunchedEffect
                }
                val floorPlacements = floorLayouts[selectedVariantKey]?.placements.orEmpty()
                Log.i(
                    AR_LOG_TAG,
                    "replay: variant '$selectedVariantKey' matched floor '${floor.floorId}', " +
                        "layout has ${floorPlacements.size} placement(s) " +
                        "(layout floors: ${floorLayouts.keys})"
                )
                val plan = planArReplay(
                    placements = floorPlacements,
                    catalogItems = replayCatalogItems
                )
                unresolvedCount += plan.unresolvedCount
                plan.resolved.map {
                    ArFurnitureReplayPlacement(placement = it.placement, floor = floor, catalogItem = it.catalogItem)
                }
            }

            else -> {
                propertyModel.floors.flatMap { floor ->
                    val plan = planArReplay(
                        placements = floorLayouts[floor.floorId]?.placements.orEmpty(),
                        catalogItems = replayCatalogItems
                    )
                    unresolvedCount += plan.unresolvedCount
                    if (plan.resolved.isEmpty()) return@flatMap emptyList()

                    // B82: never `floor.elevationMeters` for a generated model -- its floor files
                    // already carry their storey height. The offset between the two files'
                    // frames, or nothing: a floor that cannot be aligned is counted, not guessed.
                    val convention = propertyModel.floorFrameConvention
                    val frameOffset = if (wholeViewNeedsGlbBounds(floor, convention)) {
                        resolveWholeViewFrameOffset(
                            floor = floor,
                            convention = convention,
                            floorFrame = frameInfoFor(floor.editorModelUri),
                            wholeFrame = frameInfoFor(selectedVariantUrl)
                        )
                    } else {
                        resolveWholeViewFrameOffset(floor, convention, floorFrame = null, wholeFrame = null)
                    }
                    if (frameOffset == null) {
                        Log.w(
                            AR_LOG_TAG,
                            "replay: floor '${floor.floorId}' cannot be aligned to the whole model " +
                                "(bounds unreadable or footprints disagree); ${plan.resolved.size} " +
                                "placement(s) held back (unresolved frame) from the whole view"
                        )
                        heldBackForFrame += plan.resolved.size
                        unresolvedCount += plan.resolved.size
                        return@flatMap emptyList()
                    }
                    plan.resolved.map {
                        ArFurnitureReplayPlacement(
                            placement = it.placement,
                            floor = floor,
                            catalogItem = it.catalogItem,
                            frameOffset = frameOffset
                        )
                    }
                }
            }
        }

        // Capture the total before the render loop: load failures below are a subset of
        // replayPlacements, so adding them to its size afterwards would double-count.
        val totalPlacements = replayPlacements.size + unresolvedCount

        // B67 diagnostic. Distinguishes "the layout had nothing for this view" from "the models
        // were fetched but you cannot see them", which a screenshot alone cannot separate.
        Log.i(
            AR_LOG_TAG,
            "replay: variant='$selectedVariantKey' toRender=${replayPlacements.size} " +
                "unresolved=$unresolvedCount total=$totalPlacements"
        )

        replayPlacements.forEach { replayPlacement ->
            val modelUri = replayPlacement.catalogItem.modelUri
            val buffer = fetchGlbBuffer(context, modelUri)
            if (buffer == null) {
                unresolvedCount++
                return@forEach
            }
            val instance = runCatching { modelLoader.createModelInstance(buffer) }.getOrNull()
            if (instance == null) {
                Log.w(AR_LOG_TAG, "replay: could not instantiate ${redactUrl(modelUri)}")
                unresolvedCount++
                return@forEach
            }
            // B82: the model's own box, so its BASE is seated on the saved height as Unity seats it,
            // not its pivot.
            val box = instance.asset.boundingBox
            val furnitureBox = FurnitureModelBox(
                centerY = box.center[1],
                halfExtentY = box.halfExtent[1],
                maxHalfExtent = maxOf(box.halfExtent[0], box.halfExtent[1], box.halfExtent[2])
            )
            // Q15: the Unity -> Filament conversion lives in util/ArReplay.kt so it is unit-tested.
            val arTransform = resolveArPlacementTransform(
                localTransform = replayPlacement.placement.localTransform,
                catalogItem = replayPlacement.catalogItem,
                frameOffset = replayPlacement.frameOffset,
                planeEpsilonMeters = MODEL_PLANE_EPSILON_METERS,
                furnitureBox = furnitureBox
            )
            val offset = replayPlacement.frameOffset
            Log.i(
                AR_LOG_TAG,
                "replay: p=${replayPlacement.placement.placementId.take(8)} floor=${replayPlacement.floor.floorId} " +
                    "yFile=${replayPlacement.placement.localTransform.position.y} " +
                    "t=(${offset.x},${offset.y},${offset.z}) bottomY=${arTransform.bottomY} " +
                    "pivotY=${arTransform.position.y} scale=${arTransform.scale}"
            )
            // B82: no `centerOrigin` -- it only offset the node's position, which the assignment
            // below then overwrote, so it never did anything. No `scaleToUnits` either: the GLB is
            // in metres, and stretching it to the catalog's guessed size is what made AR furniture
            // bigger than the editor's (see resolveArPlacementTransform).
            val node = ModelNode(modelInstance = instance).apply {
                isShadowCaster = false
                isShadowReceiver = false
                scale = Scale(arTransform.scale)
                rotation = Rotation(y = arTransform.rotationYDeg)
            }

            node.parent = propertyNode
            node.position = Position(
                x = arTransform.position.x,
                y = arTransform.position.y,
                z = arTransform.position.z
            )
            replayFurnitureNodes += node
        }

        replayNotice = when (unresolvedCount) {
            0 -> null
            1 -> "1 furniture item couldn't be shown here. It's still saved in your design."
            else -> "$unresolvedCount furniture items couldn't be shown here. They're still saved in your design."
        }
        if (unresolvedCount > 0) {
            Log.w(
                AR_LOG_TAG,
                "replay: $unresolvedCount of $totalPlacements placements not shown, " +
                    "$heldBackForFrame of them held back (unresolved frame)"
            )
        }
    }

    Box(modifier = Modifier.fillMaxSize()) {
        if (isArActive) {
            if (hasCameraPermission) {
                ARScene(
                    modifier = Modifier.fillMaxSize(),
                    engine = engine,
                    modelLoader = modelLoader,
                    materialLoader = materialLoader,
                    cameraStream = cameraStream,
                    environment = arEnvironment,
                     planeRenderer = true,
                     sessionConfiguration = { _, config ->
                        // B74: light estimation was DISABLED on 2026-02-10 with the note that it
                        // washed textures out. That washout was real, but it was NOT light
                        // estimation -- B68 root-caused it on 2026-09-01 as spec-gloss GLBs falling
                        // back to metallicFactor 0.5, and fixed it at ingest. So this workaround
                        // predates the actual fix by seven months and was suppressing all real-world
                        // lighting for a reason that no longer holds.
                        // Every live property model now reads metallicFactor 0 (verified across all
                        // 22 on 2026-09-09), and none carries normal/AO/roughness maps -- so
                        // directional light and shadows are the only surface variation available.
                        // If washout ever returns, check the model materials FIRST; do not re-disable
                        // this without confirming metallicFactor is still 0 on the offending model.
                        config.lightEstimationMode = Config.LightEstimationMode.ENVIRONMENTAL_HDR
                        config.depthMode = Config.DepthMode.DISABLED
                     },
                     childNodes = sceneNodes,
                     // Fires on the new, still-PAUSED session -- the only point where ARCore will
                     // accept a playback dataset. See applyArDatasetMode().
                     onSessionCreated = { session ->
                         arDatasetBadge =
                             applyArDatasetMode(context, session, cameraStream.cameraTextureIds)
                     },
                     onSessionFailed = { ex ->
                         sessionError = ex.localizedMessage ?: "AR session failed to start."
                     },
                    onSessionResumed = { sessionError = null },
                    onSessionUpdated = { session, _ ->
                        val hasPlane = session.getAllTrackables(Plane::class.java)
                            .any { it.trackingState == TrackingState.TRACKING }
                        if (hasPlane != isSurfaceDetected) {
                            isSurfaceDetected = hasPlane
                        }
                    },
                    onTouchEvent = { event, _ ->
                        // C34: the lock's whole purpose. An untouched placement used to be one
                        // stray finger away from being destroyed -- a tap re-anchored the model,
                        // a drag slid it, and the on-screen copy actively invited the tap
                        // ("Tap another surface to reposition.").
                        //
                        // The lock consumes the WHOLE gesture stream, and returning `true` is the
                        // load-bearing part -- `false` is what let a drag slide the property.
                        //
                        // `SceneView.onTouchEvent` reads:
                        //     if (onTouchEvent?.invoke(...) != true &&
                        //         hitResult?.node?.onTouchEvent(...) != true) {
                        //         gestureDetector?.onTouchEvent(...); cameraGestureDetector?...
                        //     }
                        // so anything short of `true` hands the event to the NODE's own touch
                        // handling, and `Node.onMove` walks up the parent chain
                        // (`parent?.onMove(...)`) until something is position-editable -- the
                        // AnchorNode the model hangs from. Guarding only the re-anchor branch and
                        // returning `false` therefore blocked the tap and left the drag wide open,
                        // which is exactly what Bench hit: finger down on the property, slide, and
                        // it follows.
                        //
                        // It must consume from ACTION_DOWN, not just ACTION_UP: let DOWN through
                        // and the drag has already begun before the first MOVE arrives.
                        //
                        // This is NOT the "general input freeze" the design note warned against.
                        // Rotation, view mode, size and the lock toggle are Compose overlay
                        // controls drawn ABOVE the scene and handle their own touches, so they all
                        // stay live -- the only thing frozen is scene-gesture input, which is the
                        // only thing that can move the property.
                        if (isPlacementLocked) {
                            if (event.action == MotionEvent.ACTION_DOWN) {
                                Log.i(AR_LOG_TAG, "touch: blocked by lock")
                            }
                            return@ARScene true
                        }
                        // Plan 2026-09-27 (M6): during the build-up a tap finishes it and does
                        // nothing else. Consumed from ACTION_DOWN for the lock's reason above --
                        // letting DOWN through would start a drag of the house.
                        // Decided once per gesture, on ACTION_DOWN: a tap that starts during the
                        // build is swallowed to its end even if the build finishes before the
                        // finger lifts (final review) -- otherwise that ACTION_UP re-anchored.
                        if (event.action == MotionEvent.ACTION_DOWN) {
                            swallowBuildUpGesture.set(buildUp != null)
                        }
                        if (swallowBuildUpGesture.get()) {
                            if (event.action == MotionEvent.ACTION_UP && buildUp != null) {
                                Log.i(AR_LOG_TAG, "buildup: skipped")
                                buildUp = null
                            }
                            if (event.action == MotionEvent.ACTION_UP || event.action == MotionEvent.ACTION_CANCEL) {
                                swallowBuildUpGesture.set(false)
                            }
                            return@ARScene true
                        }
                        val view = sceneView ?: return@ARScene false
                        if (event.action == MotionEvent.ACTION_UP && modelNode != null) {
                            val hitResult = view.hitTestAR(
                                xPx = event.x,
                                yPx = event.y,
                                planeTypes = setOf(Plane.Type.HORIZONTAL_UPWARD_FACING)
                            )
                            if (hitResult != null) {
                                val isFirstPlacement = placementNode == null
                                val anchor = hitResult.createAnchor()
                                val anchorNode = AnchorNode(engine, anchor)
                                modelNode?.parent = anchorNode
                                placementNode?.detachAnchor()
                                placementNode = anchorNode
                                sceneNodes = listOf(anchorNode)
                                Log.i(AR_LOG_TAG, "tap: re-anchored")
                                if (isFirstPlacement) modelNode?.let { startBuildUp(it) }
                                return@ARScene true
                            }
                            Log.i(AR_LOG_TAG, "tap: no plane hit, model not moved")
                        }
                        false
                     },
                     onViewCreated = {
                         sceneView = this
                        // Paired with ENVIRONMENTAL_HDR above (B74). The static neutral IBL stays
                        // as the fallback environment; the estimator modulates on top of it, so a
                        // device that cannot estimate still renders exactly as it did before.
                         lightEstimator?.isEnabled = true
                     }
                 )
             } else {
                // The fixed black/white in this screen is deliberate and was
                // left alone by the theme-token sweep.
                //
                // This is overlay chrome sitting on a live camera feed, not on
                // an app surface. It has to stay legible over whatever the
                // camera happens to see, so the scrims are black at a fixed
                // alpha and the text on them is white. Swapping in
                // `surface`/`onSurface` would flip the scrim to white in light
                // mode and make the overlay unreadable outdoors.
                Box(
                    modifier = Modifier
                        .fillMaxSize()
                        .background(Color.Black),
                    contentAlignment = Alignment.Center
                ) {
                    Column(horizontalAlignment = Alignment.CenterHorizontally) {
                        Text(
                            text = "Camera access is required for Property AR.",
                            color = Color.White,
                            style = MaterialTheme.typography.bodyMedium
                        )
                        Spacer(modifier = Modifier.height(12.dp))
                        PrimaryButton(
                            text = "Grant Camera Access",
                            onClick = {
                                permissionLauncher.launch(Manifest.permission.CAMERA)
                            }
                        )
                    }
                }
            }

            Box(
                modifier = Modifier
                    .fillMaxWidth()
                    .height(132.dp)
                    .align(Alignment.TopCenter)
                    .background(
                        brush = Brush.verticalGradient(
                            colors = listOf(
                                Color.Black.copy(alpha = 0.52f),
                                Color.Transparent
                            )
                        )
                    )
            )

            Box(
                modifier = Modifier
                    .fillMaxWidth()
                    .height(220.dp)
                    .align(Alignment.BottomCenter)
                    .background(
                        brush = Brush.verticalGradient(
                            colors = listOf(
                                Color.Transparent,
                                Color.Black.copy(alpha = 0.62f)
                            )
                        )
                    )
            )

            if (placementNode == null) {
                ArScanningIndicator(
                    isSurfaceDetected = isSurfaceDetected,
                    modifier = Modifier.align(Alignment.Center)
                )
            }

            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .align(Alignment.TopCenter)
                    .statusBarsPadding()
                    .padding(horizontal = 16.dp, vertical = 12.dp)
            ) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    IconButton(
                        onClick = {
                            clearPlacement()
                            onBack()
                        }
                    ) {
                        Icon(
                            imageVector = Icons.Outlined.ChevronLeft,
                            contentDescription = "Back",
                            tint = Color.White
                        )
                    }
                    Text(
                        text = "${selectedProperty?.name ?: "Property"} (AR)",
                        color = Color.White,
                        style = MaterialTheme.typography.titleMedium,
                        fontWeight = FontWeight.SemiBold,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                        modifier = Modifier.weight(1f)
                    )
                    if (buildUp != null) {
                        TextButton(
                            onClick = {
                                Log.i(AR_LOG_TAG, "buildup: skipped")
                                buildUp = null
                            },
                            modifier = Modifier
                                .background(Color.Black.copy(alpha = 0.6f))
                                .semantics { contentDescription = "Skip build animation" }, shape = RectangleShape
                        ) {
                            Text(text = "Skip", color = Color.White, fontWeight = FontWeight.SemiBold)
                        }
                    }
                    // AR record/replay (debug builds): says plainly that this session is being
                    // recorded, or is a replay rather than the live camera.
                    arDatasetBadge?.let { badge ->
                        Text(
                            text = badge,
                            color = Color.White,
                            style = MaterialTheme.typography.labelMedium,
                            fontWeight = FontWeight.SemiBold,
                            modifier = Modifier
                                .background(if (badge == "REC") Color(0xFFDC2626) else Color.Black.copy(alpha = 0.6f))
                                .padding(horizontal = 8.dp, vertical = 4.dp)
                        )
                    }
                }
            }

            Column(
                modifier = Modifier
                    .align(Alignment.BottomCenter)
                    .padding(horizontal = 16.dp, vertical = 20.dp)
                    .navigationBarsPadding(),
                verticalArrangement = Arrangement.spacedBy(16.dp)
            ) {
                if (placementNode == null) {
                    ArScanningInstructionCard(isSurfaceDetected = isSurfaceDetected)
                }

                if (showInteractionControls) {
                    if (areControlsMinimized) {
                        val viewSummary = if (arVariantOptions.size > 1) {
                            "View Mode: $selectedViewModeLabel"
                        } else null
                        val sizeSummary = if (isModelPlaced) {
                            "Size: ${formatModelSize(effectiveModelSizeMeters)}" +
                                modelScaleRatio?.let { " ($it)" }.orEmpty()
                        } else null
                        val summary = listOfNotNull(viewSummary, sizeSummary).joinToString("  ")

                        PhilviewCard(
                            modifier = Modifier.align(Alignment.End),
                            backgroundColor = Color.Black.copy(alpha = 0.58f)
                        ) {
                            Row(
                                modifier = Modifier.padding(horizontal = 12.dp, vertical = 8.dp),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(8.dp)
                            ) {
                                if (summary.isNotBlank()) {
                                    Text(
                                        text = summary,
                                        color = PhilviewWhite.copy(alpha = 0.85f),
                                        style = MaterialTheme.typography.bodySmall,
                                        maxLines = 1,
                                        overflow = TextOverflow.Ellipsis
                                    )
                                } else {
                                    Text(
                                        text = "Controls",
                                        color = PhilviewWhite.copy(alpha = 0.85f),
                                        style = MaterialTheme.typography.bodySmall
                                    )
                                }
                                IconButton(onClick = { areControlsMinimized = false }) {
                                    Icon(
                                        imageVector = Icons.Outlined.ExpandLess,
                                        contentDescription = "Expand controls",
                                        tint = PhilviewWhite
                                    )
                                }
                            }
                        }
                    } else {
                        PhilviewCard(backgroundColor = Color.Black.copy(alpha = 0.62f)) {
                            Column(modifier = Modifier.padding(16.dp)) {
                                val showViewControls = arVariantOptions.size > 1
                                val showSizeControls = isModelPlaced

                                Row(
                                    modifier = Modifier.fillMaxWidth(),
                                    verticalAlignment = Alignment.CenterVertically
                                ) {
                                    Text(
                                        text = "Controls",
                                        color = PhilviewWhite,
                                        style = MaterialTheme.typography.titleSmall,
                                        fontWeight = FontWeight.SemiBold
                                    )
                                    Spacer(modifier = Modifier.weight(1f))
                                    IconButton(onClick = { areControlsMinimized = true }) {
                                        Icon(
                                            imageVector = Icons.Outlined.ExpandMore,
                                            contentDescription = "Minimize controls",
                                            tint = PhilviewWhite
                                        )
                                    }
                                }

                                if (showViewControls) {
                                    Spacer(modifier = Modifier.height(12.dp))
                                    Text(
                                        text = "View Mode",
                                        color = PhilviewWhite.copy(alpha = 0.9f),
                                        style = MaterialTheme.typography.labelLarge,
                                        fontWeight = FontWeight.Medium
                                    )
                                    Spacer(modifier = Modifier.height(8.dp))
                                    LazyRow(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                                        items(arVariantOptions, key = { it.key }) { option ->
                                            ArVariantChip(
                                                label = formatViewModeLabel(option.key, option.label),
                                                selected = option.key == selectedVariantKey,
                                                enabled = !isModelLoading,
                                                onClick = { selectedVariantKey = option.key }
                                            )
                                        }
                                    }
                                }

                                if (showSizeControls) {
                                    if (showViewControls) {
                                        Spacer(modifier = Modifier.height(18.dp))
                                    }
                                    Row(
                                        modifier = Modifier.fillMaxWidth(),
                                        verticalAlignment = Alignment.CenterVertically
                                    ) {
                                        Text(
                                            text = "Model Size",
                                            color = PhilviewWhite.copy(alpha = 0.9f),
                                            style = MaterialTheme.typography.labelLarge,
                                            fontWeight = FontWeight.Medium
                                        )
                                        Spacer(modifier = Modifier.weight(1f))
                                        Text(
                                            text = formatModelSize(effectiveModelSizeMeters) +
                                                modelScaleRatio?.let { " · $it" }.orEmpty(),
                                            color = PhilviewBlue,
                                            style = MaterialTheme.typography.bodyMedium,
                                            fontWeight = FontWeight.Medium
                                        )
                                    }
                                    Spacer(modifier = Modifier.height(10.dp))
                                    // A choice between two modes, drawn like the view-mode chips above.
                                    Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                                        ArVariantChip(
                                            label = "Scale model",
                                            selected = !isLifeSize,
                                            enabled = true,
                                            onClick = { isLifeSize = false }
                                        )
                                        ArVariantChip(
                                            label = "Life size",
                                            selected = isLifeSize,
                                            enabled = modelLifeSizeMeters != null,
                                            onClick = { isLifeSize = true }
                                        )
                                    }
                                    Spacer(modifier = Modifier.height(10.dp))
                                    if (isLifeSize) {
                                        Text(
                                            text = "Shown 1:1 — furniture matches the editor.",
                                            color = PhilviewWhite.copy(alpha = 0.7f),
                                            style = MaterialTheme.typography.bodySmall
                                        )
                                    } else {
                                    Row(
                                        modifier = Modifier.fillMaxWidth(),
                                        verticalAlignment = Alignment.CenterVertically,
                                        horizontalArrangement = Arrangement.spacedBy(12.dp)
                                    ) {
                                        Text(
                                            text = "Small",
                                            color = PhilviewWhite.copy(alpha = 0.7f),
                                            style = MaterialTheme.typography.bodySmall
                                        )
                                        Slider(
                                            value = effectiveModelSizeMeters,
                                            onValueChange = { newScale ->
                                                val clamped = newScale.coerceIn(minModelSizeMeters, maxModelSizeMeters)
                                                modelSizeMeters = clamped
                                            },
                                            valueRange = minModelSizeMeters..maxModelSizeMeters,
                                            modifier = Modifier.weight(1f),
                                            colors = SliderDefaults.colors(
                                                thumbColor = PhilviewBlue,
                                                activeTrackColor = PhilviewBlue,
                                                inactiveTrackColor = PhilviewWhite.copy(alpha = 0.3f)
                                            )
                                        )
                                        Text(
                                            text = "Large",
                                            color = PhilviewWhite.copy(alpha = 0.7f),
                                            style = MaterialTheme.typography.bodySmall
                                        )
                                    }
                                    Text(
                                        text = "Range: ${formatModelSize(minModelSizeMeters)} - ${formatModelSize(maxModelSizeMeters)}",
                                        color = PhilviewWhite.copy(alpha = 0.5f),
                                        style = MaterialTheme.typography.labelSmall
                                    )
                                    }
                                }

                                // C34. Only meaningful once something is actually placed -- before
                                // that there is nothing to rotate and nothing to lock.
                                if (placementNode != null) {
                                    Spacer(modifier = Modifier.height(18.dp))
                                    Text(
                                        text = "Placement",
                                        color = PhilviewWhite.copy(alpha = 0.9f),
                                        style = MaterialTheme.typography.labelLarge,
                                        fontWeight = FontWeight.Medium
                                    )
                                    Spacer(modifier = Modifier.height(8.dp))
                                    Row(
                                        modifier = Modifier.fillMaxWidth(),
                                        verticalAlignment = Alignment.CenterVertically,
                                        horizontalArrangement = Arrangement.spacedBy(10.dp)
                                    ) {
                                        // AutoMirrored is the non-deprecated variant and flips in
                                        // RTL. Worth knowing rather than assuming: a rotation
                                        // DIRECTION does not actually reverse in RTL, so if this app
                                        // ever ships an RTL locale, check these against their
                                        // "clockwise"/"counter-clockwise" labels before trusting them.
                                        ArRotateButton(
                                            icon = Icons.AutoMirrored.Outlined.RotateLeft,
                                            // Spelt out rather than "Rotate left": the label is read
                                            // aloud with no picture to disambiguate it.
                                            description = "Rotate property counter-clockwise",
                                            onClick = {
                                                modelRotationDeg = normalizeRotationDegrees(
                                                    modelRotationDeg - AR_ROTATION_STEP_DEGREES
                                                )
                                            }
                                        )
                                        ArRotateButton(
                                            icon = Icons.AutoMirrored.Outlined.RotateRight,
                                            description = "Rotate property clockwise",
                                            onClick = {
                                                modelRotationDeg = normalizeRotationDegrees(
                                                    modelRotationDeg + AR_ROTATION_STEP_DEGREES
                                                )
                                            }
                                        )
                                        Spacer(modifier = Modifier.weight(1f))
                                        Text(
                                            text = "${modelRotationDeg.roundToInt()}°",
                                            color = PhilviewWhite.copy(alpha = 0.7f),
                                            style = MaterialTheme.typography.bodySmall
                                        )
                                    }
                                    Spacer(modifier = Modifier.height(10.dp))
                                    // The LABEL changes, not just the tint. A control that only
                                    // changes colour reads as inert, which is what provokes the
                                    // repeat-tapping B41 documents -- and here the two states have
                                    // opposite consequences, so they must not look alike.
                                    OutlineButton(
                                        text = if (isPlacementLocked) {
                                            "Unlock position"
                                        } else {
                                            "Lock position"
                                        },
                                        modifier = Modifier.fillMaxWidth(),
                                        onClick = { isPlacementLocked = !isPlacementLocked },
                                        contentColor = if (isPlacementLocked) {
                                            PhilviewBlue
                                        } else {
                                            PhilviewWhite
                                        }
                                    )
                                    Text(
                                        text = if (isPlacementLocked) {
                                            "Locked. Tapping the floor won't move the property; rotation still works."
                                        } else {
                                            "Tap another surface to reposition."
                                        },
                                        color = PhilviewWhite.copy(alpha = 0.5f),
                                        style = MaterialTheme.typography.labelSmall,
                                        modifier = Modifier.padding(top = 6.dp)
                                    )
                                }
                            }
                        }
                    }
                }

                PropertyArInfoCard(
                    property = selectedProperty,
                    isPlaced = placementNode != null,
                    isPlacementLocked = isPlacementLocked
                )

                // Same gate as the other two entry points (B59). In an active session a model is
                // placed, so this is a no-op today -- it is here so the three sites cannot drift
                // apart again, which is how one of them ended up with no check at all.
                if (selectedPropertyId.isNotBlank() && selectedProperty?.hasEditorEntry() == true) {
                    OutlineButton(
                        text = "Open 3D Editor",
                        modifier = Modifier.align(Alignment.End),
                        onClick = { openFurnitureEditor() },
                        contentColor = PhilviewWhite
                    )
                }

                if (selectedPropertyId.isNotBlank() && replayLayoutDocument != null) {
                    OutlineButton(
                        text = "Submit for Review",
                        modifier = Modifier.align(Alignment.End),
                        onClick = { showSubmitConfirmDialog = true },
                        enabled = !isSubmittingInterior,
                        contentColor = PhilviewWhite
                    )
                }

                if (showSubmitConfirmDialog) {
                    AlertDialog(
                        onDismissRequest = { showSubmitConfirmDialog = false },
                        title = { Text("Submit for Review") },
                        text = { Text("Submit this design for the Director to review and approve?") },
                        confirmButton = {
                            TextButton(onClick = {
                                showSubmitConfirmDialog = false
                                val layout = replayLayoutDocument
                                val property = selectedProperty
                                if (layout != null && property != null) {
                                    isSubmittingInterior = true
                                    val floorNames = replayPropertyModel?.floors
                                        ?.associate { it.floorId to it.floorName }
                                        .orEmpty()
                                    val summary = summarizeInteriorLayout(layout, floorNames, replayCatalogItems)
                                    // Read BEFORE the write: the local write flips the listener to Pending at once.
                                    val notifyDirectors = shouldNotifyDirectorsOfInteriorSubmit(interiorStatusByProperty[property.id])
                                    FirestoreRepository.submitInteriorForReview(user, property, summary)
                                        .addOnSuccessListener {
                                            isSubmittingInterior = false
                                            submitInteriorMessage = "Submitted for Director review."
                                            if (notifyDirectors) {
                                                coroutineScope.launch {
                                                    notifyDirectorOfInteriorRequest(
                                                        context,
                                                        property.name,
                                                        interiorRequestDocId(user.id, property.id)
                                                    )
                                                }
                                            }
                                        }
                                        .addOnFailureListener {
                                            isSubmittingInterior = false
                                            submitInteriorMessage = "Unable to submit for review."
                                        }
                                }
                            }, shape = RectangleShape) { Text("Submit") }
                        },
                        dismissButton = {
                            TextButton(onClick = { showSubmitConfirmDialog = false }, shape = RectangleShape) { Text("Cancel") }
                        }
                    )
                }

                LaunchedEffect(submitInteriorMessage) {
                    submitInteriorMessage?.let { message ->
                        Toast.makeText(context, message, Toast.LENGTH_SHORT).show()
                        submitInteriorMessage = null
                    }
                }

                if (!sessionError.isNullOrBlank()) {
                    Text(
                        text = sessionError.orEmpty(),
                        color = Color(0xFFFFCDD2),
                        style = MaterialTheme.typography.bodySmall
                    )
                }

                if (!modelError.isNullOrBlank()) {
                    Text(
                        text = modelError.orEmpty(),
                        color = Color(0xFFFFCDD2),
                        style = MaterialTheme.typography.bodySmall
                    )
                }

                if (!replayNotice.isNullOrBlank()) {
                    Text(
                        text = replayNotice.orEmpty(),
                        color = Color(0xFFFFE0B2),
                        style = MaterialTheme.typography.bodySmall
                    )
                }
            }

            if (isModelLoading) {
                Box(modifier = Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                    Column(horizontalAlignment = Alignment.CenterHorizontally) {
                        CircularProgressIndicator(color = PhilviewBlue)
                        Spacer(modifier = Modifier.height(8.dp))
                        Text(
                            text = if (selectedVariantLabel.isNotBlank()) {
                                "Loading ${selectedVariantLabel}..."
                            } else {
                                "Loading model..."
                            },
                            color = Color.White,
                            style = MaterialTheme.typography.bodyMedium
                        )
                    }
                }
            }
        } else if (showDirectLaunchPlaceholder) {
            Box(
                modifier = Modifier
                    .fillMaxSize()
                    .background(
                        Brush.verticalGradient(
                            listOf(
                                Color(0xFF07111E),
                                Color(0xFF0A1F3A)
                            )
                        )
                    )
                    .statusBarsPadding()
                    .navigationBarsPadding()
                    .padding(horizontal = 24.dp, vertical = 32.dp),
                contentAlignment = Alignment.Center
            ) {
                Column(
                    horizontalAlignment = Alignment.CenterHorizontally,
                    verticalArrangement = Arrangement.spacedBy(14.dp)
                ) {
                    CircularProgressIndicator(
                        color = PhilviewBlue,
                        strokeWidth = 3.dp
                    )
                    Text(
                        text = "Preparing ${selectedProperty?.name ?: "Property"} AR",
                        color = PhilviewWhite,
                        style = MaterialTheme.typography.titleMedium,
                        maxLines = 2,
                        overflow = TextOverflow.Ellipsis
                    )
                    Text(
                        text = "Opening the live camera view...",
                        color = PhilviewWhite.copy(alpha = 0.75f),
                        style = MaterialTheme.typography.bodyMedium
                    )
                }
            }
        } else {
            Box(
                modifier = Modifier
                    .fillMaxSize()
                    .background(
                        Brush.verticalGradient(
                            listOf(
                                Color(0xFF07111E),
                                Color(0xFF0A1F3A)
                            )
                        )
                    )
            ) {
                Column(
                    modifier = Modifier
                        .fillMaxSize()
                        .statusBarsPadding()
                        .navigationBarsPadding()
                        .padding(horizontal = 24.dp, vertical = 20.dp),
                    verticalArrangement = Arrangement.spacedBy(16.dp)
                ) {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        IconButton(onClick = onBack) {
                            Icon(
                                imageVector = Icons.Outlined.ChevronLeft,
                                contentDescription = "Back",
                                tint = PhilviewWhite
                            )
                        }
                        Text(
                            text = "Property AR",
                            color = PhilviewWhite,
                            style = MaterialTheme.typography.titleMedium,
                            fontWeight = FontWeight.SemiBold
                        )
                    }

                    PhilviewCard(backgroundColor = Color.White.copy(alpha = 0.08f)) {
                        Column(modifier = Modifier.padding(horizontal = 18.dp, vertical = 16.dp)) {
                            Text(
                                text = if (isDirectProperty) {
                                    selectedProperty?.name ?: "Preparing Property AR"
                                } else {
                                    "Live Property AR"
                                },
                                color = PhilviewWhite,
                                style = MaterialTheme.typography.titleLarge,
                                fontWeight = FontWeight.SemiBold,
                                maxLines = 2,
                                overflow = TextOverflow.Ellipsis
                            )
                            Spacer(modifier = Modifier.height(6.dp))
                            Text(
                                text = if (isDirectProperty) {
                                    selectedProperty?.location ?: "Loading property details..."
                                } else {
                                    "Scan a flat surface, place the property model, then switch views or open the 3D editor."
                                },
                                color = PhilviewWhite.copy(alpha = 0.8f),
                                style = MaterialTheme.typography.bodyMedium
                            )
                            Spacer(modifier = Modifier.height(10.dp))
                            Text(
                                text = if (hasArModel) "AR ready" else "AR model unavailable",
                                color = PhilviewWhite.copy(alpha = 0.68f),
                                style = MaterialTheme.typography.labelMedium
                            )
                        }
                    }

                    if (!isDirectProperty) {
                        Text(
                            text = "Select a property",
                            color = PhilviewWhite,
                            style = MaterialTheme.typography.titleSmall
                        )
                        LazyColumn(
                            modifier = Modifier.weight(1f),
                            verticalArrangement = Arrangement.spacedBy(12.dp)
                        ) {
                            if (properties.isEmpty()) {
                                item {
                                    PhilviewCard(backgroundColor = Color.White.copy(alpha = 0.08f)) {
                                        Text(
                                            // Q34: an empty list means "still loading" until the
                                            // listener has reported. Saying "none" first and
                                            // correcting later is the claim this row exists to stop.
                                            // `ListLoadingIndicator` is deliberately not used here --
                                            // this list sits on the dark AR chrome, and the shared
                                            // component is themed for a Material surface.
                                            text = if (arePropertiesLoaded) {
                                                "No properties available yet."
                                            } else {
                                                "Loading properties..."
                                            },
                                            color = PhilviewWhite.copy(alpha = 0.74f),
                                            style = MaterialTheme.typography.bodyMedium,
                                            modifier = Modifier.padding(14.dp)
                                        )
                                    }
                                }
                            } else {
                                items(properties, key = { it.id }) { property ->
                                    PropertySelectionCard(
                                        property = property,
                                        isSelected = property.id == selectedPropertyId,
                                        onSelect = { selectedPropertyId = property.id }
                                    )
                                }
                            }
                        }
                    } else {
                        Spacer(modifier = Modifier.weight(1f))
                    }

                    if (!modelError.isNullOrBlank()) {
                        PhilviewCard(backgroundColor = Color(0xAA411B26)) {
                            Text(
                                text = modelError.orEmpty(),
                                color = Color(0xFFFFD7DD),
                                style = MaterialTheme.typography.bodySmall,
                                modifier = Modifier.padding(horizontal = 12.dp, vertical = 10.dp)
                            )
                        }
                    }

                    if (!sessionError.isNullOrBlank()) {
                        PhilviewCard(backgroundColor = Color(0xAA411B26)) {
                            Text(
                                text = sessionError.orEmpty(),
                                color = Color(0xFFFFD7DD),
                                style = MaterialTheme.typography.bodySmall,
                                modifier = Modifier.padding(horizontal = 12.dp, vertical = 10.dp)
                            )
                        }
                    }

                    if (!errorMessage.isNullOrBlank()) {
                        PhilviewCard(backgroundColor = Color(0xAA411B26)) {
                            Text(
                                text = errorMessage.orEmpty(),
                                color = Color(0xFFFFD7DD),
                                style = MaterialTheme.typography.bodySmall,
                                modifier = Modifier.padding(horizontal = 12.dp, vertical = 10.dp)
                            )
                        }
                    }

                    if (!hasArModel && properties.isNotEmpty()) {
                        PhilviewCard(backgroundColor = Color.White.copy(alpha = 0.08f)) {
                            Text(
                                text = if (isDirectProperty) {
                                    "AR is not available for this property."
                                } else {
                                    "Select a property with an AR model to continue."
                                },
                                color = PhilviewWhite.copy(alpha = 0.74f),
                                style = MaterialTheme.typography.bodySmall,
                                modifier = Modifier.padding(horizontal = 12.dp, vertical = 10.dp)
                            )
                        }
                    }

                    PrimaryButton(
                        text = if (isModelLoading) "Loading model..." else "Start Property AR",
                        modifier = Modifier.fillMaxWidth(),
                        onClick = {
                            allowAutoStartAr = false
                            if (hasCameraPermission) {
                                tryStartAr()
                            } else {
                                permissionLauncher.launch(Manifest.permission.CAMERA)
                            }
                        },
                        enabled = hasArModel && !isModelLoading && modelError.isNullOrBlank()
                    )
                    PrimaryButton(
                        text = "Open 3D Editor",
                        modifier = Modifier.fillMaxWidth(),
                        onClick = { openFurnitureEditor() },
                        // B59: this used to be `selectedProperty != null` alone -- no model or spec
                        // check at all -- while "Start Property AR" directly above is properly
                        // gated. It stayed enabled for properties the editor cannot open, and the
                        // failure only surfaced later as an error screen.
                        enabled = selectedProperty?.hasEditorEntry() == true
                    )
                }
            }
        }
    }
}

@Composable
private fun PropertySelectionCard(
    property: Property,
    isSelected: Boolean,
    onSelect: () -> Unit
) {
    val hasArModel = property.hasAnyArModel()
    val background = if (isSelected) PhilviewBlue.copy(alpha = 0.25f) else Color.White.copy(alpha = 0.08f)
    val nameColor = if (hasArModel) PhilviewWhite else PhilviewWhite.copy(alpha = 0.6f)
    val statusText = if (hasArModel) {
        if (isSelected) "Selected" else "AR Ready"
    } else {
        "No AR"
    }

    PhilviewCard(
        modifier = Modifier
            .fillMaxWidth()
            .then(if (hasArModel) Modifier.clickable { onSelect() } else Modifier),
        backgroundColor = background
    ) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(12.dp),
            verticalAlignment = Alignment.CenterVertically
        ) {
            Column(modifier = Modifier.weight(1f)) {
                Text(
                    text = property.name,
                    color = nameColor,
                    fontWeight = if (isSelected) FontWeight.SemiBold else FontWeight.Medium
                )
                Text(
                    text = property.location,
                    color = nameColor.copy(alpha = 0.7f),
                    style = MaterialTheme.typography.bodySmall
                )
            }
            Spacer(modifier = Modifier.width(8.dp))
            Text(
                text = statusText,
                color = if (hasArModel) PhilviewWhite else PhilviewWhite.copy(alpha = 0.5f),
                style = MaterialTheme.typography.labelSmall
            )
        }
    }
}

@Composable
private fun ArVariantChip(
    label: String,
    selected: Boolean,
    enabled: Boolean,
    onClick: () -> Unit
) {
    FilterChip(
        selected = selected,
        onClick = onClick,
        enabled = enabled,
        label = {
            Text(
                text = label,
                style = MaterialTheme.typography.labelLarge,
                fontWeight = if (selected) FontWeight.SemiBold else FontWeight.Medium
            )
        },
        colors = FilterChipDefaults.filterChipColors(
            containerColor = Color.White.copy(alpha = 0.14f),
            labelColor = PhilviewWhite.copy(alpha = 0.9f),
            selectedContainerColor = PhilviewBlue,
            selectedLabelColor = PhilviewWhite,
            disabledContainerColor = Color.White.copy(alpha = 0.08f),
            disabledLabelColor = PhilviewWhite.copy(alpha = 0.45f),
            disabledSelectedContainerColor = PhilviewBlue.copy(alpha = 0.35f)
        ), shape = RectangleShape
    )
}

@Composable
private fun ArScanningInstructionCard(isSurfaceDetected: Boolean) {
    PhilviewCard(backgroundColor = Color.Black.copy(alpha = 0.48f)) {
        Column(modifier = Modifier.padding(horizontal = 12.dp, vertical = 10.dp)) {
            Text(
                text = if (isSurfaceDetected) "Surface found" else "Scanning for a surface",
                color = PhilviewWhite,
                style = MaterialTheme.typography.labelLarge,
                fontWeight = FontWeight.Medium
            )
            Spacer(modifier = Modifier.height(6.dp))
            if (isSurfaceDetected) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    Icon(
                        imageVector = Icons.Outlined.CameraAlt,
                        contentDescription = "Tap to place",
                        tint = PhilviewWhite.copy(alpha = 0.9f),
                        modifier = Modifier.size(16.dp)
                    )
                    Text(
                        text = "Tap to place model",
                        color = PhilviewWhite.copy(alpha = 0.82f),
                        style = MaterialTheme.typography.bodySmall
                    )
                }
            } else {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    Icon(
                        imageVector = Icons.Outlined.SwapHoriz,
                        contentDescription = "Move phone slowly",
                        tint = PhilviewWhite.copy(alpha = 0.9f),
                        modifier = Modifier.size(16.dp)
                    )
                    Text(
                        text = "Move phone slowly",
                        color = PhilviewWhite.copy(alpha = 0.82f),
                        style = MaterialTheme.typography.bodySmall
                    )
                }
                Spacer(modifier = Modifier.height(4.dp))
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    Icon(
                        imageVector = Icons.Outlined.ScreenRotation,
                        contentDescription = "Tilt device slightly",
                        tint = PhilviewWhite.copy(alpha = 0.9f),
                        modifier = Modifier.size(16.dp)
                    )
                    Text(
                        text = "Tilt device slightly",
                        color = PhilviewWhite.copy(alpha = 0.82f),
                        style = MaterialTheme.typography.bodySmall
                    )
                }
            }
        }
    }
}

@Composable
private fun ArScanningIndicator(
    isSurfaceDetected: Boolean,
    modifier: Modifier = Modifier
) {
    val transition = rememberInfiniteTransition(label = "ar-scanning")
    val scanProgress by transition.animateFloat(
        initialValue = 0f,
        targetValue = 1f,
        animationSpec = infiniteRepeatable(
            animation = tween(durationMillis = 1800, easing = LinearEasing),
            repeatMode = RepeatMode.Restart
        ),
        label = "ar-scan-progress"
    )
    val pulseAlpha by transition.animateFloat(
        initialValue = 0.28f,
        targetValue = 0.68f,
        animationSpec = infiniteRepeatable(
            animation = tween(durationMillis = 1200),
            repeatMode = RepeatMode.Reverse
        ),
        label = "ar-scan-pulse"
    )

    val gridColor = if (isSurfaceDetected) {
        PhilviewBlue.copy(alpha = 0.16f)
    } else {
        Color.White.copy(alpha = 0.08f)
    }
    val accentColor = if (isSurfaceDetected) {
        PhilviewBlue
    } else {
        PhilviewWhite
    }

    Box(
        modifier = modifier.size(124.dp),
        contentAlignment = Alignment.Center
    ) {
        Canvas(modifier = Modifier.size(108.dp)) {
            val stepX = size.width / 4f
            val stepY = size.height / 4f
            for (index in 0..4) {
                val x = index * stepX
                val y = index * stepY
                drawLine(
                    color = gridColor,
                    start = Offset(x, 0f),
                    end = Offset(x, size.height),
                    strokeWidth = 1.dp.toPx()
                )
                drawLine(
                    color = gridColor,
                    start = Offset(0f, y),
                    end = Offset(size.width, y),
                    strokeWidth = 1.dp.toPx()
                )
            }

            if (!isSurfaceDetected) {
                val lineY = size.height * scanProgress
                drawLine(
                    color = PhilviewBlue.copy(alpha = 0.26f),
                    start = Offset(0f, lineY),
                    end = Offset(size.width, lineY),
                    strokeWidth = 2.dp.toPx()
                )
            } else {
                drawRect(
                    color = PhilviewBlue.copy(alpha = 0.06f),
                    size = Size(size.width, size.height)
                )
            }
        }

        Canvas(modifier = Modifier.size(56.dp)) {
            drawCircle(
                color = accentColor.copy(alpha = if (isSurfaceDetected) 0.22f else pulseAlpha),
                radius = size.minDimension / 2f
            )
            drawCircle(
                color = accentColor.copy(alpha = if (isSurfaceDetected) 0.95f else 0.9f),
                radius = size.minDimension / 2f,
                style = Stroke(width = 2.dp.toPx())
            )
            val arm = size.minDimension * 0.22f
            val centerX = size.width / 2f
            val centerY = size.height / 2f
            drawLine(
                color = accentColor,
                start = Offset(centerX - arm, centerY),
                end = Offset(centerX + arm, centerY),
                strokeWidth = 2.dp.toPx()
            )
            drawLine(
                color = accentColor,
                start = Offset(centerX, centerY - arm),
                end = Offset(centerX, centerY + arm),
                strokeWidth = 2.dp.toPx()
            )
        }
    }
}

@Composable
private fun PropertyArInfoCard(
    property: Property?,
    isPlaced: Boolean,
    isPlacementLocked: Boolean
) {
    PhilviewCard(backgroundColor = Color.Black.copy(alpha = 0.46f)) {
        Column(modifier = Modifier.padding(horizontal = 12.dp, vertical = 10.dp)) {
            Text(
                text = property?.name ?: "Selected Property",
                color = PhilviewWhite,
                style = MaterialTheme.typography.labelLarge,
                fontWeight = FontWeight.Medium,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis
            )
            Text(
                text = property?.location ?: "Select a property to view in AR.",
                color = PhilviewWhite.copy(alpha = 0.76f),
                style = MaterialTheme.typography.bodySmall,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis
            )
            if (isPlaced) {
                Spacer(modifier = Modifier.height(4.dp))
                // Found on device 2026-09-03. This line is the SECOND place that instructs the
                // customer about tapping to reposition -- the Controls panel has the other one --
                // and until now only that one knew about the lock. Locked, the two sat ~200px
                // apart saying opposite things, and this one told them to do the thing the lock
                // had just disabled. Following it produces a tap that silently does nothing,
                // which is the inert-control shape B41 documents.
                // Neither component was wrong alone, which is why review and the unit tests both
                // missed it: the defect only exists in the pair.
                Text(
                    text = if (isPlacementLocked) {
                        "Position locked."
                    } else {
                        "Tap another surface to reposition."
                    },
                    color = PhilviewWhite.copy(alpha = 0.7f),
                    style = MaterialTheme.typography.labelSmall
                )
            }
        }
    }
}

private fun formatViewModeLabel(key: String, label: String): String {
    return when {
        key == "whole" -> "Whole Property"
        key.startsWith("floor_") -> "Interior ${key.removePrefix("floor_")}F"
        label.contains("exterior", ignoreCase = true) -> "Exterior"
        label.contains("interior", ignoreCase = true) -> label
        label.isBlank() -> "View"
        else -> label
    }
}

private const val MAX_CACHED_GLB_BYTES: Long = 100L * 1024L * 1024L
private const val MODEL_PLANE_EPSILON_METERS: Float = 0.01f

// B36: every failure path below used to return null/false silently, so a model that never
// rendered was undiagnosable in the field. Filter with `adb logcat -s PhilviewAr`.
private const val AR_LOG_TAG = "PhilviewAr"

/**
 * AR record/replay (see `util/ArDatasetMode.kt`). Called from `ARScene`'s `onSessionCreated`, i.e. on
 * the new session while it is still PAUSED — the only point where ARCore accepts a playback dataset.
 * The folder is re-read per session, so a consumed record marker cannot record twice.
 *
 * **Any failure logs under `PhilviewAr` and leaves the session live; it never throws into the AR
 * screen.** Returns the badge text to show, or null for live AR.
 *
 * **Playback must re-apply the camera texture names.** `ARSceneView.onSessionCreated` calls
 * `setCameraTextureNames()` BEFORE it invokes this callback, and `setPlaybackDatasetUri()` clears
 * them — so without the re-apply the first `session.update()` throws `TextureNotSetException` on the
 * main thread and kills the app (seen on the emulator 2026-09-25, 2 s into the first replay).
 */
private fun applyArDatasetMode(
    context: Context,
    session: Session,
    cameraTextureIds: IntArray,
): String? {
    // Internal storage, not getExternalFilesDir(): on Android 11+ `adb shell` is denied
    // /sdcard/Android/data/<pkg>/ (measured on API 30), while `adb shell run-as <pkg>` reaches this
    // folder -- and run-as only works on a debuggable build, which makes it a second gate.
    val dir = File(context.filesDir, AR_DATASET_DIR)
    if (!dir.isDirectory && !dir.mkdirs()) return null
    val mode = resolveArDatasetMode(
        isDebuggable = (context.applicationInfo.flags and ApplicationInfo.FLAG_DEBUGGABLE) != 0,
        fileNames = dir.list()?.toSet().orEmpty(),
        nowMillis = System.currentTimeMillis()
    )
    return try {
        when (mode) {
            ArDatasetMode.Live -> null
            is ArDatasetMode.Playback -> {
                session.setPlaybackDatasetUri(Uri.fromFile(File(dir, mode.datasetFileName)))
                session.setCameraTextureNames(cameraTextureIds)
                Log.i(AR_LOG_TAG, "dataset: REPLAY ${mode.datasetFileName}")
                "REPLAY"
            }
            is ArDatasetMode.Record -> {
                val output = File(dir, mode.outputFileName)
                session.startRecording(
                    RecordingConfig(session)
                        .setMp4DatasetUri(Uri.fromFile(output))
                        .setAutoStopOnPause(true)
                )
                // One recording per marker: leaving it would record every AR session until deleted.
                File(dir, RECORD_MARKER).delete()
                Log.i(AR_LOG_TAG, "dataset: REC -> ${output.name}")
                "REC"
            }
        }
    } catch (ex: Exception) {
        Log.e(AR_LOG_TAG, "dataset: $mode failed, staying live", ex)
        // A dataset may already be set if only the texture re-apply failed; clear it so the session
        // really is live rather than a playback with no texture.
        if (mode is ArDatasetMode.Playback) runCatching { session.setPlaybackDatasetUri(null) }
        null
    }
}

// Model URLs can be signed (storage.googleapis.com carries the credential in the query
// string), so never log one whole. Host + path is enough to identify which asset failed.
private fun redactUrl(url: String): String = runCatching {
    val parsed = java.net.URI(url)
    val query = if (parsed.rawQuery.isNullOrBlank()) "" else "?<redacted>"
    "${parsed.host}${parsed.rawPath.orEmpty()}$query"
}.getOrDefault("<unparseable url>")

/**
 * Seats the model on the plane and keeps its footprint centred on the anchor.
 *
 * C34: [rotationYDeg] is threaded through because the centring offset must be rotated with the
 * model. Leave it fixed and the building swings around the anchor in an arc as the customer
 * rotates, drifting further from where they placed it with every tap.
 */
private fun alignModelToPlane(node: ModelNode, rotationYDeg: Float = 0f, focus: Vec3? = null, floorY: Float? = null) {
    val s = node.scale
    // Life size on a furnished floor: the anchor becomes the middle of the furniture, and the floor
    // it stands on meets the real one (util/ArLifeSize.kt `resolveLifeSizeFocus`). Rotated like the
    // bounds centre below, so turning the house spins it about the room rather than swinging it.
    if (focus != null) {
        val (offsetX, offsetZ) = resolveRotatedPlaneOffset(
            centerX = focus.x * s.x,
            centerZ = focus.z * s.z,
            rotationYDeg = rotationYDeg
        )
        node.position = Position(
            x = offsetX,
            y = -focus.y * s.y + MODEL_PLANE_EPSILON_METERS,
            z = offsetZ
        )
        return
    }
    computeModelLocalBounds(node)?.let { bounds ->
        val centerX = (bounds.min.x + bounds.max.x) * 0.5f
        val centerZ = (bounds.min.z + bounds.max.z) * 0.5f
        val bottomY = floorY ?: bounds.min.y
        val (offsetX, offsetZ) = resolveRotatedPlaneOffset(
            centerX = centerX * s.x,
            centerZ = centerZ * s.z,
            rotationYDeg = rotationYDeg
        )
        node.position = Position(
            x = offsetX,
            y = -bottomY * s.y + MODEL_PLANE_EPSILON_METERS,
            z = offsetZ
        )
        return
    }

    // Fallback to the glTF accessor bounding box (may be empty for some exports).
    // The same rotation correction applies here -- the two branches must not disagree, or a
    // model that happens to take the fallback path would swing while the others spin in place.
    val c = node.center
    val he = node.halfExtent
    val (offsetX, offsetZ) = resolveRotatedPlaneOffset(
        centerX = c.x * s.x,
        centerZ = c.z * s.z,
        rotationYDeg = rotationYDeg
    )
    node.position = Position(
        x = offsetX,
        y = (he.y - c.y) * s.y + MODEL_PLANE_EPSILON_METERS,
        z = offsetZ
    )
}

/**
 * Each renderable's base and top height in the model's own frame (the frame `alignModelToPlane`
 * seats on the floor), in renderable order -- the index is what the build-up plan hands back. A
 * renderable with no usable box reads as ground level, so it appears with the first beat rather
 * than never.
 */
private fun measureBuildUpPieces(node: ModelNode): List<BuildUpPiece>? {
    val nodeWorldToLocal = node.worldToLocal
    return node.renderableNodes.mapIndexed { index, renderable ->
        runCatching {
            val box = renderable.axisAlignedBoundingBox
            val c = box.centerPosition
            val he = box.halfExtentSize
            val toNodeLocal = nodeWorldToLocal * renderable.worldTransform
            var minY = Float.POSITIVE_INFINITY
            var maxY = Float.NEGATIVE_INFINITY
            for (sx in floatArrayOf(-1f, 1f)) for (sy in floatArrayOf(-1f, 1f)) for (sz in floatArrayOf(-1f, 1f)) {
                val p = toNodeLocal * Position(c.x + sx * he.x, c.y + sy * he.y, c.z + sz * he.z)
                if (p.y < minY) minY = p.y
                if (p.y > maxY) maxY = p.y
            }
            if (minY.isFinite() && maxY.isFinite()) BuildUpPiece(index, minY, maxY) else null
        }.getOrNull() ?: BuildUpPiece(index, Float.NEGATIVE_INFINITY, Float.NEGATIVE_INFINITY)
    }.let { pieces ->
        // Nothing readable at all: no storeys to band, so the caller rises the whole model.
        val floor = pieces.filter { it.baseY.isFinite() }.minOfOrNull { it.baseY } ?: return null
        pieces.map { if (it.baseY.isFinite()) it else BuildUpPiece(it.index, floor, floor) }
    }
}

/** Each renderable's box in the model's own frame, for `resolveLifeSizeFloorY`. */
private fun measureFloorSlabs(node: ModelNode): List<FloorSlab> {
    val nodeWorldToLocal = node.worldToLocal
    return node.renderableNodes.mapNotNull { renderable ->
        runCatching {
            val box = renderable.axisAlignedBoundingBox
            val c = box.centerPosition
            val he = box.halfExtentSize
            val toNodeLocal = nodeWorldToLocal * renderable.worldTransform
            var min = Position(Float.POSITIVE_INFINITY, Float.POSITIVE_INFINITY, Float.POSITIVE_INFINITY)
            var max = Position(Float.NEGATIVE_INFINITY, Float.NEGATIVE_INFINITY, Float.NEGATIVE_INFINITY)
            for (sx in floatArrayOf(-1f, 1f)) for (sy in floatArrayOf(-1f, 1f)) for (sz in floatArrayOf(-1f, 1f)) {
                val p = toNodeLocal * Position(c.x + sx * he.x, c.y + sy * he.y, c.z + sz * he.z)
                min = Position(minOf(min.x, p.x), minOf(min.y, p.y), minOf(min.z, p.z))
                max = Position(maxOf(max.x, p.x), maxOf(max.y, p.y), maxOf(max.z, p.z))
            }
            FloorSlab(bottomY = min.y, topY = max.y, areaSqm = (max.x - min.x) * (max.z - min.z))
        }.getOrNull()
    }
}

private data class ModelBounds(val min: Position, val max: Position)

private fun computeModelLocalBounds(node: ModelNode): ModelBounds? {
    val renderables = node.renderableNodes
    if (renderables.isEmpty()) return null

    var minX = Float.POSITIVE_INFINITY
    var minY = Float.POSITIVE_INFINITY
    var minZ = Float.POSITIVE_INFINITY
    var maxX = Float.NEGATIVE_INFINITY
    var maxY = Float.NEGATIVE_INFINITY
    var maxZ = Float.NEGATIVE_INFINITY

    val nodeWorldToLocal = node.worldToLocal
    for (renderable in renderables) {
        val box = renderable.axisAlignedBoundingBox
        val c = box.centerPosition
        val he = box.halfExtentSize
        val bMin = Position(c.x - he.x, c.y - he.y, c.z - he.z)
        val bMax = Position(c.x + he.x, c.y + he.y, c.z + he.z)
        val toNodeLocal = nodeWorldToLocal * renderable.worldTransform

        val corners = arrayOf(
            Position(bMin.x, bMin.y, bMin.z),
            Position(bMin.x, bMin.y, bMax.z),
            Position(bMin.x, bMax.y, bMin.z),
            Position(bMin.x, bMax.y, bMax.z),
            Position(bMax.x, bMin.y, bMin.z),
            Position(bMax.x, bMin.y, bMax.z),
            Position(bMax.x, bMax.y, bMin.z),
            Position(bMax.x, bMax.y, bMax.z),
        )

        for (corner in corners) {
            val p = toNodeLocal * corner
            if (p.x < minX) minX = p.x
            if (p.y < minY) minY = p.y
            if (p.z < minZ) minZ = p.z
            if (p.x > maxX) maxX = p.x
            if (p.y > maxY) maxY = p.y
            if (p.z > maxZ) maxZ = p.z
        }
    }

    if (!minX.isFinite() || !minY.isFinite() || !minZ.isFinite()) return null
    if (!maxX.isFinite() || !maxY.isFinite() || !maxZ.isFinite()) return null

    return ModelBounds(
        min = Position(minX, minY, minZ),
        max = Position(maxX, maxY, maxZ)
    )
}

private fun formatModelSize(meters: Float): String {
    if (!meters.isFinite() || meters <= 0f) return "-"
    return if (meters < 2.0f) {
        "${(meters * 100f).roundToInt()} cm"
    } else {
        String.format(Locale.US, "%.1f m", meters)
    }
}

private suspend fun fetchGlbBuffer(context: Context, url: String): ByteBuffer? = withContext(Dispatchers.IO) {
    if (url.isBlank()) {
        Log.e(AR_LOG_TAG, "fetch: null - url was blank")
        return@withContext null
    }

    val cacheDir = File(context.cacheDir, "ar_models").apply { mkdirs() }
    pruneStaleDownloads(cacheDir)
    val cacheFile = File(cacheDir, "${sha256Hex(url)}.glb")

    // B69: the cache key is a SHA-256 of the URL and NOTHING else, so a model re-uploaded to the
    // same URL used to be undetectable and the stale bytes were served forever. B68 re-uploaded all
    // 22 property models on 2026-09-01 and this device was still rendering entries cached on 08-24
    // and 08-27 -- a production fix that could not reach anyone who had already opened the property.
    //
    // B87: "has this changed?" is asked of the Storage object's METADATA through the SDK, never of
    // the URL. The URL is the published download-token URL; B69 sent it a conditional HEAD, and once
    // the token is rotated that HEAD is a 403 that can never report "stale". The rules live in
    // util/ModelCacheRevalidation.kt -- read its header before changing this block.
    val versionFile = File(cacheDir, "${cacheFile.name}.version")
    // B69's validator. Only its PRESENCE is read now -- it marks an entry to migrate -- and it is
    // deleted once a Storage version has been recorded in its place.
    val legacyETagFile = File(cacheDir, "${cacheFile.name}.etag")
    val objectPath = ModelSource.storageObjectPath(url)
    // A usable cached model to fall back on if a refetch fails. Serving a stale model beats showing
    // nothing, so a refetch never deletes the cached file before its replacement exists.
    var cachedFallback: File? = null
    if (cacheFile.exists()) {
        if (looksLikeGlb(cacheFile)) {
            val stored = StoredModelValidator(
                version = parseModelObjectVersion(runCatching { versionFile.readText() }.getOrNull()),
                hasLegacyETag = runCatching { legacyETagFile.readText().isNotBlank() }.getOrDefault(false)
            )
            val plan = planModelRevalidation(
                hasUsableCacheFile = true,
                isStorageObject = objectPath != null,
                stored = stored
            )
            when (plan) {
                ModelRevalidationPlan.ServeCachedUnchecked -> {
                    Log.i(AR_LOG_TAG, "fetch: cache hit, not a Storage object so never revalidated ${cacheFile.name}")
                    return@withContext mapCachedModel(cacheFile)
                }
                is ModelRevalidationPlan.Revalidate, ModelRevalidationPlan.AdoptLegacyEntry -> {
                    // Skipping the read when there is no network at all is not an optimisation: the
                    // SDK retries a network failure for minutes, and offline is the common case in AR.
                    val remote = if (objectPath != null && hasUsableNetwork(context)) {
                        ModelSource.readObjectVersion(objectPath)
                    } else {
                        null
                    }
                    val decision = resolveModelRevalidation(
                        storedVersion = stored.version,
                        remote = remote,
                        cachedFileMd5 = { md5Base64(cacheFile) }
                    )
                    decision.record?.let { storeModelVersion(versionFile, legacyETagFile, it, cacheFile.name) }
                    Log.i(AR_LOG_TAG, "fetch: ${describeRevalidation(decision.reason)} ${cacheFile.name}")
                    if (decision.outcome == ModelRevalidationOutcome.KEEP_CACHED) {
                        return@withContext mapCachedModel(cacheFile)
                    }
                }
                // Every entry cached before B69 has no validator. Refetch each exactly once so
                // existing installs self-heal, rather than only protecting future uploads.
                ModelRevalidationPlan.RefetchUnconditional ->
                    Log.i(AR_LOG_TAG, "fetch: cached model has no validator, refetching once ${cacheFile.name}")
                ModelRevalidationPlan.Download -> Unit
            }
            cachedFallback = cacheFile
        } else {
            Log.w(AR_LOG_TAG, "fetch: cached file rejected by looksLikeGlb, deleting and re-downloading")
            runCatching { cacheFile.delete() }
        }
    }

    // B36: this temp path used to be derived only from the URL, so two concurrent loads of the
    // same model shared one file. The second run's `tmp.delete()` unlinked the first run's
    // in-flight download; its FileOutputStream kept writing to a deleted inode, so the file
    // measured 0 bytes and reported a spurious "Unable to load this property model." for a
    // model that had downloaded perfectly. createTempFile guarantees a unique name per call.
    val tmp = runCatching {
        File.createTempFile(cacheFile.nameWithoutExtension, ".download", cacheDir)
    }.getOrElse {
        Log.e(AR_LOG_TAG, "fetch: null - could not create a temp download file", it)
        return@withContext null
    }

    Log.i(AR_LOG_TAG, "fetch: cache miss, downloading ${redactUrl(url)}")
    val downloaded = downloadUrlToFile(url, tmp)
    if (!downloaded) {
        runCatching { tmp.delete() }
        return@withContext fallBackToCached(cachedFallback, "downloadUrlToFile failed (see prior download: line)")
    }
    if (!looksLikeGlb(tmp)) {
        val failure = "downloaded file failed looksLikeGlb (${tmp.length()} bytes)"
        runCatching { tmp.delete() }
        return@withContext fallBackToCached(cachedFallback, failure)
    }

    if (!tmp.renameTo(cacheFile)) {
        runCatching {
            tmp.copyTo(cacheFile, overwrite = true)
            tmp.delete()
        }.getOrElse {
            Log.e(AR_LOG_TAG, "fetch: null - could not move download into cache", it)
            runCatching { tmp.delete() }
            return@withContext null
        }
    }

    // B69/B87: record the Storage version so the NEXT launch can ask "has this changed?" instead of
    // trusting the file forever -- through the SDK, never the URL. Best-effort on purpose: a failed
    // read or write must not break a model that downloaded perfectly. The cost is one refetch next
    // launch, which is the safe direction.
    recordVersionAfterDownload(objectPath, cacheFile, versionFile, legacyETagFile)

    val mapped = mapReadOnly(cacheFile)
    if (mapped == null) {
        Log.e(AR_LOG_TAG, "fetch: null - fresh download but mapReadOnly failed (${cacheFile.length()} bytes)")
    } else {
        Log.i(AR_LOG_TAG, "fetch: downloaded ok ${cacheFile.name} (${cacheFile.length()} bytes)")
    }
    mapped
}

// Unique temp names (B36) mean an abandoned download is no longer cleaned up by the next
// attempt for the same URL, so drop anything clearly orphaned. The cutoff is far longer than
// any real download, so this cannot delete a file that is still being written.
private const val STALE_DOWNLOAD_MS: Long = 10L * 60L * 1000L

private fun pruneStaleDownloads(cacheDir: File) {
    val cutoff = System.currentTimeMillis() - STALE_DOWNLOAD_MS
    runCatching {
        cacheDir.listFiles()?.forEach { file ->
            if (file.name.endsWith(".download") && file.lastModified() < cutoff) {
                file.delete()
            }
        }
    }
}

private fun mapReadOnly(file: File): ByteBuffer? {
    return runCatching {
        FileInputStream(file).channel.use { channel ->
            channel
                .map(FileChannel.MapMode.READ_ONLY, 0, channel.size())
                .order(ByteOrder.LITTLE_ENDIAN)
        }
    }.onFailure {
        Log.e(AR_LOG_TAG, "mapReadOnly: failed to mmap ${file.name} (${file.length()} bytes)", it)
    }.getOrNull()
}

// The rules themselves now live in `util/GlbValidation.kt`, where they can be unit-tested and where
// `ModelBinaryCache` (the Unity and Filament editor download path) can share them -- it had no
// content validation at all while this screen did. This wrapper keeps the log line byte-identical,
// because it is the documented first move when an AR model fails in the field.
private fun looksLikeGlb(file: File): Boolean =
    when (val check = readGlbCheck(file, MAX_CACHED_GLB_BYTES)) {
        is GlbCheck.Valid -> true
        is GlbCheck.Rejected -> {
            Log.e(AR_LOG_TAG, "looksLikeGlb: rejected ${file.name} - ${check.reason}")
            false
        }
    }

private fun mapCachedModel(cacheFile: File): ByteBuffer? {
    val cached = mapReadOnly(cacheFile)
    if (cached == null) {
        Log.e(AR_LOG_TAG, "fetch: null - cache hit but mapReadOnly failed, ${cacheFile.name} (${cacheFile.length()} bytes)")
    }
    return cached
}

/**
 * A refetch that failed still has a model to show when there was a usable cached file -- serving a
 * stale model beats showing nothing. With no cached file the log line is the one it always was.
 */
private fun fallBackToCached(cachedFallback: File?, failure: String): ByteBuffer? {
    if (cachedFallback == null || !cachedFallback.exists()) {
        Log.e(AR_LOG_TAG, "fetch: null - $failure")
        return null
    }
    Log.w(AR_LOG_TAG, "fetch: $failure; serving the cached model instead ${cachedFallback.name}")
    return mapCachedModel(cachedFallback)
}

/**
 * The field log's vocabulary for a revalidation decision. "cache hit, still current" and "cached
 * model is STALE" keep their B69 prefixes so an existing grep still finds them.
 */
private fun describeRevalidation(reason: ModelRevalidationReason): String = when (reason) {
    ModelRevalidationReason.METADATA_UNAVAILABLE ->
        "cache hit, not revalidated (Storage metadata unavailable), serving cached"
    ModelRevalidationReason.GENERATION_UNCHANGED ->
        "cache hit, still current (generation unchanged)"
    ModelRevalidationReason.SAME_BYTES_NEW_GENERATION ->
        "cache hit, still current (re-uploaded with identical bytes, generation recorded)"
    ModelRevalidationReason.GENERATION_CHANGED ->
        "cached model is STALE (new generation), re-downloading"
    ModelRevalidationReason.LEGACY_PROVEN_SAME ->
        "cache hit, still current (legacy ETag entry migrated, md5 matches)"
    ModelRevalidationReason.LEGACY_PROVEN_DIFFERENT ->
        "cached model is STALE (legacy ETag entry, md5 differs), re-downloading"
    ModelRevalidationReason.LEGACY_UNPROVEN ->
        "cache hit, legacy ETag entry migrated without proof (nothing to compare), serving cached"
}

private fun storeModelVersion(
    versionFile: File,
    legacyETagFile: File,
    version: ModelObjectVersion,
    cacheName: String
) {
    runCatching { versionFile.writeText(encodeModelObjectVersion(version)) }
        .onSuccess { runCatching { legacyETagFile.delete() } }
        .onFailure { Log.w(AR_LOG_TAG, "fetch: could not store validator for $cacheName") }
}

/**
 * Records the version of a model that has just been downloaded (B87). The metadata is read through
 * the SDK, never from the URL, and recorded only if it can describe the bytes on disk -- see
 * `validatorAfterDownload`. Anything that leaves no version recorded clears the sidecars too, so a
 * version never survives to describe bytes it was not read against.
 */
private fun recordVersionAfterDownload(
    objectPath: String?,
    cacheFile: File,
    versionFile: File,
    legacyETagFile: File
) {
    if (objectPath == null) {
        // Not a Storage object: served from cache without revalidation from now on.
        runCatching { versionFile.delete() }
        runCatching { legacyETagFile.delete() }
        return
    }
    val remote = ModelSource.readObjectVersion(objectPath)
    val toRecord = validatorAfterDownload(remote, remote?.md5Hash?.let { md5Base64(cacheFile) })
    if (toRecord != null) {
        storeModelVersion(versionFile, legacyETagFile, toRecord, cacheFile.name)
        return
    }
    runCatching { versionFile.delete() }
    runCatching { legacyETagFile.delete() }
    if (remote == null) {
        Log.i(AR_LOG_TAG, "fetch: Storage metadata unavailable after download for ${cacheFile.name}; will refetch next launch")
    } else {
        Log.w(AR_LOG_TAG, "fetch: downloaded bytes do not match Storage md5Hash for ${cacheFile.name}; no validator recorded, will refetch next launch")
    }
}

/**
 * Whether there is any network to ask. Fails OPEN: if connectivity cannot be read (for instance the
 * permission is missing) the metadata read is attempted anyway, and that read fails safe on its own.
 */
private fun hasUsableNetwork(context: Context): Boolean = runCatching {
    val manager = context.getSystemService(ConnectivityManager::class.java) ?: return true
    val capabilities = manager.getNetworkCapabilities(manager.activeNetwork) ?: return false
    capabilities.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET)
}.getOrDefault(true)

private fun downloadUrlToFile(url: String, outFile: File): Boolean {
    // B87: try the AUTHENTICATED route first. `ModelSource` fetches the object through the
    // Storage SDK using this user's own Auth session, so `storage.rules` applies and no
    // download token is involved -- which is the precondition for taking the token out of the
    // public `properties/{id}` document. It returns false rather than throwing, so the HTTP
    // path below still runs for a non-Storage url, for a signed-out reader, or if the SDK
    // fetch fails. Read `ModelSource`'s header before changing this order.
    if (ModelSource.tryAuthenticatedDownload(url, outFile, MAX_CACHED_GLB_BYTES)) {
        return true
    }

    // Models should come from Firebase Storage; enforce HTTPS and a small allowlist to avoid
    // accidental cleartext/malicious redirects.
    var currentUrl = parseTrustedModelUrl(url) ?: run {
        Log.e(AR_LOG_TAG, "download: rejected by parseTrustedModelUrl allowlist - ${redactUrl(url)}")
        return false
    }

    repeat(4) {
        val connection = (currentUrl.openConnection() as? HttpURLConnection) ?: run {
            Log.e(AR_LOG_TAG, "download: openConnection was not an HttpURLConnection")
            return false
        }
        connection.connectTimeout = 15000
        connection.readTimeout = 20000
        connection.instanceFollowRedirects = false
        connection.doInput = true
        connection.useCaches = false
        try {
            connection.connect()
            val code = connection.responseCode
            if (code in 300..399) {
                val location = connection.getHeaderField("Location") ?: run {
                    Log.e(AR_LOG_TAG, "download: HTTP $code redirect with no Location header")
                    return false
                }
                val resolved = runCatching { currentUrl.toURI().resolve(location) }.getOrNull() ?: run {
                    Log.e(AR_LOG_TAG, "download: could not resolve redirect target")
                    return false
                }
                currentUrl = parseTrustedModelUrl(resolved.toString()) ?: run {
                    Log.e(AR_LOG_TAG, "download: redirect target rejected by allowlist - ${redactUrl(resolved.toString())}")
                    return false
                }
                return@repeat
            }
            if (code !in 200..299) {
                Log.e(AR_LOG_TAG, "download: HTTP $code from ${redactUrl(currentUrl.toString())}")
                return false
            }

            val declaredLength = connection.contentLengthLong
            if (declaredLength > 0 && declaredLength > MAX_CACHED_GLB_BYTES) {
                Log.e(AR_LOG_TAG, "download: Content-Length $declaredLength exceeds the $MAX_CACHED_GLB_BYTES byte cap")
                return false
            }

            connection.inputStream.use { input ->
                FileOutputStream(outFile).use { output ->
                    val buffer = ByteArray(DEFAULT_BUFFER_SIZE)
                    var total = 0L
                    while (true) {
                        val read = input.read(buffer)
                        if (read == -1) break
                        output.write(buffer, 0, read)
                        total += read
                        if (total > MAX_CACHED_GLB_BYTES) {
                            Log.e(AR_LOG_TAG, "download: stream exceeded the $MAX_CACHED_GLB_BYTES byte cap mid-transfer")
                            return false
                        }
                    }
                }
            }
            val finalLength = outFile.length()
            val ok = finalLength in 12..MAX_CACHED_GLB_BYTES
            if (!ok) {
                Log.e(AR_LOG_TAG, "download: finished but file is $finalLength bytes, outside 12..$MAX_CACHED_GLB_BYTES")
            } else {
                Log.i(AR_LOG_TAG, "download: ok, $finalLength bytes (declared $declaredLength)")
            }
            return ok
        } catch (ex: Exception) {
            // B36: this was `catch (_: Exception) { return false }` - every network/IO fault
            // vanished here, which is a large part of why the failure was undiagnosable.
            Log.e(AR_LOG_TAG, "download: exception fetching ${redactUrl(currentUrl.toString())}", ex)
            return false
        } finally {
            connection.disconnect()
        }
    }

    Log.e(AR_LOG_TAG, "download: exhausted 4 redirect hops without reaching a final response")
    return false
}

private fun sha256Hex(input: String): String {
    val digest = MessageDigest.getInstance("SHA-256")
        .digest(input.toByteArray(Charsets.UTF_8))
    val sb = StringBuilder(digest.size * 2)
    for (b in digest) {
        sb.append("%02x".format(b.toInt() and 0xFF))
    }
    return sb.toString()
}

private fun isGooglePlayServicesAvailable(context: Context): Boolean {
    return try {
        val appInfo = context.packageManager.getApplicationInfo("com.google.android.gms", 0)
        appInfo.enabled
    } catch (ex: PackageManager.NameNotFoundException) {
        false
    }
}

private suspend fun fetchInteriorRequestIdToken(): String? = suspendCancellableCoroutine { continuation ->
    val firebaseUser = FirebaseProvider.auth.currentUser
    if (firebaseUser == null) {
        continuation.resume(null)
        return@suspendCancellableCoroutine
    }
    firebaseUser.getIdToken(false)
        .addOnSuccessListener { result -> continuation.resume(result.token) }
        .addOnFailureListener { continuation.resume(null) }
}

private suspend fun notifyDirectorOfInteriorRequest(context: Context, propertyName: String, requestId: String) {
    val baseUrl = context.getString(R.string.philview_web_base_url).trim().trimEnd('/')
    val idToken = fetchInteriorRequestIdToken() ?: return
    runCatching {
        withContext(Dispatchers.IO) {
            val connection = (URL("$baseUrl/api/notify-role").openConnection() as HttpURLConnection).apply {
                requestMethod = "POST"
                connectTimeout = 15000
                readTimeout = 45000
                doOutput = true
                setRequestProperty("Content-Type", "application/json")
                setRequestProperty("Authorization", "Bearer $idToken")
            }
            val notification = JSONObject().apply {
                put("type", "interior_request")
                put("title", "New Interior Request")
                put("message", "A customer submitted an interior design for $propertyName.")
                // Opens THIS request's review card on web (notificationFocus.ts).
                put("relatedId", requestId)
            }
            val payload = JSONObject().apply {
                put("roles", JSONArray(listOf("director")))
                put("notification", notification)
            }
            connection.outputStream.use { stream -> stream.write(payload.toString().toByteArray()) }
            connection.responseCode
            connection.disconnect()
        }
    }
    // Non-fatal by design, mirrors DocumentRequestsScreen's notifyStaffOfDocumentRequest — the
    // submission itself already succeeded; staff not being pinged is not worth surfacing as an error.
}

/**
 * How far one tap turns the property (C34).
 *
 * 15 degrees is a deliberate middle: a full turn is 24 taps, which is tolerable, while a coarser
 * step makes it impossible to square the building up against a real wall -- and squaring it up is
 * most of why someone reaches for the control.
 */
private const val AR_ROTATION_STEP_DEGREES: Float = 15f

/**
 * One icon-only rotate control on the AR chrome.
 *
 * Hand-rolled rather than an `IconButton` on a Material surface for the same reason the rest of
 * this screen's chrome is: it sits over a live camera feed and has to stay legible against
 * whatever the camera happens to see.
 *
 * `clearAndSetSemantics` rather than `mergeDescendants`, which is documented in `DEVELOPER_GUIDE.md` as
 * compiling fine and silently doing nothing in this codebase -- an icon-only button that reports
 * no label is unusable with a screen reader and nothing about it looks wrong.
 */
@Composable
private fun ArRotateButton(
    icon: ImageVector,
    description: String,
    onClick: () -> Unit
) {
    Box(
        modifier = Modifier
            .clip(RectangleShape)
            .background(Color.White.copy(alpha = 0.14f))
            // 48dp: the platform minimum touch target. Sized rather than left to the icon,
            // because a control people tap repeatedly to line a building up is exactly the one
            // that must not be fiddly.
            .size(48.dp)
            .clickable(onClick = onClick)
            .clearAndSetSemantics { contentDescription = description },
        contentAlignment = Alignment.Center
    ) {
        Icon(
            imageVector = icon,
            contentDescription = null,
            tint = PhilviewWhite
        )
    }
}
