package com.example.philview_mobile.ui.screens

import com.example.philview_mobile.util.TAKEN_LISTING_NOTICE
import com.example.philview_mobile.util.isListingRestricted
import com.example.philview_mobile.ui.components.LoanCalculator
import com.example.philview_mobile.ui.components.rememberHeldPropertyIds
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.pager.HorizontalPager
import androidx.compose.foundation.pager.rememberPagerState
import androidx.compose.foundation.rememberScrollState
import androidx.compose.ui.graphics.RectangleShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Bathtub
import androidx.compose.material.icons.outlined.Bed
import androidx.compose.material.icons.outlined.DirectionsCar
import androidx.compose.material.icons.outlined.Favorite
import androidx.compose.material.icons.outlined.FavoriteBorder
import androidx.compose.material.icons.outlined.LocationOn
import androidx.compose.material.icons.outlined.Place
import androidx.compose.material.icons.outlined.SquareFoot
import androidx.compose.material3.Icon
import com.example.philview_mobile.ui.components.SquareIconButton as IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import coil.compose.AsyncImage
import com.example.philview_mobile.data.FirestoreRepository
import com.example.philview_mobile.model.NearbyPlace
import com.example.philview_mobile.model.Property
import com.example.philview_mobile.model.UserProfile
import com.example.philview_mobile.model.WishlistEntry
import com.example.philview_mobile.ui.components.ListEmptyState
import com.example.philview_mobile.ui.components.ListErrorBanner
import com.example.philview_mobile.ui.components.ListLoadingIndicator
import com.example.philview_mobile.ui.components.PhilviewCard
import com.example.philview_mobile.ui.components.PhilviewTopBar
import com.example.philview_mobile.ui.components.PhotoLightbox
import com.example.philview_mobile.ui.components.PrimaryButton
import com.example.philview_mobile.ui.components.SecondaryButton
import com.example.philview_mobile.ui.components.StatusBadge
import com.example.philview_mobile.ui.theme.PhilviewRadius
import com.example.philview_mobile.ui.theme.PhilviewSpacing
import com.example.philview_mobile.util.containsProperty
import com.example.philview_mobile.util.defaultEditorFloorId
import com.example.philview_mobile.util.SAMPLE_DATA_NOTICE
import com.example.philview_mobile.util.formatCurrency
import com.example.philview_mobile.util.formatPropertyPrice
import com.example.philview_mobile.ui.unityeditor.UnityFurnitureEditorActivity
import com.example.philview_mobile.util.hasAnyArModel
import com.example.philview_mobile.util.hasEditorEntry
import com.example.philview_mobile.util.propertyStatusColor
import com.example.philview_mobile.util.resolveGalleryImages
import com.example.philview_mobile.util.sanitizePropertyFeatures
import kotlinx.coroutines.delay
import com.example.philview_mobile.ui.theme.figure

/**
 * What a property actually *is*, before the customer is asked to look at it in 3D.
 *
 * Until this screen existed, tapping a property card on Android opened the Unity editor
 * directly, and the AR button opened AR -- so **every** route out of the catalog was a 3D
 * surface and there was nowhere to read a description, a price breakdown or a feature list.
 * Web has had `PropertyDetailPage.tsx` the whole time. The parity note never caught it
 * because it has no row for a detail view at all: its "Properties browsing" row covers
 * search and filtering, both of which are genuinely at parity, so every audit read green.
 * That is the scope-list failure `DEVELOPER_GUIDE.md` warns about, and this is what it cost.
 *
 * **Every section renders only when it has data**, mirroring web exactly. A property whose
 * Firestore doc carries no `bedrooms` shows no bedrooms row rather than "0" -- see the
 * nullable spec fields on [Property] for why that distinction is deliberate.
 *
 * The 3D entry points are still here, as *actions* rather than as the only way through.
 */
@Composable
fun PropertyDetailScreen(
    user: UserProfile,
    propertyId: String,
    onBack: () -> Unit,
    onOpenAr: (Property) -> Unit,
    onSchedule: () -> Unit
) {
    var properties by remember { mutableStateOf<List<Property>>(emptyList()) }
    var wishlist by remember { mutableStateOf<List<WishlistEntry>>(emptyList()) }
    var errorMessage by remember { mutableStateOf<String?>(null) }
    // Its own flag, cleared in `onError` as well as `onUpdate`. Without it this screen would
    // render "Property not available" for the instant before the catalog arrives -- claiming
    // an absence it cannot yet know about, which is exactly what ListLoadingIndicator exists
    // to prevent elsewhere.
    var isLoading by remember { mutableStateOf(true) }

    DisposableEffect(user.id) {
        val propertiesListener = FirestoreRepository.listenProperties(
            onUpdate = { list ->
                properties = list
                isLoading = false
            },
            onError = { error ->
                errorMessage = error.localizedMessage
                isLoading = false
            }
        )
        val wishlistListener = FirestoreRepository.listenWishlist(
            userId = user.id,
            onUpdate = { entries -> wishlist = entries },
            onError = { error -> errorMessage = error.localizedMessage }
        )
        onDispose {
            propertiesListener.remove()
            wishlistListener.remove()
        }
    }

    val context = LocalContext.current
    val property = properties.firstOrNull { it.id == propertyId }
    // One buyer per house: another customer's house shows photo, name and status only.
    val heldIds = rememberHeldPropertyIds()

    PropertyDetailContent(
        property = property,
        heldIds = heldIds,
        isLoading = isLoading,
        errorMessage = errorMessage,
        isSaved = wishlist.containsProperty(propertyId),
        onBack = onBack,
        onToggleSave = {
            // The listener drives the icon, so the write is not mirrored locally -- one
            // source, and the heart cannot disagree with the collection. The Task is
            // observed rather than discarded (B38/B48).
            val write = if (wishlist.containsProperty(propertyId)) {
                FirestoreRepository.removeFromWishlist(user.id, propertyId)
            } else {
                FirestoreRepository.saveToWishlist(user.id, propertyId)
            }
            write.addOnFailureListener { error -> errorMessage = error.localizedMessage }
        },
        onOpenAr = { property?.let(onOpenAr) },
        onOpenEditor = {
            val target = property ?: return@PropertyDetailContent
            // Same default-floor resolution the Properties list used before this screen
            // took the entry point over. Kept identical rather than re-derived, so the
            // editor opens on the same floor it always did.
            val defaultFloorId = defaultEditorFloorId(target.arModels.keys, target.stories)
            context.startActivity(
                UnityFurnitureEditorActivity.createIntent(
                    context = context,
                    propertyId = target.id,
                    floorId = defaultFloorId,
                    entrySource = "property_detail",
                    propertySnapshot = target
                )
            )
        },
        onSchedule = onSchedule
    )
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun PropertyDetailContent(
    property: Property?,
    heldIds: Set<String>?,
    isLoading: Boolean,
    errorMessage: String?,
    isSaved: Boolean,
    onBack: () -> Unit,
    onToggleSave: () -> Unit,
    onOpenAr: () -> Unit,
    onOpenEditor: () -> Unit,
    onSchedule: () -> Unit
) {
    Column(modifier = Modifier.fillMaxSize()) {
        PhilviewTopBar(title = property?.name ?: "Property", onBack = onBack)

        // Above the content and never replacing it, per the ListErrorBanner rule.
        ListErrorBanner(message = errorMessage)

        if (isLoading && property == null) {
            ListLoadingIndicator()
            return@Column
        }

        if (property == null) {
            // Reached when a deep link or a stale wishlist row names a property the catalog
            // no longer has. Saying so beats an endless spinner or a blank screen -- the same
            // choice `selectWishlistProperties` makes when it counts unresolved ids.
            ListEmptyState(
                icon = Icons.Outlined.Place,
                title = "Property not available",
                message = "This listing is no longer in the catalog."
            )
            return@Column
        }

        if (isListingRestricted(property.id, property.status, heldIds ?: emptySet())) {
            // Wait for the customer's own holdings rather than flash a taken house's details.
            if (heldIds == null) {
                ListLoadingIndicator()
                return@Column
            }
            Column(modifier = Modifier.fillMaxSize().verticalScroll(rememberScrollState())) {
                AsyncImage(
                    model = property.imageUrl,
                    contentDescription = property.name,
                    contentScale = ContentScale.Crop,
                    modifier = Modifier.fillMaxWidth().height(220.dp)
                )
                Column(modifier = Modifier.padding(PhilviewSpacing.md)) {
                    Text(text = property.name, style = MaterialTheme.typography.titleLarge, color = MaterialTheme.colorScheme.onSurface)
                    Spacer(modifier = Modifier.height(PhilviewSpacing.sm))
                    StatusBadge(
                        text = property.status.replaceFirstChar { it.uppercaseChar() },
                        hue = propertyStatusColor(property.status)
                    )
                    Spacer(modifier = Modifier.height(PhilviewSpacing.md))
                    Text(text = TAKEN_LISTING_NOTICE, style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
                }
            }
            return@Column
        }

        Column(
            modifier = Modifier
                .fillMaxSize()
                .verticalScroll(rememberScrollState())
        ) {
            val galleryImages = resolveGalleryImages(property)
                .ifEmpty { listOfNotNull(property.imageUrl.takeIf { it.isNotBlank() }) }
            // The photo open full screen, or null (web: ImageLightbox). Auto-advance pauses meanwhile.
            var lightboxIndex by remember { mutableStateOf<Int?>(null) }
            lightboxIndex?.let { index ->
                PhotoLightbox(
                    images = galleryImages,
                    initialIndex = index,
                    contentDescription = property.name,
                    onDismiss = { lightboxIndex = null }
                )
            }
            Box(modifier = Modifier.fillMaxWidth()) {
                // B72: almost every property today has exactly one photo (the accountant's edit
                // form has no gallery upload), so the common case stays a plain image -- the
                // pager and its auto-advance coroutine only exist once there is something to page
                // through.
                if (galleryImages.size > 1) {
                    val pagerState = rememberPagerState(pageCount = { galleryImages.size })
                    LaunchedEffect(pagerState, lightboxIndex) {
                        while (lightboxIndex == null) {
                            delay(4000)
                            val nextPage = (pagerState.currentPage + 1) % galleryImages.size
                            pagerState.animateScrollToPage(nextPage)
                        }
                    }
                    HorizontalPager(
                        state = pagerState,
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(220.dp)
                    ) { page ->
                        AsyncImage(
                            model = galleryImages[page],
                            contentDescription = null,
                            contentScale = ContentScale.Crop,
                            modifier = Modifier
                                .fillMaxSize()
                                .clickable(onClickLabel = "View photo full screen") { lightboxIndex = page }
                        )
                    }
                    Row(
                        modifier = Modifier
                            .align(Alignment.BottomCenter)
                            .padding(bottom = PhilviewSpacing.sm)
                            .clearAndSetSemantics { },
                        horizontalArrangement = Arrangement.spacedBy(6.dp)
                    ) {
                        repeat(galleryImages.size) { index ->
                            val isActive = index == pagerState.currentPage
                            Box(
                                modifier = Modifier
                                    .size(if (isActive) 8.dp else 6.dp)
                                    .clip(RectangleShape)
                                    .background(Color.White.copy(alpha = if (isActive) 1f else 0.5f))
                            )
                        }
                    }
                } else {
                    AsyncImage(
                        model = galleryImages.firstOrNull() ?: property.imageUrl,
                        contentDescription = null,
                        contentScale = ContentScale.Crop,
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(220.dp)
                            .then(
                                if (galleryImages.isNotEmpty()) {
                                    Modifier.clickable(onClickLabel = "View photo full screen") { lightboxIndex = 0 }
                                } else {
                                    Modifier
                                }
                            )
                    )
                }
                IconButton(
                    onClick = onToggleSave,
                    modifier = Modifier
                        .align(Alignment.TopEnd)
                        .padding(PhilviewSpacing.sm)
                        .semantics {
                            contentDescription = if (isSaved) {
                                "Remove ${property.name} from your saved properties"
                            } else {
                                "Save ${property.name} to your saved properties"
                            }
                        }
                ) {
                    Icon(
                        imageVector = if (isSaved) Icons.Outlined.Favorite else Icons.Outlined.FavoriteBorder,
                        contentDescription = null,
                        tint = MaterialTheme.colorScheme.primary
                    )
                }
            }

            Column(modifier = Modifier.padding(PhilviewSpacing.lg)) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.Top
                ) {
                    // weight(1f) is not optional beside a fixed-width badge: without it the
                    // text is measured against the full width and the badge silently gets
                    // none (Q18/Q20/Q21).
                    Column(modifier = Modifier.weight(1f).padding(end = PhilviewSpacing.sm)) {
                        Text(
                            text = property.name,
                            style = MaterialTheme.typography.headlineSmall,
                            fontWeight = FontWeight.SemiBold,
                            color = MaterialTheme.colorScheme.onSurface
                        )
                        Spacer(modifier = Modifier.height(PhilviewSpacing.xs))
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            Icon(
                                imageVector = Icons.Outlined.LocationOn,
                                contentDescription = null,
                                tint = MaterialTheme.colorScheme.onSurfaceVariant,
                                modifier = Modifier.size(16.dp)
                            )
                            Spacer(modifier = Modifier.size(4.dp))
                            Text(
                                text = property.location,
                                style = MaterialTheme.typography.bodyMedium,
                                color = MaterialTheme.colorScheme.onSurfaceVariant
                            )
                        }
                    }
                    StatusBadge(
                        text = property.status,
                        hue = propertyStatusColor(property.status)
                    )
                }

                Spacer(modifier = Modifier.height(PhilviewSpacing.md))
                Text(
                    text = formatPropertyPrice(property),
                    style = MaterialTheme.typography.headlineSmall.figure(),
                    fontWeight = FontWeight.Bold,
                    color = MaterialTheme.colorScheme.primary
                )
                if (property.type.isNotBlank()) {
                    Text(
                        text = property.type,
                        style = MaterialTheme.typography.bodyMedium,
                        color = MaterialTheme.colorScheme.onSurfaceVariant
                    )
                }
                // The price and specs here are sample figures (util/SampleDataNotice.kt). Said
                // directly under the price, as on the website's listing page.
                Text(
                    text = SAMPLE_DATA_NOTICE,
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    modifier = Modifier.padding(top = PhilviewSpacing.xs)
                )

                val specs = buildList {
                    property.bedrooms?.let { add(Triple(Icons.Outlined.Bed, "$it", "Bedrooms")) }
                    property.bathrooms?.let { add(Triple(Icons.Outlined.Bathtub, "$it", "Bathrooms")) }
                    property.floorArea?.let {
                        add(Triple(Icons.Outlined.SquareFoot, "${formatArea(it)} sqm", "Floor area"))
                    }
                    property.lotArea?.let {
                        add(Triple(Icons.Outlined.SquareFoot, "${formatArea(it)} sqm", "Lot area"))
                    }
                    property.parkingSlots?.let {
                        add(Triple(Icons.Outlined.DirectionsCar, "$it", "Parking"))
                    }
                }
                if (specs.isNotEmpty()) {
                    Spacer(modifier = Modifier.height(PhilviewSpacing.lg))
                    PhilviewCard(modifier = Modifier.fillMaxWidth()) {
                        FlowRow(
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(PhilviewSpacing.lg),
                            horizontalArrangement = Arrangement.spacedBy(PhilviewSpacing.xl),
                            verticalArrangement = Arrangement.spacedBy(PhilviewSpacing.md)
                        ) {
                            specs.forEach { (icon, value, label) -> SpecItem(icon, value, label) }
                        }
                    }
                }

                if (property.description.isNotBlank()) {
                    DetailSection(title = "About this property") {
                        Text(
                            text = property.description,
                            style = MaterialTheme.typography.bodyMedium,
                            color = MaterialTheme.colorScheme.onSurfaceVariant
                        )
                    }
                }

                // B71: a spec-shaped entry ("2 Bedrooms") is stripped here whether or not it
                // agrees with the structured `bedrooms` field above -- the specs row is always
                // the source of truth, so this list must never be able to contradict it.
                val displayFeatures = sanitizePropertyFeatures(property)
                if (displayFeatures.isNotEmpty()) {
                    DetailSection(title = "Features & Amenities") {
                        Column(verticalArrangement = Arrangement.spacedBy(PhilviewSpacing.xs)) {
                            displayFeatures.forEach { feature ->
                                Row(verticalAlignment = Alignment.Top) {
                                    // A decorative bullet, hidden from screen readers so the
                                    // feature itself is what gets announced.
                                    Text(
                                        text = "•",
                                        style = MaterialTheme.typography.bodyMedium,
                                        color = MaterialTheme.colorScheme.primary,
                                        modifier = Modifier.clearAndSetSemantics { }
                                    )
                                    Spacer(modifier = Modifier.size(PhilviewSpacing.sm))
                                    Text(
                                        text = feature,
                                        style = MaterialTheme.typography.bodyMedium,
                                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                                        modifier = Modifier.weight(1f)
                                    )
                                }
                            }
                        }
                    }
                }

                if (property.paymentScheme.isNotBlank()) {
                    DetailSection(title = "Payment Scheme") {
                        Text(
                            text = property.paymentScheme,
                            style = MaterialTheme.typography.bodyMedium,
                            color = MaterialTheme.colorScheme.onSurfaceVariant
                        )
                    }
                }

                if (property.nearbyPlaces.isNotEmpty()) {
                    DetailSection(title = "Nearby Places") {
                        Column(verticalArrangement = Arrangement.spacedBy(PhilviewSpacing.sm)) {
                            property.nearbyPlaces.forEach { place -> NearbyPlaceRow(place) }
                        }
                    }
                }

                // Respondent item 15 (web PropertyDetailPage): only a listing shown in full has a
                // price to calculate from; a taken house returned above with name and status only.
                if (property.price > 0) {
                    DetailSection(title = "Loan calculator") {
                        LoanCalculator(price = property.price)
                    }
                }

                Spacer(modifier = Modifier.height(PhilviewSpacing.xl))
                // The 3D entry point stays gated on the shared predicate rather than a
                // hand-written condition -- three sites once had three different answers (B59).
                if (property.hasAnyArModel()) {
                    PrimaryButton(
                        text = "View in AR",
                        modifier = Modifier.fillMaxWidth(),
                        onClick = onOpenAr
                    )
                    Spacer(modifier = Modifier.height(PhilviewSpacing.sm))
                }
                // The editor entry moved here from the Properties card. Without it, taking the
                // card tap for the detail page would have pushed the editor from one tap to
                // three (card -> detail -> AR -> editor) -- fixing one gap by opening another.
                // Gated on the shared predicate, never a hand-written condition (B59).
                if (property.hasEditorEntry()) {
                    SecondaryButton(
                        text = "Open 3D Editor",
                        modifier = Modifier.fillMaxWidth(),
                        onClick = onOpenEditor
                    )
                    Spacer(modifier = Modifier.height(PhilviewSpacing.sm))
                }
                SecondaryButton(
                    text = "Schedule a Visit",
                    modifier = Modifier.fillMaxWidth(),
                    onClick = onSchedule
                )
                Spacer(modifier = Modifier.height(PhilviewSpacing.xl))
            }
        }
    }
}

/** Trims a trailing `.0` so "120 sqm" does not render as "120.0 sqm". */
private fun formatArea(value: Double): String =
    if (value % 1.0 == 0.0) value.toLong().toString() else value.toString()

@Composable
private fun SpecItem(icon: ImageVector, value: String, label: String) {
    Row(verticalAlignment = Alignment.CenterVertically) {
        Icon(
            imageVector = icon,
            contentDescription = null,
            tint = MaterialTheme.colorScheme.primary,
            modifier = Modifier.size(20.dp)
        )
        Spacer(modifier = Modifier.size(PhilviewSpacing.sm))
        Column {
            Text(
                text = value,
                style = MaterialTheme.typography.bodyLarge,
                fontWeight = FontWeight.SemiBold,
                color = MaterialTheme.colorScheme.onSurface
            )
            Text(
                text = label,
                style = MaterialTheme.typography.labelSmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant
            )
        }
    }
}

@Composable
private fun NearbyPlaceRow(place: NearbyPlace) {
    Row(
        modifier = Modifier.fillMaxWidth(),
        horizontalArrangement = Arrangement.SpaceBetween,
        verticalAlignment = Alignment.CenterVertically
    ) {
        // weight(1f) again: the distance is the fixed-width trailing element here.
        Column(modifier = Modifier.weight(1f).padding(end = PhilviewSpacing.sm)) {
            Text(
                text = place.name,
                style = MaterialTheme.typography.bodyMedium,
                color = MaterialTheme.colorScheme.onSurface
            )
            if (place.type.isNotBlank()) {
                Text(
                    text = place.type,
                    style = MaterialTheme.typography.labelSmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant
                )
            }
        }
        if (place.distance.isNotBlank()) {
            Text(
                text = place.distance,
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant
            )
        }
    }
}

@Composable
private fun DetailSection(title: String, content: @Composable () -> Unit) {
    Spacer(modifier = Modifier.height(PhilviewSpacing.lg))
    Text(
        text = title,
        style = MaterialTheme.typography.titleMedium,
        fontWeight = FontWeight.SemiBold,
        color = MaterialTheme.colorScheme.onSurface
    )
    Spacer(modifier = Modifier.height(PhilviewSpacing.sm))
    content()
}
