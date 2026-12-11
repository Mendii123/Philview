package com.example.philview_mobile.ui.screens

import androidx.compose.ui.graphics.RectangleShape

import com.example.philview_mobile.util.TAKEN_LISTING_NOTICE
import com.example.philview_mobile.util.isListingRestricted
import com.example.philview_mobile.util.MAX_COMPARE
import com.example.philview_mobile.util.toggleCompare
import com.example.philview_mobile.ui.components.CompareBar
import com.example.philview_mobile.ui.components.CompareDialog
import com.example.philview_mobile.ui.components.WithCompareTick
import com.example.philview_mobile.ui.components.rememberHeldPropertyIds
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Favorite
import androidx.compose.material.icons.outlined.Close
import androidx.compose.material.icons.outlined.FavoriteBorder
import androidx.compose.material.icons.outlined.Map
import androidx.compose.material.icons.outlined.PhotoCamera
import androidx.compose.material.icons.outlined.Search
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.AssistChip
import androidx.compose.material3.FilterChip
import androidx.compose.material3.ExposedDropdownMenuBox
import androidx.compose.material3.ExposedDropdownMenuDefaults
import com.example.philview_mobile.ui.components.SquareFilledTonalIconButton as FilledTonalIconButton
import androidx.compose.material3.Icon
import com.example.philview_mobile.ui.components.SquareIconButton as IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Tab
import androidx.compose.material3.TabRow
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.derivedStateOf
import androidx.compose.runtime.key
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.saveable.listSaver
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import com.example.philview_mobile.data.FirestoreRepository
import com.example.philview_mobile.model.Property
import com.example.philview_mobile.model.WishlistEntry
import com.example.philview_mobile.model.UserProfile
import com.example.philview_mobile.model.PropertyIntent
import com.example.philview_mobile.ui.components.ListErrorBanner
import com.example.philview_mobile.ui.components.ListLoadingIndicator
import com.example.philview_mobile.ui.components.PhilviewCard
import com.example.philview_mobile.ui.components.OutlineButton
import com.example.philview_mobile.ui.components.PrimaryButton
import com.example.philview_mobile.ui.components.PropertyCard
import com.example.philview_mobile.util.containsProperty
import com.example.philview_mobile.ui.components.StatusBadge
import com.example.philview_mobile.ui.theme.PhilviewStatus
import com.example.philview_mobile.ui.unityeditor.UnityFurnitureEditorActivity
import com.example.philview_mobile.util.formatCurrency
import com.example.philview_mobile.util.formatPropertyPrice
import com.example.philview_mobile.util.hasAnyArModel
import com.example.philview_mobile.model.Lot
import com.example.philview_mobile.util.MapDefaults
import com.example.philview_mobile.util.hasEditorEntry
import com.example.philview_mobile.util.propertyStatusColor
import com.google.android.gms.maps.model.BitmapDescriptorFactory
import com.google.android.gms.maps.model.CameraPosition
import com.google.android.gms.maps.model.LatLng
import com.google.maps.android.compose.GoogleMap
import com.google.maps.android.compose.MapProperties
import com.google.maps.android.compose.MapType
import com.google.maps.android.compose.MapUiSettings
import com.google.maps.android.compose.Marker
import com.google.maps.android.compose.MarkerState
import com.google.maps.android.compose.rememberCameraPositionState
import kotlinx.coroutines.delay
import androidx.compose.foundation.BorderStroke
import androidx.compose.material3.AssistChipDefaults
import androidx.compose.material3.FilterChipDefaults
import androidx.compose.foundation.horizontalScroll
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import com.example.philview_mobile.util.MAP_STATUS_FILTERS
import com.example.philview_mobile.util.isStatusShown
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import com.example.philview_mobile.ui.theme.figure
import com.example.philview_mobile.ui.theme.PhilviewRule
import com.example.philview_mobile.ui.components.PhilviewTopBar

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun PropertiesScreen(
    user: UserProfile,
    onOpenAr: (Property) -> Unit,
    onSchedule: () -> Unit,
    onOpenImageSearch: () -> Unit,
    onOpenWishlist: () -> Unit,
    onOpenDetail: (Property) -> Unit,
    intent: PropertyIntent? = null,
    onIntentConsumed: () -> Unit = {},
    onMapVisibilityChanged: (Boolean) -> Unit = {}
) {
    // One buyer per house: another customer's house shows photo, name and status only.
    val heldIds = rememberHeldPropertyIds()
    // Respondent item 14 (web propertyCompare.ts): up to three ticked listings, compared side by side.
    // Saveable, so the ticks survive opening a listing and coming back.
    var compareIds by rememberSaveable(saver = listSaver(save = { it.value }, restore = { mutableStateOf(it) })) {
        mutableStateOf<List<String>>(emptyList())
    }
    var showCompare by remember { mutableStateOf(false) }
    val context = LocalContext.current
    val properties = remember { mutableStateListOf<Property>() }
    // C33. No loading flag of its own: the heart makes no positive claim while the
    // first snapshot is outstanding -- an unsaved heart is what an unsaved property
    // looks like -- so a spinner here would be worse than nothing. Same reasoning as
    // the Dashboard's notification badge. A failure still reaches the shared banner,
    // because unlike the badge this control invites a tap that would then fail.
    var wishlist by remember { mutableStateOf<List<WishlistEntry>>(emptyList()) }
    // Saved parcels (web Q87 L12). Like the wishlist: the listener drives the heart.
    var savedLotIds by remember { mutableStateOf<Set<String>>(emptySet()) }
    var errorMessage by remember { mutableStateOf<String?>(null) }
    // Q34: this screen had no loading flag at all, so "No properties available yet."
    // rendered before the first snapshot AND permanently after a rejected read —
    // `onUpdate` never fires on a failed listener, so the list simply stays empty.
    var isLoading by remember { mutableStateOf(true) }
    var selectedTab by remember { mutableStateOf(0) }
    val notifyMapVisibility by rememberUpdatedState(onMapVisibilityChanged)
    DisposableEffect(selectedTab) {
        notifyMapVisibility(selectedTab == 1)
        onDispose { notifyMapVisibility(false) }
    }
    val listState = rememberLazyListState()
    val colorScheme = MaterialTheme.colorScheme

    var filterBarExpanded by remember { mutableStateOf(false) }
    var searchTerm by remember { mutableStateOf("") }
    var filterType by remember { mutableStateOf("all") }
    var filterStatus by remember { mutableStateOf("all") }

    // One definition, used by BOTH tabs. The list card and the map card are different
    // components, and a second hand-written copy of this is how the two would drift.
    val toggleSave: (Property) -> Unit = { property ->
        // The listener drives the icon, so the write is not mirrored into local state --
        // one source, no chance of the heart and the collection disagreeing. The Task is
        // observed rather than discarded (B38/B48).
        val write = if (wishlist.containsProperty(property.id)) {
            FirestoreRepository.removeFromWishlist(user.id, property.id)
        } else {
            FirestoreRepository.saveToWishlist(user.id, property.id)
        }
        write.addOnFailureListener { error -> errorMessage = error.localizedMessage }
    }

    val toggleSaveLot: (Lot) -> Unit = { lot ->
        val write = if (lot.id in savedLotIds) {
            FirestoreRepository.removeSavedLot(user.id, lot.id)
        } else {
            FirestoreRepository.saveLot(user.id, lot.id)
        }
        write.addOnFailureListener { error -> errorMessage = error.localizedMessage }
    }

    val term = searchTerm.trim().lowercase()
    val filteredProperties = properties.filter { property ->
        val matchesSearch = term.isBlank() ||
            property.name.lowercase().contains(term) ||
            property.location.lowercase().contains(term) ||
            property.type.lowercase().contains(term) ||
            property.description.lowercase().contains(term) ||
            property.features.any { it.lowercase().contains(term) }
        val matchesType = filterType == "all" || property.type.equals(filterType, ignoreCase = true)
        val matchesStatus = filterStatus == "all" || property.status.equals(filterStatus, ignoreCase = true)
        matchesSearch && matchesType && matchesStatus
    }

    DisposableEffect(user.id) {
        val propertiesListener = FirestoreRepository.listenProperties(
            onUpdate = { list ->
                isLoading = false
                properties.clear()
                properties.addAll(list)
            },
            // Cleared here too, not just on success: a flag cleared only in `onUpdate`
            // turns a permission failure into a spinner that never stops, which is worse
            // than the wrong empty state it replaces (ListLoadingIndicator's KDoc).
            onError = { error ->
                isLoading = false
                errorMessage = error.localizedMessage
            }
        )
        val wishlistListener = FirestoreRepository.listenWishlist(
            userId = user.id,
            onUpdate = { entries -> wishlist = entries },
            onError = { error -> errorMessage = error.localizedMessage }
        )
        val savedLotsListener = FirestoreRepository.listenSavedLots(
            userId = user.id,
            onUpdate = { ids -> savedLotIds = ids },
            onError = { error -> errorMessage = error.localizedMessage }
        )
        onDispose {
            propertiesListener.remove()
            wishlistListener.remove()
            savedLotsListener.remove()
        }
    }

    LaunchedEffect(intent, properties.size) {
        if (intent == null) return@LaunchedEffect

        if (intent.reset) {
            errorMessage = null
            searchTerm = ""
            filterType = "all"
            filterStatus = "all"
        }
        intent.searchQuery?.let { searchTerm = it }
        intent.filterType?.let { filterType = it }
        intent.filterStatus?.let { filterStatus = it }
        if (intent.openMap) {
            selectedTab = 1
            onIntentConsumed()
            return@LaunchedEffect
        }

        val query = intent.query?.trim().orEmpty()
        if ((intent.propertyId != null || query.isNotBlank()) && properties.isEmpty()) {
            return@LaunchedEffect
        }

        val targetProperty = when {
            !intent.propertyId.isNullOrBlank() -> properties.firstOrNull { it.id == intent.propertyId }
            query.isNotBlank() -> properties.firstOrNull { property ->
                property.name.contains(query, ignoreCase = true) ||
                    property.location.contains(query, ignoreCase = true) ||
                    property.type.contains(query, ignoreCase = true)
            }
            else -> null
        }

        if (targetProperty != null) {
            searchTerm = ""
            filterType = "all"
            filterStatus = "all"
            filterBarExpanded = false

            if (intent.openAr) {
                if (targetProperty.hasAnyArModel()) {
                    onOpenAr(targetProperty)
                } else {
                    errorMessage = "AR is not available for ${targetProperty.name}."
                }
                onIntentConsumed()
                return@LaunchedEffect
            }
            if (intent.openSchedule) {
                onSchedule()
                onIntentConsumed()
                return@LaunchedEffect
            }

            if (intent.openDetails) {
                onIntentConsumed()
                onOpenDetail(targetProperty)
                return@LaunchedEffect
            }

            if (selectedTab != 0) {
                selectedTab = 0
            }
            val index = properties.indexOfFirst { it.id == targetProperty.id }
            if (index >= 0) {
                listState.animateScrollToItem(index + 1)
            }
        } else if (intent.propertyId != null || query.isNotBlank()) {
            errorMessage = "No matching property found."
        }

        onIntentConsumed()
    }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(colorScheme.background)
    ) {
        // Plan 2026-09-27 (M2): the shared bar, not a hand-rolled M3 TopAppBar -- those four left-aligned
        // their titles where every other screen centres them, and each had to opt into the B45 colours.
        PhilviewTopBar(
            title = "Properties",
            actions = {
                IconButton(onClick = onOpenWishlist) {
                    Icon(
                        imageVector = Icons.Outlined.FavoriteBorder,
                        contentDescription = "Saved properties"
                    )
                }
                IconButton(onClick = { filterBarExpanded = !filterBarExpanded }) {
                    Icon(
                        imageVector = if (filterBarExpanded) Icons.Outlined.Close else Icons.Outlined.Search,
                        contentDescription = if (filterBarExpanded) "Close filters" else "Search"
                    )
                }
            }
        )

        if (filterBarExpanded) {
            PropertyFilterBar(
                searchTerm = searchTerm,
                onSearchTermChange = { searchTerm = it },
                filterType = filterType,
                onFilterTypeChange = { filterType = it },
                filterStatus = filterStatus,
                onFilterStatusChange = { filterStatus = it },
                onOpenImageSearch = onOpenImageSearch
            )
        }

        TabRow(
            selectedTabIndex = selectedTab,
            containerColor = colorScheme.background,
            contentColor = colorScheme.primary
        ) {
            Tab(
                selected = selectedTab == 0,
                onClick = { selectedTab = 0 },
                text = { Text(text = "List") }
            )
            // The Site Plan tab was removed here (spec step 7, mirroring web). The subdivision
            // drawing is now what the Map tab renders when Google Maps cannot draw -- one control
            // for "which parcel?", not two. `SitePlanView` is still very much alive; see
            // `PropertyMapView` for why keeping it was the point.
            Tab(
                selected = selectedTab == 1,
                onClick = { selectedTab = 1 },
                text = { Text(text = "Map") }
            )
        }

        // Q34: outside the `when` on purpose, so it covers the Map tab too — that tab
        // previously surfaced no error at all. Placed above the content and never
        // replacing it, matching the five existing ListErrorBanner sites.
        //
        // This screen's `errorMessage` is deliberately shared with the chatbot intent
        // handler below ("AR is not available for…", "No matching property found."), so
        // those surface here as well. Both classes are genuinely errors, so one banner is
        // right — but it is a shared channel, not a listener-only one.
        ListErrorBanner(
            message = errorMessage,
            modifier = Modifier.padding(start = 16.dp, end = 16.dp, top = 16.dp)
        )

        when (selectedTab) {
            0 -> {
                LazyColumn(
                    state = listState,
                    // weight(1f), not fillMaxSize(), so the banner above gets its space.
                    modifier = Modifier
                        .weight(1f)
                        .fillMaxWidth(),
                    contentPadding = PaddingValues(start = 16.dp, end = 16.dp, top = 16.dp, bottom = 88.dp),
                    verticalArrangement = Arrangement.spacedBy(16.dp)
                ) {
                    item {
                        PhilviewCard {
                            Column(
                                modifier = Modifier.padding(16.dp),
                                verticalArrangement = Arrangement.spacedBy(6.dp)
                            ) {
                                Text(
                                    text = "Explore properties",
                                    style = MaterialTheme.typography.titleSmall,
                                    color = colorScheme.onSurface
                                )
                                Text(
                                    text = "Browse listings and launch Property AR or book a visit.",
                                    style = MaterialTheme.typography.bodyMedium,
                                    color = colorScheme.onSurfaceVariant
                                )
                            }
                        }
                    }

                    if (isLoading) {
                        item { ListLoadingIndicator() }
                    } else if (properties.isEmpty()) {
                        item {
                            EmptyStateCard(message = "No properties available yet.")
                        }
                    } else if (filteredProperties.isEmpty()) {
                        item {
                            EmptyStateCard(message = "No properties match your filters.")
                        }
                    } else {
                        items(filteredProperties) { property ->
                            val hasArModel = property.hasAnyArModel()
                            val openAr = { onOpenAr(property) }
                            // The editor launch used to live here. It moved to
                            // PropertyDetailScreen along with the card tap, so the default-floor
                            // resolution has exactly one definition again rather than a copy on
                            // each surface that can open the editor.
                            val restricted = isListingRestricted(property.id, property.status, heldIds ?: emptySet())
                            val ticked = property.id in compareIds
                            // Respondent item 14: a taken house is never compared (web PropertiesPage).
                            WithCompareTick(
                                show = !restricted,
                                checked = ticked,
                                enabled = ticked || compareIds.size < MAX_COMPARE,
                                onToggle = { compareIds = toggleCompare(compareIds, property.id) }
                            ) {
                            PropertyCard(
                                property = property,
                                restricted = restricted,
                                // Tapping the card body opens the property's own page, matching
                                // web. It used to launch the Unity editor, which meant every
                                // route out of the catalog was a 3D surface and there was
                                // nowhere to read a description or a feature list -- the
                                // customer could not find out what a property *was* without
                                // being put inside it. The editor is still reachable, from AR.
                                //
                                // `hasEditorEntry` is deliberately no longer consulted here: a
                                // property with no 3D model still has specs and a description
                                // worth reading, so the card is always tappable now.
                                onClick = { onOpenDetail(property) },
                                onPrimaryAction = if (hasArModel) openAr else null,
                                onSecondaryAction = onSchedule,
                                isSaved = wishlist.containsProperty(property.id),
                                onToggleSave = { toggleSave(property) }
                            )
                            }
                        }
                    }

                }
                if (compareIds.isNotEmpty()) {
                    CompareBar(
                        count = compareIds.size,
                        onClear = { compareIds = emptyList() },
                        onCompare = { showCompare = true },
                        // end 72 dp: the Ask Philip button sits over the bottom-right corner.
                        modifier = Modifier.padding(start = 16.dp, end = 72.dp, bottom = 16.dp)
                    )
                }
                val comparing = compareIds.mapNotNull { id -> properties.firstOrNull { it.id == id } }
                if (showCompare && comparing.size >= 2) {
                    CompareDialog(
                        selected = comparing,
                        onRemove = { compareIds = toggleCompare(compareIds, it) },
                        onOpenDetail = { showCompare = false; onOpenDetail(it) },
                        onDismiss = { showCompare = false }
                    )
                }
            }
            else -> {
                // **The map is NOT gated on the filter matching a house design.** It carries the
                // estate site plan and its fallback, and estate land is not the property list — a
                // filter matching zero designs must not blank the parcels. That rule used to belong
                // to the removed Site Plan tab, which rendered outside this gate; it moved here with
                // the view rather than going away. `PropertyMapView` states the same thing at its
                // own no-coordinates branch, and web's `PropertiesPage` mirrors both.
                if (isLoading) {
                    ListLoadingIndicator()
                } else {
                    PropertyMapView(
                        onOpenDetail = onOpenDetail,
                        properties = filteredProperties,
                        onOpenAr = onOpenAr,
                        onSchedule = onSchedule,
                        isSaved = { wishlist.containsProperty(it.id) },
                        onToggleSave = toggleSave,
                        savedLotIds = savedLotIds,
                        toggleSaveLot = toggleSaveLot,
                        // weight(1f) so the banner above keeps its space.
                        modifier = Modifier
                            .weight(1f)
                            .fillMaxWidth()
                            .padding(16.dp)
                    )
                }
            }
        }
    }
}

/**
 * How long the map gets to draw its first tile pass before the flat site plan takes over.
 *
 * Q16 measured a cold start at 5+ seconds on a real device, so this has to clear that comfortably
 * or a working map on a slow connection gets replaced. 12s is roughly double the worst measured
 * cold start: long enough that a healthy map is never pre-empted, short enough that a broken one is
 * not an indefinite spinner. Mirrors nothing on web — web is told about the failure directly.
 */
private const val MAP_LOAD_FALLBACK_MS = 12_000L

/**
 * A map layer toggle that is legible in BOTH states.
 *
 * Replaces a bare `FilterChip`, and the reason is a real defect rather than taste. Bench,
 * 2026-09-14: *"when site plan button is untoggled it cannot be seen. so all untoggled buttons in
 * the map view seems invisible."* Material 3's unselected `FilterChip` has a **transparent**
 * container with a 1 dp outline, which is fine over a solid surface and effectively invisible over
 * satellite imagery -- which is the only background this particular chip ever has.
 *
 * So the unselected state gets an opaque surface and a real border instead of transparency, and
 * the selected state gets the primary fill. Both are readable over anything; the difference between
 * them still reads as on/off. Mirrors web's `PropertyMapView.tsx`, where the same two states are
 * filled-navy vs solid-white-with-border.
 */
@Composable
private fun MapLayerChip(selected: Boolean, label: String, onClick: () -> Unit) {
    val colorScheme = MaterialTheme.colorScheme
    FilterChip(
        selected = selected,
        onClick = onClick,
        label = { Text(label) },
        colors = FilterChipDefaults.filterChipColors(
            // The half that fixes the bug: never `Color.Transparent`.
            containerColor = colorScheme.surface,
            labelColor = colorScheme.onSurface,
            selectedContainerColor = colorScheme.primary,
            selectedLabelColor = colorScheme.onPrimary
        ),
        border = FilterChipDefaults.filterChipBorder(
            enabled = true,
            selected = selected,
            borderColor = colorScheme.outline,
            selectedBorderColor = colorScheme.primary,
            borderWidth = 1.dp,
            selectedBorderWidth = 1.dp
        ), shape = RectangleShape
    )
}

/**
 * One of the replacement zoom buttons.
 *
 * Google's own zoom controls are disabled (see `MapUiSettings`) because the SDK gives no way to
 * anchor anything above them, and Bench asked for Centre to sit on top of the pair. Sized to the
 * 48 dp minimum touch target rather than to the glyph.
 */
@Composable
private fun MapZoomButton(symbol: String, contentDescription: String, onClick: () -> Unit) {
    val colorScheme = MaterialTheme.colorScheme
    Surface(
        onClick = onClick,
        modifier = Modifier.size(44.dp),
        shape = MaterialTheme.shapes.medium,
        color = colorScheme.surface,
        contentColor = colorScheme.onSurface,
        // Already had the rule; the `shadowElevation = 3.dp` beside it was doing the same
        // job twice. Dropped 2026-09-14 -- rules, not blur.
        border = BorderStroke(PhilviewRule.width, colorScheme.outline)
    ) {
        Box(contentAlignment = Alignment.Center) {
            Text(
                text = symbol,
                style = MaterialTheme.typography.titleLarge,
                modifier = Modifier.semantics { this.contentDescription = contentDescription }
            )
        }
    }
}

/**
 * Why the customer is looking at the flat drawing instead of the map. Shown above `SitePlanView`
 * on every fallback path.
 *
 * Swapping one view for another with no explanation reads as the app being broken, so this is not
 * decoration — it is the difference between a fallback and a bug. Wording mirrors web's own notice
 * in `PropertyMapView.tsx`.
 */
@Composable
private fun MapUnavailableNotice(modifier: Modifier = Modifier) {
    Surface(
        modifier = modifier.fillMaxWidth(),
        color = MaterialTheme.colorScheme.surfaceVariant,
        shape = MaterialTheme.shapes.medium
    ) {
        Text(
            text = "The interactive map is unavailable right now, so the estate site plan is shown " +
                "instead. Parcel availability below is live.",
            style = MaterialTheme.typography.bodyMedium,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
            modifier = Modifier.padding(12.dp)
        )
    }
}

@Composable
private fun EmptyStateCard(message: String, modifier: Modifier = Modifier) {
    val colorScheme = MaterialTheme.colorScheme
    PhilviewCard(modifier = modifier.fillMaxWidth()) {
        Column(
            modifier = Modifier.padding(16.dp),
            horizontalAlignment = Alignment.CenterHorizontally
        ) {
            Text(
                text = message,
                style = MaterialTheme.typography.bodyMedium,
                color = colorScheme.onSurfaceVariant,
                textAlign = TextAlign.Center
            )
        }
    }
}

/**
 * The property types PMDI sells. **A hand-kept copy of web's `PROPERTY_TYPES`
 * (`src/lib/propertyTypes.ts`) with no build-time link — the tests on each side are the link**, the
 * same arrangement `PasswordPolicy.kt` and `PropertyDetails.kt` already have with their web
 * counterparts. Change one, change the other in the same pass.
 *
 * **B86 (2026-09-14): this list said `["all", "Condominium", "Townhouse", "House"]` — the vocabulary
 * web retired — and the filter above compares with `==`, so it silently decided which properties a
 * customer could find.** Web hit the same wall from the other direction: it had already moved to the
 * new list while production data still held the old values, so three of its four options matched
 * nothing. The production records were relabelled to this vocabulary on 2026-09-14, which is what
 * made updating this list *necessary* rather than merely tidy — left alone, mobile's `House` option
 * would have gone from 5 matches to 0 the moment that data landed.
 *
 * `internal` rather than `private` so `PropertyTypeFilterOptionsTest` can see it; it has no other
 * caller outside this file.
 */
internal val PROPERTY_TYPE_FILTER_OPTIONS =
    listOf("all", "House and Lot", "Lot Only")
private val PROPERTY_STATUS_FILTER_OPTIONS = listOf("all", "Available", "Reserved", "Sold")

@Composable
private fun PropertyFilterBar(
    searchTerm: String,
    onSearchTermChange: (String) -> Unit,
    filterType: String,
    onFilterTypeChange: (String) -> Unit,
    filterStatus: String,
    onFilterStatusChange: (String) -> Unit,
    onOpenImageSearch: () -> Unit,
    modifier: Modifier = Modifier
) {
    Column(
        modifier = modifier
            .fillMaxWidth()
            .padding(horizontal = 16.dp, vertical = 8.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp)
    ) {
        // Searching by photo sits beside searching by text because they answer the same question
        // ("which property is this?") and the customer arrives here already in search mode. Until
        // now image search was reachable only from the Dashboard tile, so anyone who had already
        // opened Properties had to go back out to find it.
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.spacedBy(8.dp),
            verticalAlignment = Alignment.CenterVertically
        ) {
            OutlinedTextField(
                value = searchTerm,
                onValueChange = onSearchTermChange,
                // `weight(1f)` and not `fillMaxWidth()`: the text field is measured first and
                // would take the whole row, leaving the button zero width -- it does not clip or
                // wrap, it disappears (Q18/Q20/Q21, the same shape three times).
                modifier = Modifier.weight(1f),
                placeholder = { Text(text = "Search properties...") },
                leadingIcon = {
                    Icon(imageVector = Icons.Outlined.Search, contentDescription = null)
                },
                singleLine = true
            )
            FilledTonalIconButton(
                onClick = onOpenImageSearch,
                // Matches the text field's height so the row reads as one control, and clears the
                // 48dp touch-target minimum.
                modifier = Modifier.size(56.dp)
            ) {
                Icon(
                    imageVector = Icons.Outlined.PhotoCamera,
                    contentDescription = "Search by photo"
                )
            }
        }
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.spacedBy(8.dp)
        ) {
            PropertyFilterDropdown(
                label = "Type",
                selected = filterType,
                options = PROPERTY_TYPE_FILTER_OPTIONS,
                allLabel = "All Types",
                onSelected = onFilterTypeChange,
                modifier = Modifier.weight(1f)
            )
            PropertyFilterDropdown(
                label = "Status",
                selected = filterStatus,
                options = PROPERTY_STATUS_FILTER_OPTIONS,
                allLabel = "All Status",
                onSelected = onFilterStatusChange,
                modifier = Modifier.weight(1f)
            )
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun PropertyFilterDropdown(
    label: String,
    selected: String,
    options: List<String>,
    allLabel: String,
    onSelected: (String) -> Unit,
    modifier: Modifier = Modifier
) {
    var expanded by remember { mutableStateOf(false) }
    ExposedDropdownMenuBox(
        expanded = expanded,
        onExpandedChange = { expanded = !expanded },
        modifier = modifier
    ) {
        OutlinedTextField(
            value = "$label: ${if (selected == "all") allLabel else selected}",
            onValueChange = {},
            readOnly = true,
            singleLine = true,
            trailingIcon = { ExposedDropdownMenuDefaults.TrailingIcon(expanded = expanded) },
            modifier = Modifier
                .fillMaxWidth()
                .menuAnchor(),
            colors = ExposedDropdownMenuDefaults.outlinedTextFieldColors()
        )
        DropdownMenu(
            expanded = expanded,
            onDismissRequest = { expanded = false }
        ) {
            options.forEach { option ->
                DropdownMenuItem(
                    text = { Text(if (option == "all") allLabel else option) },
                    onClick = {
                        onSelected(option)
                        expanded = false
                    }
                )
            }
        }
    }
}

// Malolos Heights Estate — the one subdivision this deployment covers. Was 14.5995, 120.9842
// at zoom 11 (a regional view of Manila, the wrong province). Definition, provenance and the
// web mirror live in `util/MapDefaults.kt`; it sits there rather than here so it is testable.
private val defaultMapCenter = LatLng(MapDefaults.LATITUDE, MapDefaults.LONGITUDE)
private const val defaultMapZoom = MapDefaults.ZOOM

private data class MapPropertyMarker(
    val property: Property,
    val position: LatLng
)

@Composable
private fun PropertyMapView(
    onOpenDetail: (Property) -> Unit,
    properties: List<Property>,
    onOpenAr: (Property) -> Unit,
    onSchedule: () -> Unit,
    isSaved: (Property) -> Boolean,
    onToggleSave: (Property) -> Unit,
    /** Saved parcels (web Q87 L12): which lots carry a filled heart, and the toggle. */
    savedLotIds: Set<String>,
    toggleSaveLot: (Lot) -> Unit,
    modifier: Modifier = Modifier
) {
    val context = androidx.compose.ui.platform.LocalContext.current
    val mapApiKey = remember { context.getString(com.example.philview_mobile.R.string.google_maps_key).trim() }
    // Team QA 2026-10-26: filter pins and parcels by status, switch to the flat 2D plan, full screen.
    var shownStatuses by remember { mutableStateOf(MAP_STATUS_FILTERS.toSet()) }
    var flatPlan by remember { mutableStateOf(false) }
    var fullScreen by remember { mutableStateOf(false) }
    // Keep marker data and the keyed state/icon caches independent of the status filter.
    // Only the interactive SDK nodes are removed/re-added when their status is hidden/shown.
    val mapMarkers = remember(properties) {
        properties.mapNotNull { property -> property.toMapPropertyMarker() }
    }
    // **Nothing is selected until the customer selects something.**
    //
    // This used to seed itself with `mapMarkers.firstOrNull()`, so opening the Map tab always
    // popped the first property's card over the map -- Bench, 2026-09-14: *"Zulueta House property
    // AR and book visit card keeps showing, so I don't want that showing every time I'm at default
    // from home and then properties to map."* The card covers the bottom of the plan, and it
    // advertises a property the customer never asked about, chosen only by whatever order Firestore
    // happened to return. **Web has always started at `null`** (`PropertyMapView.tsx`'s
    // `useState<Property | null>(null)`), so this was a one-platform behaviour, not a shared design.
    //
    // A status filter clears the selection; hidden markers retain their cached data, not an SDK node.
    var selectedPropertyId by remember(mapMarkers, shownStatuses) {
        mutableStateOf<String?>(null)
    }
    val selectedMarker = mapMarkers.firstOrNull { marker ->
        marker.property.id == selectedPropertyId && isStatusShown(marker.property.status, shownStatuses)
    }
    val selectedProperty = selectedMarker?.property
    val cameraPositionState = rememberCameraPositionState {
        position = CameraPosition.fromLatLngZoom(defaultMapCenter, defaultMapZoom)
    }
    val showDetailedLayers by remember(cameraPositionState) {
        derivedStateOf { cameraPositionState.position.zoom >= ESTATE_DETAIL_MIN_ZOOM }
    }

    // The estate's parcels, live from `lots/`. Same listener the flat SitePlanView uses -- status is
    // read from Firestore and never from the drawing, because the supplied plan bakes availability
    // in as a yellow fill and would be wrong the day a parcel sells.
    var lots by remember { mutableStateOf<List<Lot>>(emptyList()) }
    var selectedLotId by remember { mutableStateOf<String?>(null) }
    var showSitePlan by remember { mutableStateOf(true) }
    var showAmenities by remember { mutableStateOf(false) }

    DisposableEffect(Unit) {
        val registration = FirestoreRepository.listenLots(
            onUpdate = { next -> lots = next },
            // Deliberately quiet: a failed lot listener must still leave the property map usable.
            // The flat SitePlanView is where a lot-loading error is surfaced to the customer.
            onError = { lots = emptyList() }
        )
        onDispose { registration.remove() }
    }

    val selectedLot = lots.firstOrNull {
        it.id == selectedLotId && isStatusShown(it.status.wire, shownStatuses)
    }
    LaunchedEffect(lots, shownStatuses) {
        if (lots.none { it.id == selectedLotId && isStatusShown(it.status.wire, shownStatuses) }) {
            selectedLotId = null
        }
    }

    // The camera stays on the estate. It used to fly to the first property marker at zoom 12-14,
    // which is wrong now that the subdivision plan is drawn here: the 8 seeded property records
    // still carry Makati/Pasay/Pasig coordinates (D5), so that fit threw the map to the wrong
    // province and took the site plan out of view entirely. **Web deleted the equivalent
    // property-pin fit for exactly this reason** -- mirror it rather than re-deriving it. Selecting
    // a property still selects it; it just no longer yanks the camera across Luzon.
    LaunchedEffect(mapMarkers) {
        if (mapMarkers.isEmpty()) {
            selectedPropertyId = null
        } else if (selectedPropertyId != null &&
            mapMarkers.none { marker -> marker.property.id == selectedPropertyId }
        ) {
            // The selected property was filtered away; drop the selection rather than keeping a
            // dangling id that no card can render.
            selectedPropertyId = null
        }
    }

    // **The flat site plan is this view's fallback, not a separate tab.** It used to be the third
    // tab on this screen; step 7 of the site-plan spec merged the two so a customer has one place
    // to look. Keeping `SitePlanView` mounted rather than deleting it is the deliberate half of
    // that decision, mirroring web: the georeferenced plan needs a Maps key and network tiles, the
    // flat drawing needs neither. Deleting it outright would have let a key or connectivity problem
    // take every parcel and every status down with it.
    if (mapApiKey.isBlank() || mapApiKey.contains("YOUR_GOOGLE_MAPS_API_KEY", ignoreCase = true)) {
        Column(
            modifier = modifier
                .fillMaxWidth()
                .verticalScroll(rememberScrollState())
                .padding(16.dp)
        ) {
            MapUnavailableNotice()
            Spacer(modifier = Modifier.height(12.dp))
            SitePlanView(savedLotIds = savedLotIds, onToggleSaveLot = toggleSaveLot)
        }
        return
    }

    // No early return when no property has coordinates. **The site plan is estate land, not the
    // property list** -- a filter that matches no house design, or a seed set with bad coordinates,
    // must not blank the subdivision map, which has nothing to do with either. Web's PropertiesPage
    // renders its site plan outside the "no properties found" gate for the same reason.
    // `PropertyMapNoCoordinates` is still used by callers that genuinely have no map to show.

    // Q16: markers and controls draw as soon as the composable enters, but tiles arrive
    // asynchronously and can take 5+ seconds on a cold start. Without this the screen shows
    // pins floating on a blank canvas and reads as broken — it was mis-reported as a
    // tile-loading failure during a QA sweep for exactly that reason.
    var isMapLoaded by remember { mutableStateOf(false) }
    // Hoisted out of the overlay below because the layer controls have to know about it too: they
    // are a later child of the same Box and would otherwise draw straight over the fallback.
    var loadTimedOut by remember { mutableStateOf(false) }
    // True exactly while the flat plan is standing in for the map.
    val showingPlanFallback = !isMapLoaded && loadTimedOut

    val mapBody: @Composable (Modifier) -> Unit = { boxModifier ->
    Box(modifier = boxModifier) {
        GoogleMap(
            modifier = Modifier.fillMaxSize(),
            cameraPositionState = cameraPositionState,
            properties = MapProperties(
                isMyLocationEnabled = false,
                // Satellite. A plain road map shows almost nothing of a subdivision this size, and
                // the ground overlay needs real terrain under it to read as a place rather than a
                // floating drawing. Web's estate map and its accountant picker both use hybrid.
                mapType = MapType.HYBRID
            ),
            uiSettings = MapUiSettings(
                // **Google's built-in zoom controls are off because they cannot be positioned.**
                // Bench asked for Centre to sit "on top of plus and minus buttons"; the SDK places
                // its own pair wherever it likes and offers no anchor, so the only way to put
                // anything directly above them is to own them. The replacements below are also
                // styled like the rest of Philview's map furniture rather than like Google's, which
                // is the same reason the amenity pills and the estate badge are hand-built.
                zoomControlsEnabled = false,
                mapToolbarEnabled = false,
                compassEnabled = true
            ),
            contentPadding = PaddingValues(bottom = if (selectedProperty != null || selectedLot != null) 190.dp else 0.dp),
            onMapClick = {
                selectedPropertyId = null
                selectedLotId = null
            },
            onMapLoaded = { isMapLoaded = true }
        ) {
            // Drawn FIRST so the plan and its parcels sit beneath the property pins and the
            // amenity markers -- the overlay is ground, the pins are things on it.
            SitePlanMapLayers(
                lots = lots,
                selectedLotId = selectedLotId,
                onSelectLot = { lot ->
                    selectedLotId = lot?.id
                    // A lot and a property cannot both be selected: they open the same card area
                    // and one would hide the other.
                    selectedPropertyId = null
                },
                showPlan = showSitePlan,
                // Drives the detail/locator switch. Read from the live camera rather than held in a
                // second state, so it cannot disagree with what the map is actually showing.
                cameraPositionState = cameraPositionState,
                visibleStatuses = shownStatuses,
                onZoomToEstate = {
                    cameraPositionState.position =
                        CameraPosition.fromLatLngZoom(defaultMapCenter, defaultMapZoom)
                }
            )

            // **Gated on zoom as well as on the toggle, matching web's `AMENITY_MIN_ZOOM`.**
            // Found by looking at web's rendered map rather than by reasoning: below the detail
            // threshold the plan has already collapsed to its badge, and 25 amenity pins were still
            // drawing -- so the one thing the far-zoom view exists to show, the estate, was buried
            // under a screenful of labels for shops kilometres away. Both thresholds answer the same
            // question ("are we close enough for estate-scale detail?"), so they move together.
            if (showAmenities && showDetailedLayers) {
                AmenityMapMarkers()
            }

            mapMarkers.forEach { marker ->
                key(marker.property.id) {
                    val markerState = remember(marker.position) { MarkerState(position = marker.position) }
                    val hue = markerHueForStatus(marker.property.status)
                    val icon = remember(hue) { BitmapDescriptorFactory.defaultMarker(hue) }
                    val visible = isStatusShown(marker.property.status, shownStatuses)
                    if (visible) {
                        Marker(
                            state = markerState,
                            title = marker.property.name,
                            snippet = marker.property.location,
                            icon = icon,
                            onClick = {
                                selectedPropertyId = marker.property.id
                                selectedLotId = null
                                false
                            }
                        )
                    }
                }
            }
        }

        // Covers the map until the first tile pass completes. Drawn after GoogleMap inside the
        // same Box, so it sits on top; onMapLoaded fires once and never reverts.
        //
        // **After MAP_LOAD_FALLBACK_MS it becomes the site plan rather than a spinner.** Web
        // detects a failed map directly — `useJsApiLoader` hands back a `loadError`. Maps Compose
        // has **no error callback at all**: `onMapLoaded` fires on success and nothing fires on
        // failure, so a map that never loads leaves this spinner up forever. Elapsed time is the
        // only signal available, which makes this a weaker test than web's and worth saying so
        // plainly rather than implying the two platforms detect the same thing.
        //
        // **The GoogleMap stays mounted underneath, deliberately.** Replacing it outright would
        // stop `onMapLoaded` ever firing and make the fallback permanent — a slow connection would
        // be indistinguishable from a broken key. Drawn as an overlay instead, a late-loading map
        // still flips `isMapLoaded` and reclaims the screen on its own.
        if (!isMapLoaded) {
            LaunchedEffect(Unit) {
                delay(MAP_LOAD_FALLBACK_MS)
                loadTimedOut = true
            }
            Surface(
                modifier = Modifier.fillMaxSize(),
                color = MaterialTheme.colorScheme.surfaceVariant
            ) {
                if (loadTimedOut) {
                    Column(
                        modifier = Modifier
                            .fillMaxSize()
                            .verticalScroll(rememberScrollState())
                            .padding(16.dp)
                    ) {
                        MapUnavailableNotice()
                        Spacer(modifier = Modifier.height(12.dp))
                        SitePlanView(savedLotIds = savedLotIds, onToggleSaveLot = toggleSaveLot)
                    }
                } else {
                    Column(
                        modifier = Modifier.fillMaxSize(),
                        horizontalAlignment = Alignment.CenterHorizontally,
                        verticalArrangement = Arrangement.Center
                    ) {
                        CircularProgressIndicator()
                        Spacer(modifier = Modifier.height(12.dp))
                        Text(
                            text = "Loading map…",
                            style = MaterialTheme.typography.bodyMedium,
                            color = MaterialTheme.colorScheme.onSurfaceVariant
                        )
                    }
                }
            }
        }

        // The flat 2D plan, over the map, under the controls (team QA 2026-10-26).
        if (flatPlan && !showingPlanFallback) {
            Surface(modifier = Modifier.fillMaxSize(), color = MaterialTheme.colorScheme.surfaceVariant) {
                Column(
                    modifier = Modifier
                        .fillMaxSize()
                        .verticalScroll(rememberScrollState())
                        .padding(start = 16.dp, end = 16.dp, top = 112.dp, bottom = 16.dp)
                ) {
                    SitePlanView(savedLotIds = savedLotIds, onToggleSaveLot = toggleSaveLot, visibleStatuses = shownStatuses)
                }
            }
        }

        // Layer controls. Without these `showAmenities` would ship permanently false and the
        // amenity markers would be unreachable code -- the map has no other way to turn them on.
        //
        // **Hidden while the flat plan is standing in.** All three toggle layers on a map that is
        // not drawing, so they would be controls that do nothing -- and being a later child of this
        // Box they render straight over the fallback's notice text, which is how the defect was
        // caught on the emulator rather than in review.
        if (!showingPlanFallback) {
            Column(
                modifier = Modifier
                    .align(Alignment.TopStart)
                    .padding(top = 12.dp)
            ) {
                Row(
                    modifier = Modifier
                        .horizontalScroll(rememberScrollState())
                        .padding(horizontal = 12.dp),
                    horizontalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    if (!flatPlan) {
                        MapLayerChip(
                            selected = showSitePlan,
                            label = "Site plan",
                            onClick = { showSitePlan = !showSitePlan }
                        )
                        MapLayerChip(
                            selected = showAmenities,
                            label = "Nearby",
                            onClick = { showAmenities = !showAmenities }
                        )
                    }
                    MapLayerChip(selected = flatPlan, label = "2D plan", onClick = { flatPlan = !flatPlan })
                    MapLayerChip(
                        selected = fullScreen,
                        label = if (fullScreen) "Exit full map" else "Full map",
                        onClick = { fullScreen = !fullScreen }
                    )
                }
                Row(
                    modifier = Modifier
                        .horizontalScroll(rememberScrollState())
                        .padding(horizontal = 12.dp),
                    horizontalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    MAP_STATUS_FILTERS.forEach { status ->
                        MapLayerChip(
                            selected = status in shownStatuses,
                            label = status,
                            onClick = {
                                shownStatuses = if (status in shownStatuses) shownStatuses - status else shownStatuses + status
                            }
                        )
                    }
                }
            }

            // Camera controls: Centre directly on top of the zoom pair, per Bench.
            //
            // Centre used to sit in the layer Row above, between two toggles that change *what is
            // drawn* -- so the one control that moves the *camera* was filed with the ones that
            // change the *content*. It belongs with zoom, and it is the filled one of the three
            // because it is the control a lost customer actually needs.
            if (!flatPlan) Column(
                modifier = Modifier
                    .align(Alignment.CenterEnd)
                    .padding(end = 12.dp),
                verticalArrangement = Arrangement.spacedBy(8.dp),
                horizontalAlignment = Alignment.CenterHorizontally
            ) {
                AssistChip(
                    onClick = {
                        cameraPositionState.position =
                            CameraPosition.fromLatLngZoom(defaultMapCenter, defaultMapZoom)
                    },
                    label = { Text("Centre") },
                    colors = AssistChipDefaults.assistChipColors(
                        containerColor = MaterialTheme.colorScheme.primary,
                        labelColor = MaterialTheme.colorScheme.onPrimary
                    ),
                    border = null, shape = RectangleShape
                )
                MapZoomButton(
                    symbol = "+",
                    contentDescription = "Zoom in",
                    onClick = {
                        cameraPositionState.position = CameraPosition.fromLatLngZoom(
                            cameraPositionState.position.target,
                            cameraPositionState.position.zoom + 1f
                        )
                    }
                )
                MapZoomButton(
                    symbol = "−",
                    contentDescription = "Zoom out",
                    onClick = {
                        cameraPositionState.position = CameraPosition.fromLatLngZoom(
                            cameraPositionState.position.target,
                            cameraPositionState.position.zoom - 1f
                        )
                    }
                )
            }
        }

        // Map chrome. Every branch below describes a selection on a map, and each is a later child
        // of this Box, so while the flat plan is standing in they would draw straight over it --
        // the same defect the layer controls had. `SitePlanView` shows its own lot card, so a
        // second one here would also double it up.
        if (showingPlanFallback || flatPlan) {
            // The plan owns the screen; it carries its own hint and its own lot card.
        } else if (selectedLot != null) {
            Box(
                modifier = Modifier
                    .align(Alignment.BottomCenter)
                    .fillMaxWidth()
                    .navigationBarsPadding()
                    .padding(12.dp)
            ) {
                // The same card the flat Site Plan shows, deliberately -- see its own comment.
                // `onEnquire` stays unwired here exactly as it is there and on web; wiring it on
                // one surface alone would be a per-platform capability difference.
                LotDetailCard(
                    lot = selectedLot,
                    onClose = { selectedLotId = null },
                    onEnquire = null,
                    // Resolved here because this screen already holds the property list; the card
                    // deliberately does not fetch per selection.
                    linkedPropertyName = selectedLot.propertyId?.let { id ->
                        properties.firstOrNull { it.id == id }?.name
                    },
                    isSaved = selectedLot.id in savedLotIds,
                    onToggleSave = { toggleSaveLot(selectedLot) }
                )
            }
        } else if (selectedProperty == null) {
            // **Bottom, not top.** It was `TopCenter`, which put it straight across the Site plan
            // and Nearby chips -- on a phone the top strip is not wide enough for both, and the hint
            // won because it is drawn later. The bottom is free by definition here: this branch only
            // runs when nothing is selected, which is exactly when no card occupies it.
            Surface(
                modifier = Modifier
                    .align(Alignment.BottomCenter)
                    .navigationBarsPadding()
                    .padding(bottom = 12.dp),
                shape = MaterialTheme.shapes.small,
                color = MaterialTheme.colorScheme.surface.copy(alpha = 0.92f)
            ) {
                Text(
                    text = "Tap a parcel or a marker for details.",
                    modifier = Modifier.padding(horizontal = 10.dp, vertical = 6.dp),
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant
                )
            }
        } else {
            Box(
                modifier = Modifier
                    .align(Alignment.BottomCenter)
                    .fillMaxWidth()
                    .navigationBarsPadding()
                    .padding(12.dp)
            ) {
                MapPropertySelectionCard(
                    property = selectedProperty,
                    onOpenAr = onOpenAr,
                    onSchedule = onSchedule,
                    isSaved = isSaved(selectedProperty),
                    onToggleSave = { onToggleSave(selectedProperty) },
                    onOpenDetail = onOpenDetail
                )
            }
        }
    }
    }
    // Full map (team QA 2026-10-26): the same map body in a window over the whole screen.
    if (fullScreen) {
        Dialog(
            onDismissRequest = { fullScreen = false },
            properties = DialogProperties(usePlatformDefaultWidth = false)
        ) {
            Surface(modifier = Modifier.fillMaxSize()) { mapBody(Modifier.fillMaxSize()) }
        }
    } else {
        mapBody(modifier)
    }
}

@Composable
private fun MapPropertySelectionCard(
    property: Property,
    onOpenAr: (Property) -> Unit,
    onSchedule: () -> Unit,
    isSaved: Boolean,
    onToggleSave: () -> Unit,
    onOpenDetail: (Property) -> Unit
) {
    val colorScheme = MaterialTheme.colorScheme
    val hasArModel = property.hasAnyArModel()
    val isAvailable = property.status.equals("Available", ignoreCase = true)
    // One buyer per house: another customer's house shows name and status only.
    val restricted = isListingRestricted(property.id, property.status, rememberHeldPropertyIds() ?: emptySet())
    // Tappable for the same reason the list card is: the two tabs render different
    // components, and a detail route on only one of them is how they drift apart.
    PhilviewCard(
        modifier = Modifier
            .fillMaxWidth()
            .then(if (restricted) Modifier else Modifier.clickable { onOpenDetail(property) })
    ) {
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
                    modifier = Modifier
                        .weight(1f)
                        .padding(end = 8.dp)
                )
                // The map tab needs its own control rather than inheriting `PropertyCard`'s:
                // this is a different component, and leaving it out made the same property
                // savable in one tab and not the other.
                // Plan 2026-09-27 (M2): the IconButton's own 48 dp touch target, not a shrunk 32 dp.
                if (!restricted || isSaved) IconButton(onClick = onToggleSave) {
                    Icon(
                        imageVector = if (isSaved) Icons.Filled.Favorite else Icons.Outlined.FavoriteBorder,
                        contentDescription = if (isSaved) {
                            "Remove ${property.name} from your saved properties"
                        } else {
                            "Save ${property.name} to your saved properties"
                        },
                        tint = if (isSaved) colorScheme.primary else colorScheme.onSurfaceVariant
                    )
                }
                Spacer(modifier = Modifier.width(4.dp))
                StatusBadge(
                    text = property.status,
                    hue = propertyStatusColor(property.status)
                )
            }
            if (restricted) {
                Text(text = TAKEN_LISTING_NOTICE, style = MaterialTheme.typography.bodySmall, color = colorScheme.onSurfaceVariant)
                return@Column
            }
            Text(
                text = property.location,
                style = MaterialTheme.typography.bodySmall,
                color = colorScheme.onSurfaceVariant
            )
            Text(
                text = formatPropertyPrice(property),
                style = MaterialTheme.typography.titleSmall.figure(),
                color = colorScheme.primary
            )
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                PrimaryButton(
                    text = if (hasArModel) "Property AR" else "AR Unavailable",
                    modifier = Modifier.weight(1f),
                    onClick = { onOpenAr(property) },
                    enabled = hasArModel
                )
                OutlineButton(
                    text = if (isAvailable) "Book Visit" else "Unavailable",
                    modifier = Modifier.weight(1f),
                    onClick = onSchedule,
                    enabled = isAvailable,
                    contentColor = colorScheme.primary
                )
            }
        }
    }
}

@Composable
private fun PropertyMapNoCoordinates(
    properties: List<Property>,
    modifier: Modifier = Modifier
) {
    val colorScheme = MaterialTheme.colorScheme
    PhilviewCard(modifier = modifier.fillMaxWidth()) {
        Column(
            modifier = Modifier.padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(8.dp)
        ) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Icon(
                    imageVector = Icons.Outlined.Map,
                    contentDescription = null,
                    tint = colorScheme.primary,
                    modifier = Modifier.size(20.dp)
                )
                Spacer(modifier = Modifier.width(8.dp))
                Text(
                    text = "No map coordinates yet",
                    style = MaterialTheme.typography.titleSmall,
                    color = colorScheme.onSurface
                )
            }
            Text(
                text = "Add `coordinates.lat` and `coordinates.lng` in each property record to display map pins.",
                style = MaterialTheme.typography.bodyMedium,
                color = colorScheme.onSurfaceVariant
            )
            if (properties.isNotEmpty()) {
                Text(
                    text = "Loaded properties: ${properties.size}",
                    style = MaterialTheme.typography.bodySmall,
                    color = colorScheme.onSurfaceVariant
                )
            }
        }
    }
}

private fun markerHueForStatus(status: String): Float {
    return when (status.trim().lowercase()) {
        // Green, like web's pins and both platforms' parcels (team QA 2026-10-26).
        "available" -> BitmapDescriptorFactory.HUE_GREEN
        "reserved" -> BitmapDescriptorFactory.HUE_YELLOW
        "sold" -> BitmapDescriptorFactory.HUE_RED
        else -> BitmapDescriptorFactory.HUE_BLUE
    }
}

private fun Property.toMapPropertyMarker(): MapPropertyMarker? {
    if (!latitude.isFinite() || !longitude.isFinite()) return null
    if (kotlin.math.abs(latitude) < 0.0001 && kotlin.math.abs(longitude) < 0.0001) return null
    return MapPropertyMarker(
        property = this,
        position = LatLng(latitude, longitude)
    )
}
