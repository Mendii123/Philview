package com.example.philview_mobile.rendering.filament

import android.content.Context
import android.view.MotionEvent
import android.view.ScaleGestureDetector
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.ui.graphics.Color
import com.example.philview_mobile.data.editor.ModelBinaryCache
import com.google.android.filament.utils.Manipulator
import com.example.philview_mobile.domain.editor.model.Bounds3D
import com.example.philview_mobile.domain.editor.model.CameraMode
import com.example.philview_mobile.domain.editor.model.EditMode
import com.example.philview_mobile.domain.editor.model.FloorModel
import com.example.philview_mobile.domain.editor.model.FloorPoint
import com.example.philview_mobile.domain.editor.model.FurnitureCatalogItem
import com.example.philview_mobile.domain.editor.model.FurniturePlacement
import com.example.philview_mobile.domain.editor.model.Polygon2D
import com.example.philview_mobile.domain.editor.model.Transform3D
import com.example.philview_mobile.domain.editor.model.Vec3
import com.example.philview_mobile.interaction.CollisionProfile
import com.example.philview_mobile.interaction.PlacementValidator
import com.example.philview_mobile.interaction.StaticCollisionZone
import com.example.philview_mobile.physics.EditorPhysicsWorld
import com.example.philview_mobile.physics.PhysicsPlacementSpec
import com.example.philview_mobile.util.floorLocalPlaneHit
import io.github.sceneview.SceneView
import io.github.sceneview.collision.HitResult
import io.github.sceneview.gesture.CameraGestureDetector
import io.github.sceneview.loaders.MaterialLoader
import io.github.sceneview.loaders.ModelLoader
import io.github.sceneview.math.Direction
import io.github.sceneview.math.Position
import io.github.sceneview.math.Rotation
import io.github.sceneview.math.Scale
import io.github.sceneview.math.Size
import io.github.sceneview.node.CameraNode
import io.github.sceneview.node.CubeNode
import io.github.sceneview.node.ModelNode
import io.github.sceneview.node.Node
import io.github.sceneview.utils.screenToRay
import java.nio.Buffer
import kotlin.math.abs
import kotlin.math.pow
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.launch

class FilamentEditorController(
    private val context: Context,
    private val scope: CoroutineScope,
    private val modelLoader: ModelLoader,
    private val materialLoader: MaterialLoader,
    private val placementValidator: PlacementValidator = PlacementValidator(),
    private val binaryCache: ModelBinaryCache = ModelBinaryCache(context),
    private val onPlacementSelected: (String?) -> Unit,
    private val onPlacementAdded: (String, String, Transform3D) -> Unit,
    private val onPlacementMoved: (String, Transform3D) -> Unit,
    private val onMessage: (String) -> Unit
) {
    val childNodes = mutableStateListOf<Node>()
    private val physicsWorld = createPhysicsWorldSafely()

    private var sceneView: SceneView? = null
    private var cameraNode: CameraNode? = null
    private var loadFloorJob: Job? = null
    private var loadPlacementsJob: Job? = null

    private var currentFloor: FloorModel? = null
    private var currentPlacements: List<FurniturePlacement> = emptyList()
    private var catalogById: Map<String, FurnitureCatalogItem> = emptyMap()
    private var selectedPlacementId: String? = null
    private var armedFurnitureId: String? = null
    private var editMode: EditMode = EditMode.Select
    private var cameraMode: CameraMode = CameraMode.PerspectiveOrbit

    private var floorNode: ModelNode? = null
    private val placementNodes = linkedMapOf<String, ModelNode>()
    private val placementCollisionProfiles = linkedMapOf<String, CollisionProfile>()
    private var selectionNode: CubeNode? = null
    private var runtimeFloorBounds: Bounds3D? = null
    private var runtimeBlockedAreas: List<Polygon2D> = emptyList()
    private var runtimeCollisionBlockers: List<StaticCollisionZone> = emptyList()
    private val runtimeFloorSurfaces = linkedMapOf<Int, FloorSurface>()
    private val runtimeBlockers = linkedMapOf<Int, StaticBlocker>()
    private val runtimeFurnitureContactOffsets = linkedMapOf<String, Float>()
    private val runtimeFurnitureCollisionProfiles = linkedMapOf<String, CollisionProfile>()

    private var dragState: DragState? = null
    private var lastTapPosition: Pair<Float, Float>? = null
    private var touchDownPlacementId: String? = null
    private var topViewTargetX = 0f
    private var topViewTargetZ = 0f
    private var topViewHalfExtent = 4f

    private val topViewScaleDetector = ScaleGestureDetector(
        context,
        object : ScaleGestureDetector.SimpleOnScaleGestureListener() {
            override fun onScale(detector: ScaleGestureDetector): Boolean {
                if (cameraMode != CameraMode.TopDownOrtho) return false
                val adjustedScaleFactor = detector.scaleFactor
                    .coerceAtLeast(0.01f)
                    .pow(TOP_VIEW_PINCH_ZOOM_SENSITIVITY)
                topViewHalfExtent = (topViewHalfExtent / adjustedScaleFactor).coerceIn(1.5f, 20f)
                applyTopDownCamera()
                return true
            }
        }
    )

    fun bindScene(sceneView: SceneView, cameraNode: CameraNode) {
        this.sceneView = sceneView
        this.cameraNode = cameraNode
    }

    fun updateContent(
        floor: FloorModel?,
        placements: List<FurniturePlacement>,
        catalog: List<FurnitureCatalogItem>,
        selectedPlacementId: String?,
        armedFurnitureId: String?,
        editMode: EditMode,
        cameraMode: CameraMode
    ) {
        catalogById = catalog.associateBy { it.furnitureId }
        this.armedFurnitureId = armedFurnitureId
        val editModeChanged = this.editMode != editMode
        this.editMode = editMode
        val floorChanged = currentFloor?.floorId != floor?.floorId
        val placementsChanged = currentPlacements != placements
        val selectionChanged = this.selectedPlacementId != selectedPlacementId
        val previousCameraMode = this.cameraMode
        val cameraModeChanged = previousCameraMode != cameraMode

        this.selectedPlacementId = selectedPlacementId
        this.cameraMode = cameraMode
        currentPlacements = placements

        if (floorChanged) {
            currentFloor = floor
            loadFloor(floor)
            return
        }

        if (placementsChanged) {
            syncPlacements()
        }
        if (selectionChanged) {
            syncSelectionHighlight()
        }
        if (cameraModeChanged) {
            val preservePerspectivePose =
                previousCameraMode != CameraMode.TopDownOrtho &&
                    cameraMode != CameraMode.TopDownOrtho
            applyCameraMode(
                forceReset = !preservePerspectivePose,
                preserveCurrentPerspectivePose = preservePerspectivePose
            )
        }
        if (editModeChanged && editMode != EditMode.Move) {
            dragState?.let { cancelDrag(it) }
            dragState = null
        }
    }

    fun resetCamera() {
        applyCameraMode(forceReset = true, preserveCurrentPerspectivePose = false)
    }

    fun onFrame(frameTimeNanos: Long) {
        val world = physicsWorld ?: return
        if (placementNodes.isEmpty()) return
        val transforms = world.step(frameTimeNanos)
        transforms.forEach { (placementId, transform) ->
            val node = placementNodes[placementId] ?: return@forEach
            val placement = currentPlacements.firstOrNull { it.placementId == placementId } ?: return@forEach
            val catalogItem = catalogById[placement.furnitureId] ?: return@forEach
            val floorContactOffsetY = resolveFurnitureFloorContactOffset(
                placement = placement.copy(localTransform = transform),
                catalogItem = catalogItem,
                node = node
            )
            applyTransform(node, transform, floorContactOffsetY)
            if (placementId == selectedPlacementId) {
                syncSelectionHighlight()
            }
        }
    }

    fun release() {
        loadFloorJob?.cancel()
        loadPlacementsJob?.cancel()
        clearScene()
        physicsWorld?.close()
        sceneView = null
        cameraNode = null
        dragState = null
    }

    fun focusPlacement(placementId: String?) {
        val node = placementId?.let { placementNodes[it] } ?: return
        if (cameraMode == CameraMode.TopDownOrtho) {
            topViewTargetX = node.position.x
            topViewTargetZ = node.position.z
            applyTopDownCamera()
            return
        }
        setPerspectiveCamera(
            target = Position(node.worldPosition.x, node.worldPosition.y, node.worldPosition.z)
        )
    }

    fun handleTouchEvent(
        event: MotionEvent,
        hitResult: HitResult?
    ): Boolean {
        val floor = currentFloor ?: return false
        val hitPlacementId = resolvePlacementId(hitResult?.node)

        if (cameraMode == CameraMode.TopDownOrtho) {
            topViewScaleDetector.onTouchEvent(event)
        }

        when (event.actionMasked) {
            MotionEvent.ACTION_DOWN -> {
                lastTapPosition = event.x to event.y
                touchDownPlacementId = hitPlacementId
                if (isMoveModeEnabled() && hitPlacementId != null) {
                    onPlacementSelected(hitPlacementId)
                    prepareDrag(hitPlacementId)
                    return true
                }
                if (cameraMode == CameraMode.TopDownOrtho) {
                    return true
                }
            }

            MotionEvent.ACTION_POINTER_DOWN -> {
                dragState?.let { state ->
                    finishDrag(state)
                    dragState = null
                }
                touchDownPlacementId = null
                return cameraMode == CameraMode.TopDownOrtho
            }

            MotionEvent.ACTION_MOVE -> {
                dragState?.let { state ->
                    if (updateDrag(state, event.x, event.y)) {
                        return true
                    }
                }
                if (cameraMode == CameraMode.TopDownOrtho && event.pointerCount == 1) {
                    val previous = lastTapPosition
                    if (previous != null) {
                        val dx = event.x - previous.first
                        val dy = event.y - previous.second
                        panTopDownCamera(dx, dy)
                        lastTapPosition = event.x to event.y
                    }
                    return true
                }
            }

            MotionEvent.ACTION_UP -> {
                val tappedPlacementId = hitPlacementId ?: touchDownPlacementId
                dragState?.let { state ->
                    finishDrag(state)
                    dragState = null
                    touchDownPlacementId = null
                    lastTapPosition = null
                    return true
                }
                if (movementIsTap(event) && tappedPlacementId == null && armedFurnitureId != null) {
                    placeFurnitureAtTap(floor = floor, x = event.x, y = event.y)
                    touchDownPlacementId = null
                    lastTapPosition = null
                    return true
                }
                if (event.pointerCount <= 1 && movementIsTap(event)) {
                    onPlacementSelected(tappedPlacementId)
                    touchDownPlacementId = null
                    lastTapPosition = null
                    return true
                }
                lastTapPosition = null
                touchDownPlacementId = null
            }

            MotionEvent.ACTION_CANCEL -> {
                dragState?.let { cancelDrag(it) }
                dragState = null
                lastTapPosition = null
                touchDownPlacementId = null
                if (cameraMode == CameraMode.TopDownOrtho) {
                    return true
                }
            }
        }
        return false
    }

    private fun loadFloor(floor: FloorModel?) {
        loadFloorJob?.cancel()
        clearScene()
        currentFloor = floor
        if (floor == null) return

        loadFloorJob = scope.launch {
            val node = loadModelNode(floor.editorModelUri, cacheBucket = "property_floor_models")
            if (currentFloor?.floorId != floor.floorId) {
                node?.destroy()
                return@launch
            }
            if (node == null) {
                onMessage("Unable to load ${floor.floorName}.")
                return@launch
            }

            node.name = floor.floorId
            node.position = Position(0f, floor.elevationMeters, 0f)
            node.isTouchable = false
            node.isShadowCaster = true
            node.isShadowReceiver = true
            configureFloorCollisionNodes(node)
            floorNode = node
            runtimeFloorBounds = computeLocalBounds(node)
            runtimeBlockers.clear()
            runtimeCollisionBlockers = buildRuntimeBlockedAreas(node, floor).also { blockers ->
                blockers.forEach { blocker ->
                    runtimeBlockers[blocker.entity] = blocker
                }
            }.map { blocker ->
                StaticCollisionZone(
                    footprint = blocker.footprint,
                    minY = blocker.minY,
                    maxY = blocker.maxY
                )
            }
            runtimeBlockedAreas = runtimeCollisionBlockers.map { it.footprint }
            runtimeFloorSurfaces.clear()
            buildRuntimeFloorSurfaces(node).forEach { surface ->
                runtimeFloorSurfaces[surface.entity] = surface
            }
            rebuildPhysicsStatics()
            childNodes += node

            resetTopDownTarget()
            applyCameraMode(forceReset = true, preserveCurrentPerspectivePose = false)
            syncPlacements()
        }
    }

    private fun syncPlacements() {
        loadPlacementsJob?.cancel()
        clearPlacementNodes()
        val activeFloor = currentFloor ?: return
        val parentNode = floorNode ?: return

        loadPlacementsJob = scope.launch {
            for (placement in currentPlacements) {
                val catalogItem = catalogById[placement.furnitureId] ?: continue
                val node = loadModelNode(
                    catalogItem.modelUri,
                    cacheBucket = "property_furniture_models",
                    version = catalogItem.versionToken
                ) ?: continue
                if (currentFloor?.floorId != activeFloor.floorId) {
                    node.destroy()
                    return@launch
                }
                node.name = placement.placementId
                node.parent = parentNode
                node.isTouchable = true
                val floorContactOffsetY = resolveFurnitureFloorContactOffset(placement, catalogItem, node)
                val collisionProfile = resolveFurnitureCollisionProfile(catalogItem, node, floorContactOffsetY)
                applyTransform(node, placement.localTransform, floorContactOffsetY)
                placementNodes[placement.placementId] = node
                placementCollisionProfiles[placement.placementId] = collisionProfile
            }
            rebuildPhysicsPlacements()
            syncSelectionHighlight()
        }
    }

    private fun syncSelectionHighlight() {
        selectionNode?.destroy()
        selectionNode = null
        val selectedId = selectedPlacementId ?: return
        val placement = currentPlacements.firstOrNull { it.placementId == selectedId } ?: return
        val catalogItem = catalogById[placement.furnitureId] ?: return
        val parentNode = floorNode ?: return
        val floorContactOffsetY = resolveFurnitureFloorContactOffset(
            placement = placement,
            catalogItem = catalogItem,
            node = placementNodes[selectedId]
        )
        val material = materialLoader.createColorInstance(Color(0x663B82F6))
        val scaleFactor = placement.localTransform.scale.x.coerceAtLeast(0.1f)
        selectionNode = CubeNode(
            engine = modelLoader.engine,
            size = Size(
                catalogItem.footprintWidthMeters * scaleFactor,
                0.04f,
                catalogItem.footprintDepthMeters * scaleFactor
            ),
            materialInstance = material
        ).apply {
            parent = parentNode
            isTouchable = false
            position = Position(
                placement.localTransform.position.x,
                floorOffsetY(placement.localTransform, floorContactOffsetY) + 0.02f,
                placement.localTransform.position.z
            )
            rotation = Rotation(
                placement.localTransform.rotationEulerDeg.x,
                placement.localTransform.rotationEulerDeg.y,
                placement.localTransform.rotationEulerDeg.z
            )
        }
    }

    private fun prepareDrag(placementId: String) {
        val placement = currentPlacements.firstOrNull { it.placementId == placementId } ?: return
        val catalogItem = catalogById[placement.furnitureId] ?: return
        val floorContactOffsetY = resolveFurnitureFloorContactOffset(
            placement = placement,
            catalogItem = catalogItem,
            node = placementNodes[placementId]
        )
        dragState = DragState(
            placementId = placementId,
            furnitureId = placement.furnitureId,
            startTransform = placement.localTransform,
            currentTransform = placement.localTransform,
            floorContactOffsetY = floorContactOffsetY,
            collisionProfile = placementCollisionProfiles[placementId]
        )
    }

    private fun updateDrag(
        dragState: DragState,
        screenX: Float,
        screenY: Float
    ): Boolean {
        val floor = currentFloor ?: return false
        val node = placementNodes[dragState.placementId] ?: return false
        val localHit = screenToFloorLocal(screenX, screenY, floor) ?: return false
        val catalogItem = catalogById[dragState.furnitureId] ?: return false
        val targetTransform = placementValidator.snapTransform(
            dragState.currentTransform.copy(
                position = Vec3(localHit.x, localHit.y, localHit.z)
            )
        )
        val resolvedTransform = placementValidator.resolveDragTransform(
            floor = floor,
            startTransform = dragState.currentTransform,
            targetTransform = targetTransform,
            candidateCatalogItem = catalogItem,
            siblingPlacements = currentPlacements.filterNot { it.placementId == dragState.placementId },
            catalogById = catalogById,
            runtimeBounds = runtimeFloorBounds,
            runtimeBlockedAreas = runtimeBlockedAreas,
            runtimeBlockers = runtimeCollisionBlockers,
            candidateCollisionProfile = dragState.collisionProfile,
            siblingCollisionProfiles = placementCollisionProfiles.filterKeys { it != dragState.placementId }
        )
        val physicsResolvedTransform = physicsWorld?.resolveMotion(
            placementId = dragState.placementId,
            targetTransform = resolvedTransform
        )
        val finalTransform = physicsResolvedTransform ?: resolveRuntimeCollisionTransform(
            node = node,
            placementId = dragState.placementId,
            startTransform = dragState.currentTransform,
            targetTransform = resolvedTransform,
            floorContactOffsetY = dragState.floorContactOffsetY
        )
        if (finalTransform == dragState.currentTransform) {
            return true
        }
        dragState.currentTransform = finalTransform
        physicsWorld?.applyTransform(
            placementId = dragState.placementId,
            transform = finalTransform,
            activate = true
        )
        applyTransform(node, finalTransform, dragState.floorContactOffsetY)
        syncSelectionHighlight()
        return true
    }

    private fun finishDrag(dragState: DragState) {
        if (dragState.currentTransform != dragState.startTransform) {
            onPlacementMoved(dragState.placementId, dragState.currentTransform)
        }
    }

    private fun cancelDrag(dragState: DragState) {
        val node = placementNodes[dragState.placementId] ?: return
        physicsWorld?.applyTransform(
            placementId = dragState.placementId,
            transform = dragState.startTransform
        )
        applyTransform(node, dragState.startTransform, dragState.floorContactOffsetY)
        syncSelectionHighlight()
    }

    private fun placeFurnitureAtTap(
        floor: FloorModel,
        x: Float,
        y: Float
    ) {
        val furnitureId = armedFurnitureId ?: return
        val catalogItem = catalogById[furnitureId] ?: return
        val localHit = screenToFloorLocal(x, y, floor) ?: run {
            onMessage("Tap inside the active floor to place furniture.")
            return
        }
        val transform = placementValidator.snapTransform(
            Transform3D(
                position = Vec3(localHit.x, localHit.y, localHit.z),
                rotationEulerDeg = Vec3(0f, 0f, 0f),
                scale = Vec3(
                    catalogItem.scaleRange.default,
                    catalogItem.scaleRange.default,
                    catalogItem.scaleRange.default
                )
            )
        )
        val collisionProfile = runtimeFurnitureCollisionProfiles[furnitureId] ?: defaultCollisionProfile(catalogItem)
        val validatorResolvedTransform = placementValidator.findNearestValidTransform(
            floor = floor,
            desiredTransform = transform,
            candidateCatalogItem = catalogItem,
            siblingPlacements = currentPlacements,
            catalogById = catalogById,
            runtimeBounds = runtimeFloorBounds,
            runtimeBlockedAreas = runtimeBlockedAreas,
            runtimeBlockers = runtimeCollisionBlockers,
            candidateCollisionProfile = collisionProfile,
            siblingCollisionProfiles = placementCollisionProfiles
        )
        if (validatorResolvedTransform == null) {
            val validation = placementValidator.validate(
                floor = floor,
                candidateTransform = transform,
                candidateCatalogItem = catalogItem,
                siblingPlacements = currentPlacements,
                catalogById = catalogById,
                runtimeBounds = runtimeFloorBounds,
                runtimeBlockedAreas = runtimeBlockedAreas,
                runtimeBlockers = runtimeCollisionBlockers,
                candidateCollisionProfile = collisionProfile,
                siblingCollisionProfiles = placementCollisionProfiles
            )
            onMessage(validation.reason ?: "That placement is not allowed.")
            return
        }
        val physicsResolvedTransform = physicsWorld?.findNearestValidTransform(
            placementSpec = PhysicsPlacementSpec(
                placementId = "preview_$furnitureId",
                transform = validatorResolvedTransform,
                collisionProfile = collisionProfile
            ),
            desiredTransform = validatorResolvedTransform
        )
        val resolvedTransform = physicsResolvedTransform ?: validatorResolvedTransform
        if (resolvedTransform != transform) {
            onMessage("Placed nearby to avoid a collision.")
        }
        onPlacementAdded(floor.floorId, furnitureId, resolvedTransform)
    }

    private fun applyCameraMode(forceReset: Boolean, preserveCurrentPerspectivePose: Boolean = false) {
        when (cameraMode) {
            CameraMode.PerspectiveOrbit -> applyPerspectiveCamera(
                forceReset = forceReset,
                panOnly = false,
                preserveCurrentPose = preserveCurrentPerspectivePose
            )
            CameraMode.PerspectivePan -> applyPerspectiveCamera(
                forceReset = forceReset,
                panOnly = true,
                preserveCurrentPose = preserveCurrentPerspectivePose
            )
            CameraMode.TopDownOrtho -> {
                if (forceReset) resetTopDownTarget()
                applyTopDownCamera()
            }
        }
    }

    private fun applyPerspectiveCamera(
        forceReset: Boolean,
        panOnly: Boolean,
        preserveCurrentPose: Boolean
    ) {
        val scene = sceneView ?: return
        val existingManipulator = scene.cameraManipulator as? TunedOrbitCameraManipulator
        if (preserveCurrentPose && existingManipulator != null) {
            existingManipulator.setPanOnly(panOnly)
            return
        }
        if (forceReset || scene.cameraManipulator == null) {
            setPerspectiveCamera(
                target = defaultFloorTarget(),
                panOnly = panOnly
            )
            return
        }
        existingManipulator?.setPanOnly(panOnly)
    }

    private fun configureFloorCollisionNodes(floorRoot: ModelNode) {
        floorRoot.renderableNodes.forEach { renderable ->
            renderable.updateCollisionShape()
            renderable.isTouchable = false
            renderable.isHittable = true
        }
    }

    private fun setPerspectiveCamera(
        target: Position,
        panOnly: Boolean = cameraMode == CameraMode.PerspectivePan
    ) {
        val floor = currentFloor ?: return
        val bounds = runtimeFloorBounds ?: floor.renderBounds
        val camera = cameraNode ?: return
        val view = sceneView ?: return
        val extentX = bounds.max.x - bounds.min.x
        val extentZ = bounds.max.z - bounds.min.z
        val extentY = bounds.max.y - bounds.min.y
        val home = Position(
            target.x + extentX * 0.6f,
            floor.elevationMeters + maxOf(3.5f, extentY * 1.8f),
            target.z + extentZ * 1.1f
        )
        camera.lookAt(home, target, Direction(y = 1f))
        val aspectRatio = (view.width.takeIf { it > 0 } ?: 1).toDouble() / (view.height.takeIf { it > 0 } ?: 1).toDouble()
        camera.setProjection(
            45.0,
            aspectRatio.coerceAtLeast(0.5),
            0.05,
            200.0,
            com.google.android.filament.Camera.Fov.VERTICAL
        )
        val viewportWidth = view.width.takeIf { it > 0 } ?: 1
        val viewportHeight = view.height.takeIf { it > 0 } ?: 1
        val manipulator = Manipulator.Builder()
            .viewport(viewportWidth, viewportHeight)
            .targetPosition(target.x, floor.elevationMeters, target.z)
            .orbitHomePosition(home.x, home.y, home.z)
            .upVector(0f, 1f, 0f)
            .groundPlane(0f, 1f, 0f, -floor.elevationMeters)
            .orbitSpeed(0.005f, 0.005f)
            .zoomSpeed(0.05f)
            .build(Manipulator.Mode.ORBIT)
        view.cameraManipulator = TunedOrbitCameraManipulator(
            manipulator = manipulator,
            panOnly = panOnly,
            orbitSensitivity = ORBIT_SENSITIVITY,
            panSensitivity = PAN_SENSITIVITY,
            zoomSensitivity = PINCH_ZOOM_SENSITIVITY
        )
    }

    private fun resetTopDownTarget() {
        val target = defaultFloorTarget()
        topViewTargetX = target.x
        topViewTargetZ = target.z
        val bounds = runtimeFloorBounds ?: currentFloor?.renderBounds
        topViewHalfExtent = bounds?.let {
            val width = abs(it.max.x - it.min.x)
            val depth = abs(it.max.z - it.min.z)
            maxOf(width, depth) * 0.65f
        }?.coerceIn(2.5f, 12f) ?: 4f
    }

    private fun applyTopDownCamera() {
        val camera = cameraNode ?: return
        val scene = sceneView ?: return
        val floor = currentFloor ?: return
        scene.cameraManipulator = null
        val aspect = (scene.width.takeIf { it > 0 } ?: 1).toDouble() / (scene.height.takeIf { it > 0 } ?: 1).toDouble()
        val halfWidth = topViewHalfExtent * aspect.toFloat()
        camera.lookAt(
            Position(topViewTargetX, floor.elevationMeters + 12f, topViewTargetZ),
            Position(topViewTargetX, floor.elevationMeters, topViewTargetZ),
            Direction(z = -1f)
        )
        camera.setProjection(
            com.google.android.filament.Camera.Projection.ORTHO,
            -halfWidth.toDouble(),
            halfWidth.toDouble(),
            -topViewHalfExtent.toDouble(),
            topViewHalfExtent.toDouble(),
            0.1,
            60.0
        )
    }

    private fun panTopDownCamera(deltaX: Float, deltaY: Float) {
        val scene = sceneView ?: return
        if (scene.width <= 0 || scene.height <= 0) return
        val aspect = scene.width.toFloat() / scene.height.toFloat()
        val worldPerPixelX = (topViewHalfExtent * 2f * aspect) / scene.width.toFloat()
        val worldPerPixelZ = (topViewHalfExtent * 2f) / scene.height.toFloat()
        topViewTargetX -= deltaX * worldPerPixelX * TOP_VIEW_PAN_SENSITIVITY
        topViewTargetZ -= deltaY * worldPerPixelZ * TOP_VIEW_PAN_SENSITIVITY
        applyTopDownCamera()
    }

    private fun defaultFloorTarget(): Position {
        val floor = currentFloor ?: return Position(0f, 0f, 0f)
        val bounds = runtimeFloorBounds ?: floor.renderBounds
        val centerX = (bounds.min.x + bounds.max.x) * 0.5f
        val centerZ = (bounds.min.z + bounds.max.z) * 0.5f
        return Position(centerX, floor.elevationMeters + 0.4f, centerZ)
    }

    private fun screenToFloorLocal(
        screenX: Float,
        screenY: Float,
        floor: FloorModel
    ): Vec3? {
        val view = sceneView?.view ?: return null
        val ray = view.screenToRay(screenX, screenY)
        resolveRaisedFloorHit(ray, floor)?.let { return it }
        // B88: the plane hit is floor-LOCAL (y = 0), like the raised-surface hit above. It used to
        // return the floor's world elevation here, floating upper-floor items a whole storey.
        return floorLocalPlaneHit(
            origin = Vec3(ray.origin.x, ray.origin.y, ray.origin.z),
            direction = Vec3(ray.direction.x, ray.direction.y, ray.direction.z),
            floorElevationMeters = floor.elevationMeters
        )
    }

    private suspend fun loadModelNode(
        modelUri: String,
        cacheBucket: String,
        // B69: opaque cache-busting token. Blank for property floors, whose models are not keyed
        // by a catalog row; the furniture path passes the item's version so a re-upload is picked
        // up instead of the stale file being served forever.
        version: String = ""
    ): ModelNode? {
        val instance = when {
            modelUri.endsWith(".glb", ignoreCase = true) || modelUri.contains(".glb?", ignoreCase = true) -> {
                val buffer = binaryCache.loadByteBuffer(modelUri, cacheBucket, version = version) ?: return null
                createModelInstance(buffer)
            }

            else -> modelLoader.loadModelInstance(modelUri)
        } ?: return null

        return ModelNode(
            modelInstance = instance,
            autoAnimate = true,
            scaleToUnits = null,
            centerOrigin = null
        )
    }

    private fun createModelInstance(buffer: Buffer) = modelLoader.createModelInstance(buffer)

    private fun rebuildPhysicsStatics() {
        val world = physicsWorld ?: return
        val floor = currentFloor ?: return
        val bounds = runtimeFloorBounds ?: floor.renderBounds
        val floorHeight = (bounds.max.y - bounds.min.y).coerceAtLeast(DEFAULT_PHYSICS_BLOCKER_HEIGHT_METERS)
        val staticZones = buildList {
            addAll(runtimeCollisionBlockers)
            floor.blockedAreas.forEach { polygon ->
                add(
                    StaticCollisionZone(
                        footprint = polygon,
                        minY = bounds.min.y,
                        maxY = bounds.min.y + floorHeight
                    )
                )
            }
        }
        world.rebuildStaticColliders(bounds, staticZones)
    }

    private fun rebuildPhysicsPlacements() {
        val world = physicsWorld ?: return
        val specs = currentPlacements.mapNotNull { placement ->
            val profile = placementCollisionProfiles[placement.placementId]
                ?: catalogById[placement.furnitureId]?.let(::defaultCollisionProfile)
                ?: return@mapNotNull null
            PhysicsPlacementSpec(
                placementId = placement.placementId,
                transform = placement.localTransform,
                collisionProfile = profile
            )
        }
        world.syncPlacementBodies(specs)
    }

    private fun computeLocalBounds(node: ModelNode): Bounds3D {
        val center = node.center
        val half = node.halfExtent
        return Bounds3D(
            min = Vec3(center.x - half.x, center.y - half.y, center.z - half.z),
            max = Vec3(center.x + half.x, center.y + half.y, center.z + half.z)
        )
    }

    private fun resolveFurnitureFloorContactOffset(
        placement: FurniturePlacement,
        catalogItem: FurnitureCatalogItem,
        node: ModelNode?
    ): Float {
        runtimeFurnitureContactOffsets[placement.furnitureId]?.let { return it }
        val explicitOffset = catalogItem.floorContactOffsetY
        if (abs(explicitOffset) > CONTACT_OFFSET_EPSILON_METERS) {
            runtimeFurnitureContactOffsets[placement.furnitureId] = explicitOffset
            return explicitOffset
        }
        val modelNode = node ?: return explicitOffset
        val bounds = computeLocalBounds(modelNode)
        val derivedOffset = -bounds.min.y
        runtimeFurnitureContactOffsets[placement.furnitureId] = derivedOffset
        return derivedOffset
    }

    private fun resolveFurnitureCollisionProfile(
        catalogItem: FurnitureCatalogItem,
        node: ModelNode?,
        floorContactOffsetY: Float
    ): CollisionProfile {
        runtimeFurnitureCollisionProfiles[catalogItem.furnitureId]?.let { return it }
        val modelNode = node ?: return defaultCollisionProfile(catalogItem)
        val bounds = computeLocalBounds(modelNode)
        val profile = CollisionProfile(
            localFootprint = Polygon2D(
                points = listOf(
                    FloorPoint(bounds.min.x, bounds.min.z),
                    FloorPoint(bounds.max.x, bounds.min.z),
                    FloorPoint(bounds.max.x, bounds.max.z),
                    FloorPoint(bounds.min.x, bounds.max.z)
                )
            ),
            bottomOffsetY = maxOf(0f, bounds.min.y + floorContactOffsetY),
            topOffsetY = maxOf(bounds.max.y + floorContactOffsetY, 0.05f)
        )
        runtimeFurnitureCollisionProfiles[catalogItem.furnitureId] = profile
        return profile
    }

    private fun defaultCollisionProfile(catalogItem: FurnitureCatalogItem): CollisionProfile {
        val halfWidth = catalogItem.footprintWidthMeters * 0.5f
        val halfDepth = catalogItem.footprintDepthMeters * 0.5f
        return CollisionProfile(
            localFootprint = Polygon2D(
                points = listOf(
                    FloorPoint(-halfWidth, -halfDepth),
                    FloorPoint(halfWidth, -halfDepth),
                    FloorPoint(halfWidth, halfDepth),
                    FloorPoint(-halfWidth, halfDepth)
                )
            ),
            bottomOffsetY = 0f,
            topOffsetY = catalogItem.heightMeters.coerceAtLeast(0.05f)
        )
    }

    private fun resolveRaisedFloorHit(
        ray: dev.romainguy.kotlin.math.Ray,
        floor: FloorModel
    ): Vec3? {
        val scene = sceneView ?: return null
        val floorRoot = floorNode ?: return null
        if (runtimeFloorSurfaces.isEmpty()) return null

        val hits = scene.collisionSystem.hitTest(ray)
        for (hit in hits) {
            if (resolveStaticBlocker(hit.node) != null) {
                return null
            }
            val surface = resolveFloorSurface(hit.node) ?: continue
            val worldY = floor.elevationMeters + surface.topY
            val directionY = ray.direction.y.takeIf { abs(it) > 0.0001f } ?: continue
            val distance = (worldY - ray.origin.y) / directionY
            if (distance < 0f) continue

            val worldPoint = Position(
                x = ray.origin.x + ray.direction.x * distance,
                y = worldY,
                z = ray.origin.z + ray.direction.z * distance
            )
            val localPoint = floorRoot.getLocalPosition(worldPoint)
            if (!pointInPolygon(FloorPoint(localPoint.x, localPoint.z), surface.footprint)) {
                continue
            }
            return Vec3(localPoint.x, surface.topY, localPoint.z)
        }
        return null
    }

    private fun buildRuntimeBlockedAreas(
        floorRoot: ModelNode,
        floor: FloorModel
    ): List<StaticBlocker> {
        val floorArea = polygonArea(runtimeFloorBounds?.toPolygon() ?: floor.editableArea).coerceAtLeast(0.01f)
        return floorRoot.renderableNodes.mapNotNull { renderable ->
            renderableToBlockedArea(renderable, floorRoot, floorArea)
        }
    }

    private fun renderableToBlockedArea(
        renderable: ModelNode.RenderableNode,
        floorRoot: ModelNode,
        floorArea: Float
    ): StaticBlocker? {
        val lowerName = renderable.name?.lowercase().orEmpty()
        if (NON_BLOCKER_NAME_HINTS.any { it in lowerName }) {
            return null
        }

        val bounds = renderable.axisAlignedBoundingBox
        val center = bounds.center
        val half = bounds.halfExtent
        val minX = center[0] - half[0]
        val maxX = center[0] + half[0]
        val minY = center[1] - half[1]
        val maxY = center[1] + half[1]
        val minZ = center[2] - half[2]
        val maxZ = center[2] + half[2]

        val bottomCorners = listOf(
            io.github.sceneview.math.Position(minX, minY, minZ),
            io.github.sceneview.math.Position(maxX, minY, minZ),
            io.github.sceneview.math.Position(maxX, minY, maxZ),
            io.github.sceneview.math.Position(minX, minY, maxZ)
        ).map { point ->
            floorRoot.getLocalPosition(renderable.getWorldPosition(point))
        }
        val allCorners = listOf(
            io.github.sceneview.math.Position(minX, minY, minZ),
            io.github.sceneview.math.Position(maxX, minY, minZ),
            io.github.sceneview.math.Position(maxX, minY, maxZ),
            io.github.sceneview.math.Position(minX, minY, maxZ),
            io.github.sceneview.math.Position(minX, maxY, minZ),
            io.github.sceneview.math.Position(maxX, maxY, minZ),
            io.github.sceneview.math.Position(maxX, maxY, maxZ),
            io.github.sceneview.math.Position(minX, maxY, maxZ)
        ).map { point ->
            floorRoot.getLocalPosition(renderable.getWorldPosition(point))
        }

        val minLocalY = allCorners.minOfOrNull { it.y } ?: return null
        val maxLocalY = allCorners.maxOfOrNull { it.y } ?: return null
        val polygon = Polygon2D(bottomCorners.map { FloorPoint(it.x, it.z) })
        val area = polygonArea(polygon)
        if (area < MIN_BLOCKER_AREA_SQM) {
            return null
        }

        val edgeA = edgeLength(polygon.points[0], polygon.points[1])
        val edgeB = edgeLength(polygon.points[1], polygon.points[2])
        val thickness = minOf(edgeA, edgeB)
        val height = maxLocalY - minLocalY
        val touchesFloor = minLocalY <= FLOOR_CONTACT_TOLERANCE_METERS &&
            maxLocalY >= MIN_BLOCKER_HEIGHT_METERS
        if (!touchesFloor) {
            return null
        }

        val isLargeShell = area >= floorArea * MAX_BLOCKER_FLOOR_COVERAGE_RATIO &&
            thickness > MAX_THIN_BLOCKER_THICKNESS_METERS
        if (isLargeShell) {
            return null
        }

        val matchesNameHint = OBSTACLE_NAME_HINTS.any { it in lowerName }
        val matchesGeometryHeuristic = height >= MIN_BLOCKER_HEIGHT_METERS &&
            (thickness <= MAX_THIN_BLOCKER_THICKNESS_METERS || area <= MAX_COMPACT_BLOCKER_AREA_SQM)

        return StaticBlocker(
            entity = renderable.entity,
            footprint = polygon,
            minY = minLocalY,
            maxY = maxLocalY
        ).takeIf { matchesNameHint || matchesGeometryHeuristic }
    }

    private fun buildRuntimeFloorSurfaces(
        floorRoot: ModelNode
    ): List<FloorSurface> {
        return floorRoot.renderableNodes.mapNotNull { renderable ->
            renderableToFloorSurface(renderable, floorRoot)
        }
    }

    private fun renderableToFloorSurface(
        renderable: ModelNode.RenderableNode,
        floorRoot: ModelNode
    ): FloorSurface? {
        val lowerName = renderable.name?.lowercase().orEmpty()
        if (OBSTACLE_NAME_HINTS.any { it in lowerName }) {
            return null
        }

        val bounds = renderable.axisAlignedBoundingBox
        val center = bounds.center
        val half = bounds.halfExtent
        val minX = center[0] - half[0]
        val maxX = center[0] + half[0]
        val minY = center[1] - half[1]
        val maxY = center[1] + half[1]
        val minZ = center[2] - half[2]
        val maxZ = center[2] + half[2]

        val bottomCorners = listOf(
            Position(minX, minY, minZ),
            Position(maxX, minY, minZ),
            Position(maxX, minY, maxZ),
            Position(minX, minY, maxZ)
        ).map { point ->
            floorRoot.getLocalPosition(renderable.getWorldPosition(point))
        }
        val allCorners = listOf(
            Position(minX, minY, minZ),
            Position(maxX, minY, minZ),
            Position(maxX, minY, maxZ),
            Position(minX, minY, maxZ),
            Position(minX, maxY, minZ),
            Position(maxX, maxY, minZ),
            Position(maxX, maxY, maxZ),
            Position(minX, maxY, maxZ)
        ).map { point ->
            floorRoot.getLocalPosition(renderable.getWorldPosition(point))
        }

        val minLocalY = allCorners.minOfOrNull { it.y } ?: return null
        val maxLocalY = allCorners.maxOfOrNull { it.y } ?: return null
        val topY = maxLocalY
        val height = maxLocalY - minLocalY
        val footprint = Polygon2D(bottomCorners.map { FloorPoint(it.x, it.z) })
        val area = polygonArea(footprint)
        if (area < MIN_FLOOR_SURFACE_AREA_SQM) {
            return null
        }

        val edgeA = edgeLength(footprint.points[0], footprint.points[1])
        val edgeB = edgeLength(footprint.points[1], footprint.points[2])
        val thickness = minOf(edgeA, edgeB)
        val matchesSurfaceName = WALKABLE_SURFACE_NAME_HINTS.any { it in lowerName } ||
            ELEVATED_SURFACE_NAME_HINTS.any { it in lowerName }
        val matchesGeometryHeuristic = height <= MAX_FLOOR_SURFACE_THICKNESS_METERS &&
            topY <= MAX_WALKABLE_SURFACE_TOP_Y_METERS &&
            thickness >= MIN_FLOOR_SURFACE_THICKNESS_METERS

        return FloorSurface(
            entity = renderable.entity,
            footprint = footprint,
            topY = topY
        ).takeIf { matchesSurfaceName || matchesGeometryHeuristic }
    }

    private fun polygonArea(polygon: Polygon2D): Float {
        if (polygon.points.size < 3) return 0f
        var area = 0f
        polygon.points.forEachIndexed { index, current ->
            val next = polygon.points[(index + 1) % polygon.points.size]
            area += current.x * next.z - next.x * current.z
        }
        return abs(area) * 0.5f
    }

    private fun edgeLength(first: FloorPoint, second: FloorPoint): Float {
        val dx = second.x - first.x
        val dz = second.z - first.z
        return kotlin.math.sqrt(dx * dx + dz * dz)
    }

    private fun pointInPolygon(point: FloorPoint, polygon: Polygon2D): Boolean {
        val vertices = polygon.points
        if (vertices.size < 3) return false
        var inside = false
        var previous = vertices.last()
        for (current in vertices) {
            val intersects = ((current.z > point.z) != (previous.z > point.z)) &&
                (point.x < (previous.x - current.x) * (point.z - current.z) /
                ((previous.z - current.z).takeIf { abs(it) > 0.0001f } ?: 0.0001f) + current.x)
            if (intersects) inside = !inside
            previous = current
        }
        return inside
    }

    private fun Bounds3D.toPolygon(): Polygon2D = Polygon2D.rectangle(min.x, min.z, max.x, max.z)

    private fun resolveFloorSurface(node: Node?): FloorSurface? {
        var current = node
        while (current != null) {
            runtimeFloorSurfaces[current.entity]?.let { return it }
            current = current.parent
        }
        return null
    }

    private fun resolveStaticBlocker(node: Node?): StaticBlocker? {
        var current = node
        while (current != null) {
            runtimeBlockers[current.entity]?.let { return it }
            current = current.parent
        }
        return null
    }

    private fun resolvePlacementId(node: Node?): String? {
        var current = node
        while (current != null) {
            placementNodes.entries.firstOrNull { it.value == current }?.let { return it.key }
            current = current.parent
        }
        return null
    }

    private fun resolveRuntimeCollisionTransform(
        node: ModelNode,
        placementId: String,
        startTransform: Transform3D,
        targetTransform: Transform3D,
        floorContactOffsetY: Float
    ): Transform3D {
        if (targetTransform == startTransform) {
            return startTransform
        }
        val deltaX = targetTransform.position.x - startTransform.position.x
        val deltaY = targetTransform.position.y - startTransform.position.y
        val deltaZ = targetTransform.position.z - startTransform.position.z
        val distance = kotlin.math.sqrt(deltaX * deltaX + deltaY * deltaY + deltaZ * deltaZ)
        if (distance <= RUNTIME_COLLISION_POSITION_EPSILON) {
            return startTransform
        }

        val steps = kotlin.math.ceil(distance / RUNTIME_COLLISION_STEP_METERS).toInt().coerceAtLeast(1)
        var lastValid = startTransform
        for (step in 1..steps) {
            val t = step.toFloat() / steps.toFloat()
            val candidate = targetTransform.copy(
                position = Vec3(
                    x = lerp(startTransform.position.x, targetTransform.position.x, t),
                    y = lerp(startTransform.position.y, targetTransform.position.y, t),
                    z = lerp(startTransform.position.z, targetTransform.position.z, t)
                )
            )
            applyTransform(node, candidate, floorContactOffsetY)
            if (nodeHasRuntimeCollision(node, placementId)) {
                break
            }
            lastValid = candidate
        }
        applyTransform(node, lastValid, floorContactOffsetY)
        return lastValid
    }

    private fun nodeHasRuntimeCollision(
        node: ModelNode,
        placementId: String
    ): Boolean {
        return node.overlapTestAll().any { other ->
            val siblingPlacementId = resolvePlacementId(other)
            when {
                siblingPlacementId != null -> siblingPlacementId != placementId
                resolveStaticBlocker(other) != null -> true
                else -> false
            }
        }
    }

    private fun lerp(start: Float, end: Float, t: Float): Float = start + (end - start) * t

    private fun applyTransform(
        node: ModelNode,
        transform: Transform3D,
        floorContactOffsetY: Float
    ) {
        node.position = Position(
            transform.position.x,
            floorOffsetY(transform, floorContactOffsetY),
            transform.position.z
        )
        node.rotation = Rotation(
            transform.rotationEulerDeg.x,
            transform.rotationEulerDeg.y,
            transform.rotationEulerDeg.z
        )
        node.scale = Scale(
            transform.scale.x,
            transform.scale.y,
            transform.scale.z
        )
    }

    private fun floorOffsetY(
        transform: Transform3D,
        floorContactOffsetY: Float
    ): Float = transform.position.y + (floorContactOffsetY * transform.scale.y)

    private fun clearScene() {
        physicsWorld?.clearFloor()
        clearPlacementNodes()
        selectionNode?.destroy()
        selectionNode = null
        floorNode?.destroy()
        floorNode = null
        runtimeFloorBounds = null
        runtimeBlockedAreas = emptyList()
        runtimeCollisionBlockers = emptyList()
        runtimeFloorSurfaces.clear()
        runtimeBlockers.clear()
        runtimeFurnitureContactOffsets.clear()
        runtimeFurnitureCollisionProfiles.clear()
        childNodes.clear()
    }

    private fun clearPlacementNodes() {
        physicsWorld?.syncPlacementBodies(emptyList())
        selectionNode?.destroy()
        selectionNode = null
        placementNodes.values.forEach { it.destroy() }
        placementNodes.clear()
        placementCollisionProfiles.clear()
        childNodes.removeAll { it != floorNode }
    }

    private fun movementIsTap(event: MotionEvent): Boolean {
        val start = lastTapPosition ?: return true
        return abs(event.x - start.first) < TOUCH_SLOP_PX && abs(event.y - start.second) < TOUCH_SLOP_PX
    }

    private fun isMoveModeEnabled(): Boolean = editMode == EditMode.Move

    private fun createPhysicsWorldSafely(): EditorPhysicsWorld? {
        return runCatching { EditorPhysicsWorld() }
            .onFailure { onMessage("Physics engine unavailable. Falling back to editor collision checks.") }
            .getOrNull()
    }

    private data class DragState(
        val placementId: String,
        val furnitureId: String,
        val startTransform: Transform3D,
        var currentTransform: Transform3D,
        val floorContactOffsetY: Float,
        val collisionProfile: CollisionProfile?
    )

    private data class FloorSurface(
        val entity: Int,
        val footprint: Polygon2D,
        val topY: Float
    )

    private data class StaticBlocker(
        val entity: Int,
        val footprint: Polygon2D,
        val minY: Float,
        val maxY: Float
    )

    private class TunedOrbitCameraManipulator(
        manipulator: Manipulator,
        private var panOnly: Boolean,
        private val orbitSensitivity: Float,
        private val panSensitivity: Float,
        private val zoomSensitivity: Float
    ) : CameraGestureDetector.DefaultCameraManipulator(manipulator) {
        private var grabStartX: Int = 0
        private var grabStartY: Int = 0
        private var isStrafing: Boolean = false

        override fun grabBegin(x: Int, y: Int, strafe: Boolean) {
            grabStartX = x
            grabStartY = y
            isStrafing = panOnly || strafe
            super.grabBegin(x, y, isStrafing)
        }

        override fun grabUpdate(x: Int, y: Int) {
            val sensitivity = when {
                panOnly && isStrafing -> PAN_MODE_SENSITIVITY
                isStrafing -> panSensitivity
                else -> orbitSensitivity
            }
            val adjustedX = grabStartX + ((x - grabStartX) * sensitivity).toInt()
            val adjustedY = grabStartY + ((y - grabStartY) * sensitivity).toInt()
            super.grabUpdate(adjustedX, adjustedY)
        }

        override fun grabEnd() {
            super.grabEnd()
            isStrafing = false
        }

        override fun scrollUpdate(x: Int, y: Int, prevSeparation: Float, currSeparation: Float) {
            manipulator.scroll(
                x,
                y,
                (prevSeparation - currSeparation) * BASE_SCROLL_SCALE * zoomSensitivity
            )
        }

        fun setPanOnly(panOnly: Boolean) {
            this.panOnly = panOnly
        }
    }

    private companion object {
        const val TOUCH_SLOP_PX = 12f
        const val BASE_SCROLL_SCALE = 0.1f
        const val ORBIT_SENSITIVITY = 1.0f
        const val PAN_SENSITIVITY = 1.85f
        const val PAN_MODE_SENSITIVITY = 3.1f
        const val PINCH_ZOOM_SENSITIVITY = 2.1f
        const val TOP_VIEW_PAN_SENSITIVITY = 1.35f
        const val TOP_VIEW_PINCH_ZOOM_SENSITIVITY = 1.5f
        const val CONTACT_OFFSET_EPSILON_METERS = 0.001f
        const val FLOOR_CONTACT_TOLERANCE_METERS = 0.25f
        const val MIN_BLOCKER_HEIGHT_METERS = 0.35f
        const val MIN_BLOCKER_AREA_SQM = 0.02f
        const val MAX_COMPACT_BLOCKER_AREA_SQM = 0.9f
        const val MAX_THIN_BLOCKER_THICKNESS_METERS = 0.45f
        const val MAX_BLOCKER_FLOOR_COVERAGE_RATIO = 0.65f
        const val MIN_FLOOR_SURFACE_AREA_SQM = 0.15f
        const val MIN_FLOOR_SURFACE_THICKNESS_METERS = 0.2f
        const val MAX_FLOOR_SURFACE_THICKNESS_METERS = 0.6f
        const val MAX_WALKABLE_SURFACE_TOP_Y_METERS = 1.25f
        const val DEFAULT_PHYSICS_BLOCKER_HEIGHT_METERS = 2.8f
        const val RUNTIME_COLLISION_STEP_METERS = 0.04f
        const val RUNTIME_COLLISION_POSITION_EPSILON = 0.001f
        val NON_BLOCKER_NAME_HINTS = setOf("floor", "ground", "slab", "ceiling", "roof")
        val WALKABLE_SURFACE_NAME_HINTS = setOf("floor", "ground", "slab")
        val ELEVATED_SURFACE_NAME_HINTS = setOf("platform", "landing", "step", "steps", "deck")
        val OBSTACLE_NAME_HINTS = setOf("wall", "partition", "column", "pillar", "stair", "stairs", "railing", "rail", "counter", "cabinet", "island")
    }
}
