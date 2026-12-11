package com.example.philview_mobile.ui.editor

import androidx.compose.ui.graphics.RectangleShape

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
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Add
import androidx.compose.material.icons.outlined.ArrowBack
import androidx.compose.material.icons.outlined.CenterFocusStrong
import androidx.compose.material.icons.outlined.ContentCopy
import androidx.compose.material.icons.outlined.Delete
import androidx.compose.material.icons.outlined.KeyboardArrowDown
import androidx.compose.material.icons.outlined.KeyboardArrowLeft
import androidx.compose.material.icons.outlined.KeyboardArrowRight
import androidx.compose.material.icons.outlined.KeyboardArrowUp
import androidx.compose.material.icons.outlined.Layers
import androidx.compose.material.icons.outlined.OpenWith
import androidx.compose.material.icons.outlined.RestartAlt
import androidx.compose.material.icons.outlined.RotateLeft
import androidx.compose.material.icons.outlined.RotateRight
import androidx.compose.material.icons.outlined.Save
import androidx.compose.material.icons.outlined.ViewInAr
import androidx.compose.material3.AssistChip
import androidx.compose.material3.AssistChipDefaults
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.FilledTonalButton
import androidx.compose.material3.FloatingActionButton
import androidx.compose.material3.FilterChip
import androidx.compose.material3.FilterChipDefaults
import androidx.compose.material3.Icon
import com.example.philview_mobile.ui.components.SquareIconButton as IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Slider
import androidx.compose.material3.SnackbarHost
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TopAppBar
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.lifecycle.viewmodel.compose.viewModel
import com.example.philview_mobile.domain.editor.model.CameraMode
import com.example.philview_mobile.domain.editor.model.EditMode
import com.example.philview_mobile.domain.editor.model.SaveState
import com.example.philview_mobile.model.Property
import com.example.philview_mobile.rendering.filament.FilamentEditorController
import io.github.sceneview.Scene
import io.github.sceneview.rememberCameraNode
import io.github.sceneview.rememberEngine
import io.github.sceneview.rememberEnvironment
import io.github.sceneview.rememberEnvironmentLoader
import io.github.sceneview.rememberMainLightNode
import io.github.sceneview.rememberMaterialLoader
import io.github.sceneview.rememberModelLoader
import io.github.sceneview.math.Direction

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun PropertyEditorScreen(
    propertyId: String,
    initialFloorId: String?,
    initialProperty: Property?,
    onClose: () -> Unit,
    viewModel: PropertyEditorViewModel = viewModel()
) {
    val screenState by viewModel.screenState.collectAsState()
    val snackbarHostState = remember { SnackbarHostState() }
    val context = androidx.compose.ui.platform.LocalContext.current
    val scope = rememberCoroutineScope()

    val engine = rememberEngine()
    val modelLoader = rememberModelLoader(engine)
    val materialLoader = rememberMaterialLoader(engine)
    val environmentLoader = rememberEnvironmentLoader(engine)
    val environment = rememberEnvironment(environmentLoader, isOpaque = true)
    val cameraNode = rememberCameraNode(engine)
    val mainLightNode = rememberMainLightNode(engine)

    LaunchedEffect(environment, mainLightNode) {
        environment.indirectLight?.intensity = EDITOR_INDIRECT_LIGHT_INTENSITY
        mainLightNode?.intensity = EDITOR_MAIN_LIGHT_INTENSITY
        mainLightNode?.lightDirection = EDITOR_MAIN_LIGHT_DIRECTION
        mainLightNode?.isShadowCaster = true
    }

    val controller = remember(modelLoader, materialLoader) {
        FilamentEditorController(
            context = context,
            scope = scope,
            modelLoader = modelLoader,
            materialLoader = materialLoader,
            onPlacementSelected = viewModel::onPlacementSelected,
            onPlacementAdded = viewModel::onPlacementAdded,
            onPlacementMoved = viewModel::onPlacementTransformCommitted,
            onMessage = viewModel::showMessage
        )
    }

    LaunchedEffect(propertyId, initialFloorId, initialProperty) {
        viewModel.initialize(
            propertyId = propertyId,
            initialFloorId = initialFloorId,
            initialProperty = initialProperty
        )
    }

    LaunchedEffect(screenState.uiState.message) {
        val message = screenState.uiState.message ?: return@LaunchedEffect
        snackbarHostState.showSnackbar(message)
        viewModel.clearMessage()
    }

    DisposableEffect(Unit) {
        onDispose { controller.release() }
    }

    val selectedPlacement = screenState.selectedPlacement
    val selectedCatalogItem = remember(selectedPlacement, screenState.furnitureCatalog) {
        val furnitureId = selectedPlacement?.furnitureId ?: return@remember null
        screenState.furnitureCatalog.firstOrNull { it.furnitureId == furnitureId }
    }

    if (screenState.uiState.isCatalogOpen) {
        FurnitureCatalogSheet(
            items = screenState.furnitureCatalog,
            selectedFurnitureId = screenState.armedFurnitureId,
            onDismiss = { viewModel.onCatalogVisibilityChanged(false) },
            onSelect = { furnitureId ->
                viewModel.onArmFurniture(furnitureId)
                viewModel.onCatalogVisibilityChanged(false)
            }
        )
    }

    Scaffold(
        containerColor = MaterialTheme.colorScheme.background,
        topBar = {
            TopAppBar(
                title = {
                    Column {
                        Text(
                            text = screenState.uiState.propertyName.ifBlank { "3D Editor" },
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis
                        )
                        screenState.activeFloor?.let { floor ->
                            Text(
                                text = floor.floorName,
                                style = MaterialTheme.typography.labelSmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant
                            )
                        }
                    }
                },
                navigationIcon = {
                    IconButton(onClick = onClose) {
                        Icon(Icons.Outlined.ArrowBack, contentDescription = "Back")
                    }
                },
                actions = {
                    IconButton(onClick = { controller.resetCamera() }, enabled = screenState.layoutState != null) {
                        Icon(Icons.Outlined.RestartAlt, contentDescription = "Reset camera")
                    }
                    IconButton(
                        onClick = viewModel::saveLayout,
                        enabled = screenState.layoutState != null && screenState.uiState.saveState != SaveState.Saving
                    ) {
                        if (screenState.uiState.saveState == SaveState.Saving) {
                            CircularProgressIndicator(modifier = Modifier.size(20.dp), strokeWidth = 2.dp)
                        } else {
                            Icon(Icons.Outlined.Save, contentDescription = "Save layout")
                        }
                    }
                }
            )
        },
        snackbarHost = { SnackbarHost(snackbarHostState) },
        floatingActionButton = {
            FloatingActionButton(
                onClick = { viewModel.onCatalogVisibilityChanged(true) },
                containerColor = MaterialTheme.colorScheme.primary, shape = RectangleShape
            ) {
                Icon(Icons.Outlined.Add, contentDescription = "Add furniture")
            }
        },
        bottomBar = {
            SelectionToolbar(
                selectedCatalogItem = selectedCatalogItem,
                isMoveModeEnabled = screenState.uiState.editMode == EditMode.Move,
                onToggleMove = viewModel::toggleMoveMode,
                onClearSelection = viewModel::clearSelection,
                onNudgeUp = { viewModel.nudgeSelected(deltaX = 0f, deltaZ = -NUDGE_STEP_METERS) },
                onNudgeDown = { viewModel.nudgeSelected(deltaX = 0f, deltaZ = NUDGE_STEP_METERS) },
                onNudgeLeft = { viewModel.nudgeSelected(deltaX = -NUDGE_STEP_METERS, deltaZ = 0f) },
                onNudgeRight = { viewModel.nudgeSelected(deltaX = NUDGE_STEP_METERS, deltaZ = 0f) },
                onRotateLeft = { viewModel.rotateSelected(-15f) },
                onRotateRight = { viewModel.rotateSelected(15f) },
                onDuplicate = viewModel::duplicateSelected,
                onDelete = viewModel::deleteSelected,
                onScaleChange = viewModel::scaleSelected,
                onFocus = { controller.focusPlacement(selectedPlacement?.placementId) }
            )
        }
    ) { innerPadding ->
        Column(
            modifier = Modifier
                .fillMaxSize()
                .background(MaterialTheme.colorScheme.background)
                .padding(innerPadding)
                .navigationBarsPadding()
        ) {
            FloorTabs(
                tabs = screenState.uiState.floorTabs,
                activeFloorId = screenState.layoutState?.activeFloorId,
                onSelectFloor = viewModel::onFloorSelected
            )

            CameraModeBar(
                currentMode = screenState.layoutState?.cameraState?.mode ?: CameraMode.PerspectiveOrbit,
                onSelectMode = viewModel::setCameraMode,
                onResetCamera = controller::resetCamera
            )

            EditorStatusStrip(
                saveState = screenState.uiState.saveState,
                editMode = screenState.uiState.editMode,
                cameraMode = screenState.layoutState?.cameraState?.mode ?: CameraMode.PerspectiveOrbit,
                armedFurnitureName = screenState.armedFurnitureId?.let { armedId ->
                    screenState.furnitureCatalog.firstOrNull { it.furnitureId == armedId }?.name
                }
            )

            Box(
                modifier = Modifier
                    .fillMaxWidth()
                    .weight(1f)
                    .padding(horizontal = 12.dp, vertical = 8.dp)
            ) {
                when {
                    screenState.uiState.isLoading -> {
                        CircularProgressIndicator(modifier = Modifier.align(Alignment.Center))
                    }

                    screenState.layoutState == null || screenState.activeFloor == null -> {
                        Surface(
                            modifier = Modifier
                                .fillMaxSize()
                                .align(Alignment.Center),
                            color = MaterialTheme.colorScheme.surfaceVariant
                        ) {
                            Box(contentAlignment = Alignment.Center) {
                                Text(
                                    text = screenState.uiState.error ?: "No editor data is available for this property.",
                                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                                    modifier = Modifier.padding(24.dp)
                                )
                            }
                        }
                    }

                    else -> {
                        PropertyEditorScene(
                            controller = controller,
                            screenState = screenState,
                            engine = engine,
                            modelLoader = modelLoader,
                            materialLoader = materialLoader,
                            cameraNode = cameraNode,
                            environment = environment,
                            environmentLoader = environmentLoader,
                            mainLightNode = mainLightNode
                        )
                    }
                }
            }
        }
    }
}

private val EDITOR_MAIN_LIGHT_DIRECTION = Direction(x = 0.35f, y = -1.0f, z = -0.45f)
private const val EDITOR_MAIN_LIGHT_INTENSITY = 28_000.0f
private const val EDITOR_INDIRECT_LIGHT_INTENSITY = 9_500.0f

@Composable
private fun PropertyEditorScene(
    controller: FilamentEditorController,
    screenState: PropertyEditorScreenState,
    engine: com.google.android.filament.Engine,
    modelLoader: io.github.sceneview.loaders.ModelLoader,
    materialLoader: io.github.sceneview.loaders.MaterialLoader,
    cameraNode: io.github.sceneview.node.CameraNode,
    environment: io.github.sceneview.environment.Environment,
    environmentLoader: io.github.sceneview.loaders.EnvironmentLoader,
    mainLightNode: io.github.sceneview.node.LightNode?
) {
    LaunchedEffect(
        screenState.activeFloor,
        screenState.activePlacements,
        screenState.furnitureCatalog,
        screenState.layoutState?.selection?.selectedPlacementId,
        screenState.armedFurnitureId,
        screenState.uiState.editMode,
        screenState.layoutState?.cameraState?.mode
    ) {
        controller.updateContent(
            floor = screenState.activeFloor,
            placements = screenState.activePlacements,
            catalog = screenState.furnitureCatalog,
            selectedPlacementId = screenState.layoutState?.selection?.selectedPlacementId,
            armedFurnitureId = screenState.armedFurnitureId,
            editMode = screenState.uiState.editMode,
            cameraMode = screenState.layoutState?.cameraState?.mode ?: CameraMode.PerspectiveOrbit
        )
    }

    Scene(
        modifier = Modifier.fillMaxSize(),
        engine = engine,
        modelLoader = modelLoader,
        materialLoader = materialLoader,
        environmentLoader = environmentLoader,
        environment = environment,
        mainLightNode = mainLightNode,
        cameraNode = cameraNode,
        childNodes = controller.childNodes,
        onTouchEvent = controller::handleTouchEvent,
        onFrame = controller::onFrame,
        onViewCreated = { controller.bindScene(this, cameraNode) },
        onViewUpdated = { controller.bindScene(this, cameraNode) }
    )
}

@Composable
private fun FloorTabs(
    tabs: List<Pair<String, String>>,
    activeFloorId: String?,
    onSelectFloor: (String) -> Unit
) {
    if (tabs.isEmpty()) return
    LazyRow(
        modifier = Modifier
            .fillMaxWidth()
            .padding(horizontal = 12.dp, vertical = 8.dp),
        horizontalArrangement = Arrangement.spacedBy(8.dp)
    ) {
        items(tabs, key = { it.first }) { (floorId, floorName) ->
            val selected = floorId == activeFloorId
            AssistChip(
                onClick = { onSelectFloor(floorId) },
                label = { Text(floorName, maxLines = 1) },
                leadingIcon = {
                    Icon(
                        Icons.Outlined.Layers,
                        contentDescription = null,
                        modifier = Modifier.size(16.dp)
                    )
                },
                colors = AssistChipDefaults.assistChipColors(
                    containerColor = if (selected) MaterialTheme.colorScheme.primaryContainer else MaterialTheme.colorScheme.surface,
                    labelColor = if (selected) MaterialTheme.colorScheme.onPrimaryContainer else MaterialTheme.colorScheme.onSurface,
                    leadingIconContentColor = if (selected) MaterialTheme.colorScheme.onPrimaryContainer else MaterialTheme.colorScheme.onSurfaceVariant
                ), shape = RectangleShape
            )
        }
    }
}

@Composable
private fun CameraModeBar(
    currentMode: CameraMode,
    onSelectMode: (CameraMode) -> Unit,
    onResetCamera: () -> Unit
) {
    LazyRow(
        modifier = Modifier
            .fillMaxWidth()
            .padding(horizontal = 12.dp),
        horizontalArrangement = Arrangement.spacedBy(8.dp)
    ) {
        item {
            FilterChip(
                selected = currentMode == CameraMode.PerspectiveOrbit,
                onClick = { onSelectMode(CameraMode.PerspectiveOrbit) },
                label = { Text("Orbit") },
                leadingIcon = {
                    Icon(
                        Icons.Outlined.ViewInAr,
                        contentDescription = null,
                        modifier = Modifier.size(FilterChipDefaults.IconSize)
                    )
                }, shape = RectangleShape
            )
        }
        item {
            FilterChip(
                selected = currentMode == CameraMode.PerspectivePan,
                onClick = { onSelectMode(CameraMode.PerspectivePan) },
                label = { Text("Pan") },
                leadingIcon = {
                    Icon(
                        Icons.Outlined.OpenWith,
                        contentDescription = null,
                        modifier = Modifier.size(FilterChipDefaults.IconSize)
                    )
                }, shape = RectangleShape
            )
        }
        item {
            FilterChip(
                selected = currentMode == CameraMode.TopDownOrtho,
                onClick = { onSelectMode(CameraMode.TopDownOrtho) },
                label = { Text("Top View") },
                leadingIcon = {
                    Icon(
                        Icons.Outlined.Layers,
                        contentDescription = null,
                        modifier = Modifier.size(FilterChipDefaults.IconSize)
                    )
                }, shape = RectangleShape
            )
        }
        item {
            AssistChip(
                onClick = onResetCamera,
                label = { Text("Reset Camera") },
                leadingIcon = {
                    Icon(
                        Icons.Outlined.RestartAlt,
                        contentDescription = null,
                        modifier = Modifier.size(16.dp)
                    )
                }, shape = RectangleShape
            )
        }
    }
}

@Composable
private fun EditorStatusStrip(
    saveState: SaveState,
    editMode: EditMode,
    cameraMode: CameraMode,
    armedFurnitureName: String?
) {
    val saveText = when (saveState) {
        SaveState.Dirty -> "Unsaved changes"
        SaveState.Saving -> "Saving layout..."
        SaveState.Saved -> "Layout saved"
        SaveState.Error -> "Save failed"
        SaveState.Idle -> "Ready"
    }
    Surface(
        modifier = Modifier
            .fillMaxWidth()
            .padding(horizontal = 12.dp),
        tonalElevation = 1.dp,
        color = MaterialTheme.colorScheme.surfaceVariant
    ) {
        Row(
            modifier = Modifier.padding(horizontal = 12.dp, vertical = 10.dp),
            verticalAlignment = Alignment.CenterVertically
        ) {
            Text(
                text = saveText,
                style = MaterialTheme.typography.labelMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant
            )
            Spacer(modifier = Modifier.width(12.dp))
            Text(
                text = when {
                    armedFurnitureName != null -> "Tap floor to place $armedFurnitureName"
                    editMode == EditMode.Move -> "Move mode: drag the selected furniture or use the arrow pad"
                    cameraMode == CameraMode.TopDownOrtho -> "Top view: drag to pan, pinch to zoom"
                    cameraMode == CameraMode.PerspectivePan -> "Pan: drag to pan, pinch to zoom"
                    else -> "Orbit: drag to orbit, pinch to zoom, two fingers to pan"
                },
                style = MaterialTheme.typography.labelMedium,
                color = MaterialTheme.colorScheme.primary,
                fontWeight = FontWeight.Medium,
                maxLines = 2,
                overflow = TextOverflow.Ellipsis
            )
        }
    }
}

@Composable
private fun SelectionToolbar(
    selectedCatalogItem: com.example.philview_mobile.domain.editor.model.FurnitureCatalogItem?,
    isMoveModeEnabled: Boolean,
    onToggleMove: () -> Unit,
    onClearSelection: () -> Unit,
    onNudgeUp: () -> Unit,
    onNudgeDown: () -> Unit,
    onNudgeLeft: () -> Unit,
    onNudgeRight: () -> Unit,
    onRotateLeft: () -> Unit,
    onRotateRight: () -> Unit,
    onDuplicate: () -> Unit,
    onDelete: () -> Unit,
    onScaleChange: (Float) -> Unit,
    onFocus: () -> Unit
) {
    if (selectedCatalogItem == null) return
    var scaleValue by remember(selectedCatalogItem.furnitureId) {
        mutableStateOf(selectedCatalogItem.scaleRange.default)
    }

    Surface(
        // `tonalElevation` stays -- it tints the surface and casts nothing, and tone was
        // always part of the separation strategy here. `shadowElevation = 6.dp` was dropped
        // (2026-09-14, rules not blur). This is chrome over a camera feed, where a shadow
        // does real work, so the precedent was checked rather than assumed:
        // `EditorStatusStrip` above sits over the same feed on tone alone, with no shadow.
        tonalElevation = 4.dp,
        color = MaterialTheme.colorScheme.surface
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 16.dp, vertical = 12.dp)
        ) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(12.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                Column(modifier = Modifier.weight(1f)) {
                    Text(
                        text = selectedCatalogItem.name,
                        style = MaterialTheme.typography.titleSmall,
                        color = MaterialTheme.colorScheme.onSurface
                    )
                    Text(
                        text = "Use arrows for precise movement, or switch to drag move mode",
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant
                    )
                }
                OutlinedButton(onClick = onClearSelection, shape = RectangleShape) {
                    Text("Done")
                }
            }

            Spacer(modifier = Modifier.height(10.dp))
            LazyRow(
                horizontalArrangement = Arrangement.spacedBy(8.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                item {
                    FilterChip(
                        selected = isMoveModeEnabled,
                        onClick = onToggleMove,
                        label = { Text(if (isMoveModeEnabled) "Moving" else "Move") },
                        leadingIcon = {
                            Icon(
                                Icons.Outlined.OpenWith,
                                contentDescription = null,
                                modifier = Modifier.size(FilterChipDefaults.IconSize)
                            )
                        }, shape = RectangleShape
                    )
                }
                item {
                    AssistChip(
                        onClick = onFocus,
                        label = { Text("Focus") },
                        leadingIcon = {
                            Icon(Icons.Outlined.CenterFocusStrong, contentDescription = null)
                        }, shape = RectangleShape
                    )
                }
                item {
                    AssistChip(
                        onClick = onRotateLeft,
                        label = { Text("Rotate -15") },
                        leadingIcon = {
                            Icon(Icons.Outlined.RotateLeft, contentDescription = null)
                        }, shape = RectangleShape
                    )
                }
                item {
                    AssistChip(
                        onClick = onRotateRight,
                        label = { Text("Rotate +15") },
                        leadingIcon = {
                            Icon(Icons.Outlined.RotateRight, contentDescription = null)
                        }, shape = RectangleShape
                    )
                }
                item {
                    AssistChip(
                        onClick = onDuplicate,
                        label = { Text("Duplicate") },
                        leadingIcon = {
                            Icon(Icons.Outlined.ContentCopy, contentDescription = null)
                        }, shape = RectangleShape
                    )
                }
                item {
                    FilledTonalButton(
                        onClick = onDelete,
                        colors = ButtonDefaults.filledTonalButtonColors(
                            containerColor = MaterialTheme.colorScheme.errorContainer,
                            contentColor = MaterialTheme.colorScheme.onErrorContainer
                        ), shape = RectangleShape
                    ) {
                        Icon(Icons.Outlined.Delete, contentDescription = null)
                        Spacer(modifier = Modifier.width(8.dp))
                        Text("Delete")
                    }
                }
            }

            Spacer(modifier = Modifier.height(12.dp))
            MovementPad(
                onNudgeUp = onNudgeUp,
                onNudgeDown = onNudgeDown,
                onNudgeLeft = onNudgeLeft,
                onNudgeRight = onNudgeRight
            )

            if (selectedCatalogItem.allowScaling) {
                Spacer(modifier = Modifier.height(6.dp))
                Text(
                    text = "Scale",
                    style = MaterialTheme.typography.labelMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant
                )
                Slider(
                    value = scaleValue,
                    onValueChange = {
                        scaleValue = it
                        onScaleChange(it)
                    },
                    valueRange = selectedCatalogItem.scaleRange.min..selectedCatalogItem.scaleRange.max
                )
            }
        }
    }
}

@Composable
private fun MovementPad(
    onNudgeUp: () -> Unit,
    onNudgeDown: () -> Unit,
    onNudgeLeft: () -> Unit,
    onNudgeRight: () -> Unit
) {
    Column(
        modifier = Modifier.fillMaxWidth(),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(8.dp)
    ) {
        Text(
            text = "Nudge position",
            style = MaterialTheme.typography.labelMedium,
            color = MaterialTheme.colorScheme.onSurfaceVariant
        )
        MovementPadButton(
            onClick = onNudgeUp,
            buttonContentDescription = "Move furniture up"
        ) {
            Icon(Icons.Outlined.KeyboardArrowUp, contentDescription = null)
        }
        Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
            MovementPadButton(
                onClick = onNudgeLeft,
                buttonContentDescription = "Move furniture left"
            ) {
                Icon(Icons.Outlined.KeyboardArrowLeft, contentDescription = null)
            }
            MovementPadButton(
                onClick = onNudgeDown,
                buttonContentDescription = "Move furniture down"
            ) {
                Icon(Icons.Outlined.KeyboardArrowDown, contentDescription = null)
            }
            MovementPadButton(
                onClick = onNudgeRight,
                buttonContentDescription = "Move furniture right"
            ) {
                Icon(Icons.Outlined.KeyboardArrowRight, contentDescription = null)
            }
        }
    }
}

@Composable
private fun MovementPadButton(
    onClick: () -> Unit,
    buttonContentDescription: String,
    content: @Composable () -> Unit
) {
    Surface(
        modifier = Modifier
            .size(56.dp)
            .semantics { contentDescription = buttonContentDescription },
        shape = MaterialTheme.shapes.medium,
        color = MaterialTheme.colorScheme.secondaryContainer,
        contentColor = MaterialTheme.colorScheme.onSecondaryContainer,
        tonalElevation = 2.dp,
        onClick = onClick
    ) {
        Box(contentAlignment = Alignment.Center) {
            content()
        }
    }
}

private const val NUDGE_STEP_METERS = 0.1f

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun FurnitureCatalogSheet(
    items: List<com.example.philview_mobile.domain.editor.model.FurnitureCatalogItem>,
    selectedFurnitureId: String?,
    onDismiss: () -> Unit,
    onSelect: (String) -> Unit
) {
    var query by remember { mutableStateOf("") }
    val filtered = remember(items, query) {
        val trimmed = query.trim()
        if (trimmed.isBlank()) items else items.filter {
            it.name.contains(trimmed, ignoreCase = true) || it.category.contains(trimmed, ignoreCase = true)
        }
    }

    ModalBottomSheet(
        onDismissRequest = onDismiss,
        containerColor = MaterialTheme.colorScheme.surface
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 16.dp)
        ) {
            Text(
                text = "Furniture Catalog",
                style = MaterialTheme.typography.titleMedium,
                color = MaterialTheme.colorScheme.onSurface
            )
            Spacer(modifier = Modifier.height(12.dp))
            androidx.compose.material3.OutlinedTextField(
                value = query,
                onValueChange = { query = it },
                modifier = Modifier.fillMaxWidth(),
                singleLine = true,
                label = { Text("Search furniture") }
            )
            Spacer(modifier = Modifier.height(12.dp))
            LazyColumn(
                modifier = Modifier.fillMaxWidth(),
                verticalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                items(filtered, key = { it.furnitureId }) { item ->
                    val isSelected = item.furnitureId == selectedFurnitureId
                    Surface(
                        modifier = Modifier.fillMaxWidth(),
                        tonalElevation = if (isSelected) 2.dp else 0.dp,
                        color = if (isSelected) MaterialTheme.colorScheme.primaryContainer else MaterialTheme.colorScheme.surfaceVariant,
                        onClick = { onSelect(item.furnitureId) }
                    ) {
                        Column(modifier = Modifier.padding(14.dp)) {
                            Text(
                                text = item.name,
                                style = MaterialTheme.typography.titleSmall,
                                color = if (isSelected) MaterialTheme.colorScheme.onPrimaryContainer else MaterialTheme.colorScheme.onSurface
                            )
                            Spacer(modifier = Modifier.height(4.dp))
                            Text(
                                text = "${item.category} • ${"%.1f".format(item.footprintWidthMeters)}m x ${"%.1f".format(item.footprintDepthMeters)}m",
                                style = MaterialTheme.typography.bodySmall,
                                color = if (isSelected) MaterialTheme.colorScheme.onPrimaryContainer else MaterialTheme.colorScheme.onSurfaceVariant
                            )
                        }
                    }
                }
                item {
                    Spacer(modifier = Modifier.height(24.dp))
                }
            }
        }
    }
}
