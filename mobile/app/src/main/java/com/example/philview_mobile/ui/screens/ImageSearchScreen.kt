package com.example.philview_mobile.ui.screens

import com.example.philview_mobile.util.TAKEN_LISTING_NOTICE
import com.example.philview_mobile.util.isListingRestricted
import com.example.philview_mobile.ui.components.rememberHeldPropertyIds
import android.Manifest
import android.content.Context
import android.content.pm.PackageManager
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.media.MediaActionSound
import android.net.Uri
import androidx.activity.compose.BackHandler
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.camera.core.Camera
import androidx.camera.core.CameraSelector
import androidx.camera.core.ImageCapture
import androidx.camera.core.ImageCaptureException
import androidx.camera.core.Preview
import androidx.camera.core.ZoomState
import androidx.camera.lifecycle.ProcessCameraProvider
import androidx.camera.view.PreviewView
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.PaddingValues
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
import androidx.compose.foundation.lazy.items
import androidx.compose.ui.graphics.RectangleShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.ArrowBack
import androidx.compose.material.icons.outlined.CameraAlt
import androidx.compose.material.icons.outlined.ImageSearch
import androidx.compose.material.icons.outlined.UploadFile
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.FloatingActionButton
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.Slider
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.core.content.ContextCompat
import androidx.core.content.FileProvider
import androidx.compose.ui.viewinterop.AndroidView
import coil.compose.AsyncImage
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.lifecycle.Observer
import com.example.philview_mobile.model.Property
import com.example.philview_mobile.ui.components.PhilviewCard
import com.example.philview_mobile.ui.components.PhilviewTopBar
import com.example.philview_mobile.ui.components.OutlineButton
import com.example.philview_mobile.ui.components.PrimaryButton
import com.example.philview_mobile.ui.components.StatusBadge
import com.example.philview_mobile.ui.navigation.AppRoute
import com.example.philview_mobile.data.FirestoreRepository
import com.example.philview_mobile.util.PhotoSearchResult
import com.example.philview_mobile.util.PhotoVerdict
import com.example.philview_mobile.util.PHOTO_SEARCH_FAILED
import com.example.philview_mobile.util.parsePhotoSearchV2
import com.example.philview_mobile.util.photoSearchFailure
import com.example.philview_mobile.util.photoVerdictText
import com.example.philview_mobile.util.readExifOrientation
import com.example.philview_mobile.util.uprightBitmap
import com.example.philview_mobile.util.formatCurrency
import com.example.philview_mobile.util.formatListingPrice
import com.example.philview_mobile.util.hasAnyArModel
import com.example.philview_mobile.util.propertyStatusColor
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import java.io.ByteArrayInputStream
import java.io.ByteArrayOutputStream
import java.io.File
import java.io.FileInputStream
import java.net.HttpURLConnection
import java.net.URL
import java.util.UUID
import kotlin.math.max
import kotlin.math.roundToInt
import com.example.philview_mobile.ui.theme.figure
import com.example.philview_mobile.ui.components.PhilviewNotice
import com.example.philview_mobile.ui.components.NoticeTone
import androidx.compose.runtime.getValue
import androidx.compose.runtime.setValue

@Composable
fun ImageSearchScreen(
    onNavigate: (String) -> Unit,
    onBack: () -> Unit,
    autoLaunchCamera: Boolean = false,
    // Test seams (androidTest `PhotoSearchV2ScreenTest`): a photo already chosen, and a stubbed search.
    initialImage: Uri? = null,
    search: PhotoSearcher = ::searchByPhoto
) {
    val colorScheme = MaterialTheme.colorScheme
    var searchImage by remember { mutableStateOf(initialImage) }
    var isSearching by remember { mutableStateOf(false) }
    var properties by remember { mutableStateOf<List<Property>>(emptyList()) }
    // Q34: without this, an empty `properties` cannot be told apart from "not loaded yet".
    var arePropertiesLoaded by remember { mutableStateOf(false) }
    var suggestedMatches by remember { mutableStateOf<List<PropertyMatch>>(emptyList()) }
    var errorMessage by remember { mutableStateOf<String?>(null) }
    var visionStatus by remember { mutableStateOf<String?>(null) }
    var searchStage by remember { mutableStateOf<String?>(null) }
    // Photo search v2: the website's verdict.
    var photoVerdict by remember { mutableStateOf<PhotoSearchResult?>(null) }
    val context = LocalContext.current
    var hasCameraPermission by remember { mutableStateOf(checkCameraPermission(context)) }
    var isCameraMode by rememberSaveable(autoLaunchCamera) { mutableStateOf(autoLaunchCamera) }
    var isRequestingCameraPermission by rememberSaveable { mutableStateOf(false) }
    var imageCapture by remember { mutableStateOf<ImageCapture?>(null) }
    var isCapturing by remember { mutableStateOf(false) }
    var zoomLinear by remember { mutableStateOf(0f) }
    var zoomRatio by remember { mutableStateOf(1f) }
    var zoomMin by remember { mutableStateOf(1f) }
    var zoomMax by remember { mutableStateOf(1f) }
    var onZoomChange by remember { mutableStateOf<((Float) -> Unit)?>(null) }
    val shutterSound = remember { MediaActionSound() }
    val webBaseUrl = remember {
        context.getString(com.example.philview_mobile.R.string.philview_web_base_url).trim().trimEnd('/')
    }

    DisposableEffect(shutterSound) {
        // Best-effort; some devices may ignore this.
        runCatching { shutterSound.load(MediaActionSound.SHUTTER_CLICK) }
        onDispose { runCatching { shutterSound.release() } }
    }

    val imagePicker = rememberLauncherForActivityResult(ActivityResultContracts.GetContent()) { uri ->
        if (uri != null) {
            searchImage = uri
            isCameraMode = false
        }
    }

    val cameraPermissionLauncher = rememberLauncherForActivityResult(
        ActivityResultContracts.RequestPermission()
    ) { granted ->
        hasCameraPermission = granted
        isRequestingCameraPermission = false
        if (granted) {
            // Same shape as B53, second site in this file: the failure branch below latches a
            // message into `errorMessage`, which the status banner gives top precedence, and
            // nothing here used to take it back. Deny once, grant on the retry, and the camera
            // preview opened underneath a red "Camera permission denied." banner that stayed until
            // something else happened to overwrite it.
            //
            // Cleared CONDITIONALLY, and that is the whole point. `errorMessage` is one shared slot
            // (11 writers), and a Firestore listener error sitting in it is *terminal* -- a
            // snapshot listener is torn down on error and never delivers again, so that message is
            // still true and clearing it here would hide a real failure behind a granted camera.
            // Only this callback's own message is ours to retract.
            if (errorMessage == CAMERA_PERMISSION_DENIED_MESSAGE) {
                errorMessage = null
            }
        } else {
            errorMessage = CAMERA_PERMISSION_DENIED_MESSAGE
            isCameraMode = false
        }
    }

    BackHandler(enabled = isCameraMode && searchImage == null) {
        onBack()
    }

    LaunchedEffect(isCameraMode, hasCameraPermission) {
        if (!isCameraMode) return@LaunchedEffect
        val currentPermission = checkCameraPermission(context)
        if (currentPermission != hasCameraPermission) {
            hasCameraPermission = currentPermission
        }
        if (!hasCameraPermission && !isRequestingCameraPermission) {
            isRequestingCameraPermission = true
            cameraPermissionLauncher.launch(Manifest.permission.CAMERA)
        }
    }

    DisposableEffect(Unit) {
        val listener = FirestoreRepository.listenProperties(
            onUpdate = { list ->
                arePropertiesLoaded = true
                properties = list
            },
            onError = { error ->
                // Q25's rule: cleared on failure too, or a rejected read becomes a match that
                // never resolves instead of an error the customer can see.
                arePropertiesLoaded = true
                errorMessage = error.localizedMessage
            }
        )
        onDispose { listener.remove() }
    }

    LaunchedEffect(searchImage) {
        val selectedImage = searchImage ?: return@LaunchedEffect
        isSearching = true
        errorMessage = null
        visionStatus = null
        searchStage = "Preparing image..."
        photoVerdict = null
        suggestedMatches = emptyList()
        val result = runCatching {
            search(context, webBaseUrl, selectedImage) { stage ->
                searchStage = stage
            }
        }.getOrElse { failure ->
            if (failure is kotlinx.coroutines.CancellationException) throw failure
            null
        }
        when (result) {
            null -> {
                errorMessage = "Unable to analyze image. Check vision API configuration."
                searchStage = null
                isSearching = false
            }
            is PhotoSearchOutcome.Failed -> {
                visionStatus = result.error
                errorMessage = result.error
                searchStage = null
                isSearching = false
            }
            is PhotoSearchOutcome.Verdict -> {
                // The verdict sentence is the status line (composed below, once the catalogue
                // can supply the location); the cards show the listings.
                visionStatus = null
                photoVerdict = result.result
                searchStage = null
                isSearching = false
            }
        }
    }

    fun takePhoto() {
        val capture = imageCapture ?: return
        if (isCapturing) return
        isCapturing = true
        val file = createTempImageFile(context)
        val outputOptions = ImageCapture.OutputFileOptions.Builder(file).build()
        capture.takePicture(
            outputOptions,
            ContextCompat.getMainExecutor(context),
            object : ImageCapture.OnImageSavedCallback {
                override fun onImageSaved(outputFileResults: ImageCapture.OutputFileResults) {
                    isCapturing = false
                    searchImage = fileToUri(context, file)
                    isCameraMode = false
                }

                override fun onError(exception: ImageCaptureException) {
                    isCapturing = false
                    errorMessage = "Unable to capture photo."
                }
            }
        )
    }

    Column(modifier = Modifier.fillMaxSize()) {
        PhilviewTopBar(title = "AI Image Search", onBack = onBack)
        // `searchStage` is deliberately NOT in this chain. `SearchProgressCard` in the list below
        // already renders the stage text with its own progress bar, and having both meant two
        // "Uploading image..." bars on screen at once during every search.
        //
        // Dropping it here rather than dropping the card is safe for a structural reason:
        // `isSearching` is only ever set inside `LaunchedEffect(searchImage)` *after*
        // `searchImage != null`, and that is exactly the branch that renders the card -- so the
        // card covers every searching state. This banner keeps the two jobs the card cannot do:
        // errors (B53/Q34) and the vision-service status.
        val verdictSentence = photoVerdict?.let { v ->
            val top = v.matches.firstOrNull()
            val location = (properties.firstOrNull { it.id == top?.propertyId }
                ?: properties.firstOrNull { it.name.equals(top?.name, ignoreCase = true) })?.location
            // The banner is plain text; the chat renders web's **bold**.
            photoVerdictText(v, location).replace("**", "")
        }
        val topStatusMessage = when {
            !errorMessage.isNullOrBlank() -> errorMessage
            verdictSentence != null -> verdictSentence
            !visionStatus.isNullOrBlank() -> visionStatus
            else -> null
        }
        if (!topStatusMessage.isNullOrBlank()) {
            SearchStatusBanner(
                message = topStatusMessage.orEmpty(),
                isError = !errorMessage.isNullOrBlank()
            )
        }
        if (searchImage == null && isCameraMode) {
            if (hasCameraPermission) {
                CameraSearchLayout(
                    modifier = Modifier.weight(1f),
                    captureReady = imageCapture != null && !isCapturing,
                    zoomLinear = zoomLinear,
                    zoomRatio = zoomRatio,
                    zoomEnabled = onZoomChange != null && zoomMax > zoomMin,
                    onImageCaptureChanged = { imageCapture = it },
                    onZoomStateChanged = { min, max, ratio, linear ->
                        zoomMin = min
                        zoomMax = max
                        zoomRatio = ratio
                        zoomLinear = linear
                    },
                    onZoomControlReady = { callback ->
                        onZoomChange = callback
                    },
                    onZoomChanged = { value ->
                        zoomLinear = value
                        onZoomChange?.invoke(value)
                    },
                    onCapture = {
                        runCatching { shutterSound.play(MediaActionSound.SHUTTER_CLICK) }
                        takePhoto()
                    },
                    onBack = onBack,
                    onPickFromGallery = { imagePicker.launch("image/*") },
                    onCameraError = { message ->
                        errorMessage = message
                        isCameraMode = false
                    }
                )
            } else {
                CameraPermissionFallback(
                    modifier = Modifier.weight(1f),
                    onPickFromGallery = { imagePicker.launch("image/*") }
                )
            }
        } else {
            val selectedImage = searchImage
            val verdict = photoVerdict
            // A v2 listing is shown from the live catalogue, so the card applies the app's own
            // one-buyer-per-house rule; the route may send a taken listing without its id.
            val verdictListings = verdict?.matches.orEmpty().mapNotNull { match ->
                properties.firstOrNull { it.id == match.propertyId }
                    ?: properties.firstOrNull { it.name.equals(match.name, ignoreCase = true) }
            }.distinctBy { it.id }
            val displayMatches = when {
                verdict != null -> verdictListings.map { PropertyMatch(it, score = -1.0) }
                else -> suggestedMatches
            }
            val displayFallback = if (selectedImage != null && !isSearching && displayMatches.isEmpty()) {
                properties.take(6)
            } else {
                emptyList()
            }
            LazyColumn(
                modifier = Modifier
                    .fillMaxWidth()
                    .weight(1f)
                    .navigationBarsPadding(),
                contentPadding = PaddingValues(horizontal = 16.dp, vertical = 14.dp),
                verticalArrangement = Arrangement.spacedBy(12.dp)
            ) {
                if (selectedImage == null) {
                    item {
                        SearchIntroCard()
                    }
                    item {
                        Column(
                            modifier = Modifier.fillMaxWidth(),
                            verticalArrangement = Arrangement.spacedBy(10.dp)
                        ) {
                            UploadOption(
                                icon = Icons.Outlined.CameraAlt,
                                title = "Take a Photo",
                                subtitle = "Capture a property image with your camera",
                                onClick = { isCameraMode = true },
                                modifier = Modifier.fillMaxWidth()
                            )
                            UploadOption(
                                icon = Icons.Outlined.UploadFile,
                                title = "Upload from Gallery",
                                subtitle = "Choose an image from your device",
                                onClick = { imagePicker.launch("image/*") },
                                modifier = Modifier.fillMaxWidth()
                            )
                        }
                    }
                    item {
                        PhilviewCard(backgroundColor = colorScheme.surfaceVariant.copy(alpha = 0.30f)) {
                            Column(modifier = Modifier.padding(14.dp)) {
                                Text(
                                    text = "Tip",
                                    style = MaterialTheme.typography.labelLarge,
                                    color = colorScheme.onSurface
                                )
                                Spacer(modifier = Modifier.height(4.dp))
                                Text(
                                    text = "Use a clear exterior photo for better matching results.",
                                    style = MaterialTheme.typography.bodySmall,
                                    color = colorScheme.onSurfaceVariant
                                )
                            }
                        }
                    }
                } else {
                    item {
                        SelectedQueryImageCard(
                            image = selectedImage,
                            onRetake = {
                                searchImage = null
                                isCameraMode = true
                            },
                            onPickAnother = { imagePicker.launch("image/*") }
                        )
                    }

                    if (isSearching) {
                        item {
                            SearchProgressCard(stageText = searchStage ?: "Searching properties...")
                        }
                    } else {
                        item {
                            Text(
                                text = when {
                                    displayMatches.isEmpty() -> "Suggested Properties"
                                    verdict?.verdict == PhotoVerdict.SIMILAR -> "Similar in Style"
                                    else -> "Best Match"
                                },
                                style = MaterialTheme.typography.titleSmall,
                                color = colorScheme.onBackground
                            )
                        }
                        if (displayMatches.isEmpty() && displayFallback.isEmpty()) {
                            item {
                                PhilviewCard(backgroundColor = colorScheme.surfaceVariant.copy(alpha = 0.30f)) {
                                    Column(modifier = Modifier.padding(14.dp)) {
                                        Text(
                                            text = "No properties available yet.",
                                            style = MaterialTheme.typography.bodyMedium,
                                            color = colorScheme.onSurfaceVariant
                                        )
                                    }
                                }
                            }
                        } else if (displayMatches.isNotEmpty()) {
                            items(
                                items = displayMatches,
                                key = { "${it.property.id}_${it.property.name}" }
                            ) { match ->
                                val verdictScore = verdict?.matches?.firstOrNull {
                                    it.propertyId == match.property.id || it.name.equals(match.property.name, ignoreCase = true)
                                }?.score
                                PropertySuggestionCard(
                                    property = match.property,
                                    badge = when {
                                        verdict == null -> "Match ${formatMatchPercent(match.score)}"
                                        verdict.verdict == PhotoVerdict.SIMILAR -> "Similar in style"
                                        verdictScore != null -> "Match ${formatMatchPercent(verdictScore)}"
                                        else -> null
                                    },
                                    onNavigate = onNavigate
                                )
                            }
                        } else {
                            items(
                                items = displayFallback,
                                key = { "${it.id}_${it.name}" }
                            ) { property ->
                                PropertySuggestionCard(
                                    property = property,
                                    badge = null,
                                    onNavigate = onNavigate
                                )
                            }
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun CameraSearchLayout(
    modifier: Modifier = Modifier,
    captureReady: Boolean,
    zoomLinear: Float,
    zoomRatio: Float,
    zoomEnabled: Boolean,
    onImageCaptureChanged: (ImageCapture?) -> Unit,
    onZoomStateChanged: (minZoom: Float, maxZoom: Float, zoomRatio: Float, linearZoom: Float) -> Unit,
    onZoomControlReady: (((Float) -> Unit)?) -> Unit,
    onZoomChanged: (Float) -> Unit,
    onCapture: () -> Unit,
    onBack: () -> Unit,
    onPickFromGallery: () -> Unit,
    onCameraError: (String) -> Unit
) {
    // Viewfinder chrome is intentionally fixed black/white rather than themed,
    // and was left alone by the theme-token sweep. This sits over a live camera
    // preview: a light-mode `surface` panel would wash out against the feed,
    // and every camera UI a customer has used is dark. Themed colours resume
    // below the viewfinder, where there is a real app surface again.
    val panelColor = Color.Black.copy(alpha = 0.74f)
    Column(
        modifier = modifier
            .fillMaxWidth()
            .background(Color.Black)
    ) {
        Box(
            modifier = Modifier
                .fillMaxWidth()
                .weight(1f)
                .background(Color.Black)
        ) {
            CameraPreview(
                modifier = Modifier.fillMaxSize(),
                onImageCaptureChanged = onImageCaptureChanged,
                onZoomStateChanged = onZoomStateChanged,
                onZoomControlReady = onZoomControlReady,
                onError = onCameraError
            )
        }

        Surface(
            modifier = Modifier
                .fillMaxWidth()
                .navigationBarsPadding(),
            color = panelColor
        ) {
            Column(
                modifier = Modifier.padding(horizontal = 16.dp, vertical = 12.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp)
            ) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Text(
                        text = "Zoom",
                        style = MaterialTheme.typography.labelMedium,
                        color = Color.White
                    )
                    Text(
                        text = "${(zoomRatio * 10f).roundToInt() / 10f}x",
                        style = MaterialTheme.typography.labelSmall,
                        color = Color.White
                    )
                }
                Slider(
                    value = zoomLinear.coerceIn(0f, 1f),
                    onValueChange = onZoomChanged,
                    valueRange = 0f..1f,
                    enabled = zoomEnabled,
                    modifier = Modifier.fillMaxWidth()
                )
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceEvenly,
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    FloatingActionButton(
                        onClick = onBack,
                        modifier = Modifier.size(56.dp),
                        containerColor = Color.White.copy(alpha = 0.14f),
                        contentColor = Color.White, shape = RectangleShape
                    ) {
                        Icon(
                            imageVector = Icons.AutoMirrored.Outlined.ArrowBack,
                            contentDescription = "Back"
                        )
                    }
                    FloatingActionButton(
                        onClick = {
                            if (!captureReady) return@FloatingActionButton
                            onCapture()
                        },
                        modifier = Modifier.size(74.dp),
                        shape = RectangleShape,
                        containerColor = if (captureReady) Color.White else Color.White.copy(alpha = 0.6f),
                        contentColor = Color.Black.copy(alpha = if (captureReady) 1f else 0.5f)
                    ) {
                        Icon(
                            imageVector = Icons.Outlined.CameraAlt,
                            contentDescription = "Take photo",
                            modifier = Modifier.size(32.dp)
                        )
                    }
                    FloatingActionButton(
                        onClick = onPickFromGallery,
                        modifier = Modifier.size(56.dp),
                        containerColor = Color.White.copy(alpha = 0.14f),
                        contentColor = Color.White, shape = RectangleShape
                    ) {
                        Icon(
                            imageVector = Icons.Outlined.UploadFile,
                            contentDescription = "Pick from gallery"
                        )
                    }
                }
            }
        }
    }
}

@Composable
private fun CameraPermissionFallback(
    modifier: Modifier = Modifier,
    onPickFromGallery: () -> Unit
) {
    Box(
        modifier = modifier
            .fillMaxWidth()
            .background(Color.Black),
        contentAlignment = Alignment.Center
    ) {
        Column(
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.spacedBy(12.dp),
            modifier = Modifier.padding(horizontal = 20.dp)
        ) {
            Text(
                text = "Camera permission is required to take a photo.",
                style = MaterialTheme.typography.bodyMedium,
                color = Color.White
            )
            PrimaryButton(
                text = "Pick from Gallery",
                onClick = onPickFromGallery
            )
        }
    }
}

@Composable
private fun SearchIntroCard() {
    val colorScheme = MaterialTheme.colorScheme
    PhilviewCard {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .padding(16.dp),
            horizontalAlignment = Alignment.CenterHorizontally
        ) {
            BoxIcon(icon = Icons.Outlined.ImageSearch, containerSize = 52.dp)
            Spacer(modifier = Modifier.height(10.dp))
            Text(
                text = "AI-Powered Property Search",
                style = MaterialTheme.typography.titleSmall,
                color = colorScheme.onSurface
            )
            Spacer(modifier = Modifier.height(6.dp))
            Text(
                text = "Upload or capture an image and we will find the closest property match.",
                style = MaterialTheme.typography.bodyMedium,
                color = colorScheme.onSurfaceVariant
            )
        }
    }
}

@Composable
private fun SelectedQueryImageCard(
    image: Uri,
    onRetake: () -> Unit,
    onPickAnother: () -> Unit
) {
    val colorScheme = MaterialTheme.colorScheme
    PhilviewCard {
        Column {
            AsyncImage(
                model = image,
                contentDescription = "Selected search image",
                contentScale = ContentScale.Crop,
                modifier = Modifier
                    .fillMaxWidth()
                    .height(210.dp)
            )
            Column(
                modifier = Modifier.padding(14.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp)
            ) {
                Text(
                    text = "Image ready",
                    style = MaterialTheme.typography.titleSmall,
                    color = colorScheme.onSurface
                )
                Text(
                    text = "We are matching facade features against your property listings.",
                    style = MaterialTheme.typography.bodySmall,
                    color = colorScheme.onSurfaceVariant
                )
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    OutlineButton(
                        text = "Retake",
                        modifier = Modifier.weight(1f),
                        onClick = onRetake,
                        leadingIcon = {
                            Icon(
                                imageVector = Icons.Outlined.CameraAlt,
                                contentDescription = null,
                                modifier = Modifier.size(16.dp)
                            )
                            Spacer(modifier = Modifier.width(6.dp))
                        }
                    )
                    PrimaryButton(
                        text = "Change",
                        modifier = Modifier.weight(1f),
                        onClick = onPickAnother,
                        leadingIcon = {
                            Icon(
                                imageVector = Icons.Outlined.UploadFile,
                                contentDescription = null,
                                modifier = Modifier.size(16.dp)
                            )
                            Spacer(modifier = Modifier.width(6.dp))
                        }
                    )
                }
            }
        }
    }
}

@Composable
private fun SearchProgressCard(stageText: String) {
    val colorScheme = MaterialTheme.colorScheme
    PhilviewCard(backgroundColor = colorScheme.primaryContainer.copy(alpha = 0.50f)) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(14.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(12.dp)
        ) {
            BoxIcon(icon = Icons.Outlined.ImageSearch, containerSize = 44.dp)
            Column(modifier = Modifier.weight(1f)) {
                Text(
                    text = stageText,
                    style = MaterialTheme.typography.labelLarge,
                    color = colorScheme.onPrimaryContainer
                )
                Spacer(modifier = Modifier.height(6.dp))
                LinearProgressIndicator(
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(4.dp),
                    color = colorScheme.primary,
                    trackColor = colorScheme.surfaceVariant
                )
            }
        }
    }
}

@Composable
private fun PropertySuggestionCard(
    property: Property,
    badge: String?,
    onNavigate: (String) -> Unit
) {
    val colorScheme = MaterialTheme.colorScheme
    val hasArModel = property.hasAnyArModel()
    // One buyer per house: another customer's house shows photo, name and status only.
    val restricted = isListingRestricted(property.id, property.status, rememberHeldPropertyIds() ?: emptySet())
    // B77: the card itself opens the property's own page -- previously a match with no AR
    // model had no route anywhere (no detail, no save, no booking), a dead end for the one
    // screen whose entire purpose is finding a property by photo. AR stays a separate,
    // gated action via the button below.
    PhilviewCard(
        modifier = Modifier
            .fillMaxWidth()
            .then(if (restricted) Modifier else Modifier.clickable { onNavigate(AppRoute.PropertyDetail.createRoute(property.id)) })
    ) {
        Column {
            AsyncImage(
                model = property.imageUrl,
                contentDescription = property.name,
                contentScale = ContentScale.Crop,
                modifier = Modifier
                    .fillMaxWidth()
                    .height(186.dp)
            )
            Column(
                modifier = Modifier.padding(14.dp),
                verticalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Text(
                        text = property.name,
                        style = MaterialTheme.typography.titleSmall,
                        color = colorScheme.onSurface,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                        modifier = Modifier.weight(1f)
                    )
                    if (badge != null) {
                        Spacer(modifier = Modifier.width(8.dp))
                        Surface(
                            shape = MaterialTheme.shapes.small,
                            color = colorScheme.primaryContainer
                        ) {
                            Text(
                                text = badge,
                                modifier = Modifier.padding(horizontal = 8.dp, vertical = 3.dp),
                                style = MaterialTheme.typography.labelSmall,
                                color = colorScheme.onPrimaryContainer
                            )
                        }
                    }
                }
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    StatusBadge(
                        text = property.status,
                        hue = propertyStatusColor(property.status)
                    )
                    Text(
                        text = property.type,
                        style = MaterialTheme.typography.labelMedium,
                        color = colorScheme.onSurfaceVariant
                    )
                }
                if (restricted) {
                    Text(text = TAKEN_LISTING_NOTICE, style = MaterialTheme.typography.bodyMedium, color = colorScheme.onSurfaceVariant)
                    return@Column
                }
                Text(
                    text = property.location,
                    style = MaterialTheme.typography.bodyMedium,
                    color = colorScheme.onSurfaceVariant
                )
                Text(
                    // The label stays proportional; only the amount is a figure, the same split
                    // web makes when it keeps "/ m2" out of the mono run on the lot panel.
                    text = "Price: ${formatListingPrice(property.price)}",
                    style = MaterialTheme.typography.bodyMedium.figure(),
                    color = colorScheme.primary
                )
                PrimaryButton(
                    text = if (hasArModel) "Property AR" else "AR Unavailable",
                    modifier = Modifier.fillMaxWidth(),
                    onClick = { onNavigate(AppRoute.ArViewer.createRoute(property.id)) },
                    enabled = hasArModel
                )
                if (!hasArModel) {
                    Text(
                        text = "AR model unavailable for this property.",
                        style = MaterialTheme.typography.bodySmall,
                        color = colorScheme.onSurfaceVariant
                    )
                }
            }
        }
    }
}

/** What a photo search came back with. */
sealed interface PhotoSearchOutcome {
    /** The website's v2 answer (`/api/image-search`, `version: 2`). */
    data class Verdict(val result: PhotoSearchResult) : PhotoSearchOutcome
    data class Failed(val error: String) : PhotoSearchOutcome
}

typealias PhotoSearcher =
    suspend (Context, String, Uri, (String) -> Unit) -> PhotoSearchOutcome

/** Covers the website's own 50 s Space timeout plus its reply and a slow phone network. */
internal const val PHOTO_SEARCH_READ_TIMEOUT_MS = 60_000

/**
 * Photo search goes ONLY through the website's `/api/image-search` (2026-11-12): one model and one pair
 * of bars for both platforms, and the app carries no vision Space URL or key. The route keeps its own v1
 * fallback on the server; anything but a v2 verdict is a failure here, worded by [photoSearchFailure].
 */
internal suspend fun searchByPhoto(
    context: Context,
    webBaseUrl: String,
    uri: Uri,
    onProgress: (String) -> Unit = {}
): PhotoSearchOutcome = withContext(Dispatchers.IO) {
    suspend fun postProgress(message: String) {
        withContext(Dispatchers.Main) { onProgress(message) }
    }
    postProgress("Preparing image...")
    val imageBytes = prepareImageForUpload(context, uri)
        ?: return@withContext PhotoSearchOutcome.Failed("Unable to read image.")
    if (!webBaseUrl.startsWith("https://", ignoreCase = true)) {
        return@withContext PhotoSearchOutcome.Failed(PHOTO_SEARCH_FAILED)
    }
    postProgress("Analyzing your photo... this can take up to a minute when the service is waking up.")
    val answer = runCatching {
        postJpegForm("$webBaseUrl/api/image-search", "image", imageBytes, emptyMap())
    }.getOrNull()
    val verdict = answer?.takeIf { it.first in 200..299 }?.let { parsePhotoSearchV2(it.second) }
    android.util.Log.i("PhotoSearch", "web route: HTTP ${answer?.first ?: "failed"}, v2=${verdict != null}")
    if (verdict != null) PhotoSearchOutcome.Verdict(verdict)
    else PhotoSearchOutcome.Failed(photoSearchFailure(answer?.second))
}

/** POSTs [bytes] as one multipart JPEG field; returns the HTTP status and body. */
private fun postJpegForm(url: String, fieldName: String, bytes: ByteArray, headers: Map<String, String>): Pair<Int, String> {
    val boundary = "----PhilviewBoundary${UUID.randomUUID()}"
    val header = buildString {
        append("--")
        append(boundary)
        append("\r\n")
        append("Content-Disposition: form-data; name=\"$fieldName\"; filename=\"query.jpg\"\r\n")
        append("Content-Type: image/jpeg\r\n\r\n")
    }.toByteArray()
    val footer = "\r\n--$boundary--\r\n".toByteArray()
    val connection = (URL(url).openConnection() as HttpURLConnection).apply {
        requestMethod = "POST"
        doOutput = true
        connectTimeout = 15000
        readTimeout = PHOTO_SEARCH_READ_TIMEOUT_MS
        setRequestProperty("Content-Type", "multipart/form-data; boundary=$boundary")
        headers.forEach { (name, value) -> setRequestProperty(name, value) }
        setFixedLengthStreamingMode(header.size + bytes.size + footer.size)
    }
    try {
        connection.outputStream.use { out ->
            out.write(header)
            out.write(bytes)
            out.write(footer)
        }
        val responseCode = connection.responseCode
        val stream = if (responseCode in 200..299) connection.inputStream else connection.errorStream
        return responseCode to stream?.bufferedReader()?.use { it.readText() }.orEmpty()
    } finally {
        connection.disconnect()
    }
}

internal fun prepareImageForUpload(
    context: Context,
    uri: Uri,
    maxEdgePx: Int = 1280,
    jpegQuality: Int = 82
): ByteArray? {
    val rawBytes = readImageBytes(context, uri) ?: return null

    val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
    BitmapFactory.decodeByteArray(rawBytes, 0, rawBytes.size, bounds)

    if (bounds.outWidth <= 0 || bounds.outHeight <= 0) {
        return rawBytes
    }

    val sampleSize = calculateInSampleSize(bounds.outWidth, bounds.outHeight, maxEdgePx)
    val decodeOptions = BitmapFactory.Options().apply {
        inSampleSize = sampleSize
        inPreferredConfig = Bitmap.Config.RGB_565
    }

    val decoded = BitmapFactory.decodeByteArray(rawBytes, 0, rawBytes.size, decodeOptions)
        ?: return rawBytes

    val longestEdge = max(decoded.width, decoded.height)
    val scaled = if (longestEdge > maxEdgePx) {
        val scale = maxEdgePx.toFloat() / longestEdge.toFloat()
        val targetWidth = (decoded.width * scale).roundToInt().coerceAtLeast(1)
        val targetHeight = (decoded.height * scale).roundToInt().coerceAtLeast(1)
        Bitmap.createScaledBitmap(decoded, targetWidth, targetHeight, true)
    } else {
        decoded
    }
    if (scaled !== decoded) decoded.recycle()
    // The re-encoded JPEG carries no EXIF, so a portrait photo must be turned upright here or it
    // reaches the model lying on its side (photo search v2).
    val upright = uprightBitmap(scaled, readExifOrientation(ByteArrayInputStream(rawBytes)))

    return try {
        val output = ByteArrayOutputStream()
        val success = upright.compress(Bitmap.CompressFormat.JPEG, jpegQuality, output)
        if (!success) null else output.toByteArray()
    } finally {
        upright.recycle()
    }
}

private fun readImageBytes(context: Context, uri: Uri): ByteArray? {
    val directContentRead = runCatching {
        context.contentResolver.openInputStream(uri)?.use { stream ->
            stream.readBytes()
        }
    }.getOrNull()
    if (directContentRead != null && directContentRead.isNotEmpty()) return directContentRead

    val descriptorRead = runCatching {
        context.contentResolver.openFileDescriptor(uri, "r")?.use { descriptor ->
            FileInputStream(descriptor.fileDescriptor).use { stream ->
                stream.readBytes()
            }
        }
    }.getOrNull()
    if (descriptorRead != null && descriptorRead.isNotEmpty()) return descriptorRead

    if (uri.scheme.equals("file", ignoreCase = true)) {
        val path = uri.path.orEmpty()
        if (path.isNotBlank()) {
            val fileRead = runCatching { File(path).readBytes() }.getOrNull()
            if (fileRead != null && fileRead.isNotEmpty()) return fileRead
        }
    }

    return null
}

private fun calculateInSampleSize(width: Int, height: Int, maxEdgePx: Int): Int {
    var sampleSize = 1
    val longestEdge = max(width, height)
    while ((longestEdge / sampleSize) > maxEdgePx) {
        sampleSize *= 2
    }
    return sampleSize.coerceAtLeast(1)
}

/**
 * The one copy of the camera-denial message. It is a constant rather than a literal because the
 * grant branch of `cameraPermissionLauncher` compares against it to decide whether the message in
 * the shared `errorMessage` slot is its own to clear -- a drifting literal would silently stop
 * clearing and bring the stale banner back with nothing failing at compile time.
 */
internal const val CAMERA_PERMISSION_DENIED_MESSAGE =
    "Camera permission denied. You can still upload from gallery."

internal data class PropertyMatch(val property: Property, val score: Double)

private fun formatMatchPercent(score: Double): String {
    val pct = (score.coerceIn(0.0, 1.0) * 100).roundToInt()
    return "$pct%"
}

internal fun checkCameraPermission(context: Context): Boolean {
    return ContextCompat.checkSelfPermission(
        context,
        Manifest.permission.CAMERA
    ) == PackageManager.PERMISSION_GRANTED
}

internal fun createTempImageFile(context: Context): File {
    val imagesDir = File(context.cacheDir, "images").apply { mkdirs() }
    return File.createTempFile("camera_", ".jpg", imagesDir)
}

internal fun fileToUri(context: Context, file: File): Uri {
    val authority = "${context.packageName}.fileprovider"
    return FileProvider.getUriForFile(context, authority, file)
}

@Composable
private fun SearchStatusBanner(
    message: String,
    isError: Boolean
) {
    // Plan 2026-09-27 (M3): the shared notice, not a tinted Surface (tonalElevation included).
    PhilviewNotice(
        text = message,
        tone = if (isError) NoticeTone.Error else NoticeTone.Info,
        modifier = Modifier.padding(horizontal = 16.dp, vertical = 8.dp)
    )
}

@Composable
private fun CameraPreview(
    modifier: Modifier = Modifier,
    onImageCaptureChanged: (ImageCapture?) -> Unit,
    onZoomStateChanged: (minZoom: Float, maxZoom: Float, zoomRatio: Float, linearZoom: Float) -> Unit,
    onZoomControlReady: (((Float) -> Unit)?) -> Unit,
    onError: (String) -> Unit
) {
    val context = LocalContext.current
    val lifecycleOwner = LocalLifecycleOwner.current
    val previewView = remember(context) {
        PreviewView(context).apply {
            scaleType = PreviewView.ScaleType.FILL_CENTER
            implementationMode = PreviewView.ImplementationMode.COMPATIBLE
        }
    }

    AndroidView(
        modifier = modifier,
        factory = { previewView }
    )

    DisposableEffect(lifecycleOwner, previewView) {
        val cameraProviderFuture = ProcessCameraProvider.getInstance(context)
        val executor = ContextCompat.getMainExecutor(context)
        var boundCamera: Camera? = null
        var zoomObserver: Observer<ZoomState>? = null
        val listener = Runnable {
            try {
                val cameraProvider = cameraProviderFuture.get()
                val preview = Preview.Builder()
                    .build()
                    .also { it.setSurfaceProvider(previewView.surfaceProvider) }
                val imageCapture = ImageCapture.Builder()
                    .setCaptureMode(ImageCapture.CAPTURE_MODE_MINIMIZE_LATENCY)
                    .build()
                cameraProvider.unbindAll()
                val camera = cameraProvider.bindToLifecycle(
                    lifecycleOwner,
                    CameraSelector.DEFAULT_BACK_CAMERA,
                    preview,
                    imageCapture
                )
                boundCamera = camera
                zoomObserver = Observer<ZoomState> { state ->
                    onZoomStateChanged(
                        state.minZoomRatio,
                        state.maxZoomRatio,
                        state.zoomRatio,
                        state.linearZoom
                    )
                }.also { observer ->
                    camera.cameraInfo.zoomState.observe(lifecycleOwner, observer)
                }
                onZoomControlReady { linearZoom ->
                    camera.cameraControl.setLinearZoom(linearZoom.coerceIn(0f, 1f))
                }
                onImageCaptureChanged(imageCapture)
            } catch (e: Exception) {
                onImageCaptureChanged(null)
                onZoomControlReady(null)
                onError("Unable to start camera.")
            }
        }
        cameraProviderFuture.addListener(listener, executor)

        onDispose {
            onImageCaptureChanged(null)
            onZoomControlReady(null)
            zoomObserver?.let { observer ->
                boundCamera?.cameraInfo?.zoomState?.removeObserver(observer)
            }
            if (cameraProviderFuture.isDone) {
                runCatching {
                    cameraProviderFuture.get().unbindAll()
                }
            }
        }
    }
}

@Composable
private fun UploadOption(
    icon: androidx.compose.ui.graphics.vector.ImageVector,
    title: String,
    subtitle: String,
    onClick: () -> Unit,
    modifier: Modifier = Modifier
) {
    val colorScheme = MaterialTheme.colorScheme
    PhilviewCard(
        modifier = modifier
            .clickable { onClick() }
    ) {
        Row(
            modifier = Modifier.padding(14.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(12.dp)
        ) {
            BoxIcon(icon = icon, containerSize = 48.dp)
            Column(modifier = Modifier.weight(1f)) {
                Text(
                    text = title,
                    style = MaterialTheme.typography.titleSmall,
                    color = colorScheme.onSurface
                )
                Spacer(modifier = Modifier.height(3.dp))
                Text(
                    text = subtitle,
                    style = MaterialTheme.typography.bodySmall,
                    color = colorScheme.onSurfaceVariant,
                    maxLines = 2,
                    overflow = TextOverflow.Ellipsis
                )
            }
        }
    }
}

@Composable
private fun BoxIcon(
    icon: androidx.compose.ui.graphics.vector.ImageVector,
    containerSize: Dp = 56.dp
) {
    val colorScheme = MaterialTheme.colorScheme
    Column(
        modifier = Modifier
            .size(containerSize)
            .background(colorScheme.primary.copy(alpha = 0.10f), RectangleShape),
        verticalArrangement = Arrangement.Center,
        horizontalAlignment = Alignment.CenterHorizontally
    ) {
        Icon(imageVector = icon, contentDescription = null, tint = colorScheme.primary)
    }
}
