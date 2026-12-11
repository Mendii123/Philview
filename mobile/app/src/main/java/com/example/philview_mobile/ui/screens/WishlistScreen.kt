package com.example.philview_mobile.ui.screens

import androidx.compose.ui.graphics.RectangleShape

import com.example.philview_mobile.util.isListingRestricted
import com.example.philview_mobile.ui.components.rememberHeldPropertyIds
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import com.example.philview_mobile.data.FirestoreRepository
import com.example.philview_mobile.model.Lot
import com.example.philview_mobile.model.Property
import com.example.philview_mobile.model.UserProfile
import com.example.philview_mobile.model.WishlistEntry
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.FavoriteBorder
import com.example.philview_mobile.ui.components.ListEmptyState
import com.example.philview_mobile.ui.components.ListErrorBanner
import com.example.philview_mobile.ui.components.ListLoadingIndicator
import com.example.philview_mobile.ui.components.PhilviewTopBar
import com.example.philview_mobile.ui.components.PropertyCard
import com.example.philview_mobile.ui.theme.PhilviewSpacing
import com.example.philview_mobile.util.hasAnyArModel
import com.example.philview_mobile.util.selectSavedLots
import com.example.philview_mobile.util.selectWishlistProperties

/**
 * The customer's saved properties (C33).
 *
 * Reads `users/{uid}/wishlist` and joins the ids against the live `properties`
 * catalog rather than storing a copy of each property -- see [WishlistEntry] for why.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun WishlistScreen(
    user: UserProfile,
    onBack: () -> Unit,
    onOpenDetail: (Property) -> Unit,
    onOpenAr: (Property) -> Unit,
    onSchedule: () -> Unit
) {
    // One buyer per house: another customer's house shows photo, name and status only.
    val heldIds = rememberHeldPropertyIds()
    var entries by remember { mutableStateOf<List<WishlistEntry>>(emptyList()) }
    var properties by remember { mutableStateOf<List<Property>>(emptyList()) }
    var errorMessage by remember { mutableStateOf<String?>(null) }

    // Two listeners feeding one list, so they get two flags rather than one shared
    // one: a slow catalog read must not make the wishlist claim "nothing saved yet",
    // and vice versa. Both are cleared in `onError` as well as `onUpdate` -- cleared
    // only on success, a permission failure becomes a spinner that never stops.
    var isLoadingWishlist by remember { mutableStateOf(true) }
    var isLoadingProperties by remember { mutableStateOf(true) }
    // Saved parcels (web Q87 L12), with their own flags for the same reason as the two above.
    var savedLotIds by remember { mutableStateOf<Set<String>>(emptySet()) }
    var lots by remember { mutableStateOf<List<Lot>>(emptyList()) }
    var isLoadingSavedLots by remember { mutableStateOf(true) }
    var isLoadingLots by remember { mutableStateOf(true) }

    DisposableEffect(user.id) {
        val wishlistListener = FirestoreRepository.listenWishlist(
            userId = user.id,
            onUpdate = { list ->
                entries = list
                isLoadingWishlist = false
            },
            onError = { error ->
                errorMessage = error.localizedMessage
                isLoadingWishlist = false
            }
        )
        val propertiesListener = FirestoreRepository.listenProperties(
            onUpdate = { list ->
                properties = list
                isLoadingProperties = false
            },
            onError = { error ->
                errorMessage = error.localizedMessage
                isLoadingProperties = false
            }
        )
        val savedLotsListener = FirestoreRepository.listenSavedLots(
            userId = user.id,
            onUpdate = { ids ->
                savedLotIds = ids
                isLoadingSavedLots = false
            },
            onError = { error ->
                errorMessage = error.localizedMessage
                isLoadingSavedLots = false
            }
        )
        val lotsListener = FirestoreRepository.listenLots(
            onUpdate = { list ->
                lots = list
                isLoadingLots = false
            },
            onError = { error ->
                errorMessage = error.localizedMessage
                isLoadingLots = false
            }
        )
        onDispose {
            wishlistListener.remove()
            propertiesListener.remove()
            savedLotsListener.remove()
            lotsListener.remove()
        }
    }

    val selection = selectWishlistProperties(entries = entries, properties = properties)
    val savedLots = selectSavedLots(savedLotIds = savedLotIds, lots = lots)
    val hasSavedLots = savedLotIds.isNotEmpty()
    val isLoading = isLoadingWishlist || isLoadingProperties || isLoadingSavedLots || isLoadingLots
    // A delisted save has no card, so no heart to un-save it with: without this it stays forever.
    // Offered only when the catalog really loaded: after a failed read `properties` is empty, every
    // save looks delisted, and this would delete them all.
    val clearDelistedSaves: (() -> Unit)? = if (properties.isNotEmpty() && selection.missingIds.isNotEmpty()) {
        { selection.missingIds.forEach { FirestoreRepository.removeFromWishlist(user.id, it) } }
    } else {
        null
    }
    val clearDelistedLabel = if (selection.missingCount == 1) "Remove it" else "Remove them"

    Column(modifier = Modifier.fillMaxSize()) {
        PhilviewTopBar(title = "Saved Properties", onBack = onBack)
        Scaffold { padding ->
            Column(
                modifier = Modifier
                    .fillMaxSize()
                    .padding(padding)
                    .padding(PhilviewSpacing.lg)
            ) {
                // Above the list and never replacing it: an error is extra information
                // about the data, not a substitute for rows the customer can still act on.
                ListErrorBanner(message = errorMessage)
                if (isLoading) {
                    ListLoadingIndicator()
                } else if (selection.isEmpty && !hasSavedLots) {
                    // A bare line of grey text here read as though something had failed to
                    // load rather than as a resting state. The heart is the same glyph the
                    // customer taps to fill this screen, so it explains the instruction
                    // below it without repeating it.
                    ListEmptyState(
                        icon = Icons.Outlined.FavoriteBorder,
                        title = "Nothing saved yet",
                        message = "Tap the heart on any property or lot to keep it here."
                    )
                } else if (selection.onlyMissing && !hasSavedLots) {
                    // Everything saved has left the catalog. The note alone above a blank list
                    // read as a failed load (emulator UI audit, M3): the resting empty state, with
                    // the note as its message, says both what happened and what to do.
                    ListEmptyState(
                        icon = Icons.Outlined.FavoriteBorder,
                        title = "Nothing to show",
                        message = (if (selection.missingCount == 1) {
                            "The property you saved is no longer listed."
                        } else {
                            "The ${selection.missingCount} properties you saved are no longer listed."
                        }) + " Tap the heart on any property or lot to keep it here."
                    )
                    clearDelistedSaves?.let { clear ->
                        TextButton(onClick = clear, modifier = Modifier.fillMaxWidth(), shape = RectangleShape) { Text(clearDelistedLabel) }
                    }
                } else {
                    if (selection.missingCount > 0) {
                        // Said out loud rather than swallowed. The customer saved these and
                        // they are gone from the catalog; a shorter list with no explanation
                        // is the "collapse a failure into nothing" shape, one screen over.
                        Text(
                            text = if (selection.missingCount == 1) {
                                "1 saved property is no longer listed."
                            } else {
                                "${selection.missingCount} saved properties are no longer listed."
                            },
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                            modifier = Modifier.padding(bottom = PhilviewSpacing.sm)
                        )
                        clearDelistedSaves?.let { clear ->
                            TextButton(onClick = clear, shape = RectangleShape) { Text(clearDelistedLabel) }
                        }
                    }
                    LazyColumn(
                        // weight(1f), not fillMaxSize(): the banner and the note above are
                        // measured first, and fillMaxSize() here renders a zero-height list.
                        modifier = Modifier
                            .fillMaxWidth()
                            .weight(1f),
                        verticalArrangement = Arrangement.spacedBy(PhilviewSpacing.md)
                    ) {
                        items(selection.properties, key = { it.id }) { property ->
                            val hasArModel = property.hasAnyArModel()
                            PropertyCard(
                                property = property,
                                restricted = isListingRestricted(property.id, property.status, heldIds ?: emptySet()),
                                // B77: card tap opens the property's own page, matching every
                                // other properties surface (list, map, Dashboard) since B71 --
                                // AR is a separate, gated action, not the card's only destination.
                                // A saved property with no AR model used to be untappable here.
                                onClick = { onOpenDetail(property) },
                                onPrimaryAction = if (hasArModel) {
                                    { onOpenAr(property) }
                                } else {
                                    null
                                },
                                onSecondaryAction = onSchedule,
                                // Every card here is saved by definition, so the control is
                                // an unsave. Removing the last one lands on the empty state.
                                isSaved = true,
                                onToggleSave = {
                                    FirestoreRepository.removeFromWishlist(user.id, property.id)
                                        .addOnFailureListener { error ->
                                            errorMessage = error.localizedMessage
                                        }
                                }
                            )
                        }
                        // Saved parcels (web Q87 L12): the same card the site plan shows for a
                        // tapped parcel, so wording, rate and the enquire rule cannot drift.
                        if (hasSavedLots) {
                            item(key = "saved-lots-header") {
                                Column {
                                    Text(
                                        text = "Saved lots",
                                        style = MaterialTheme.typography.titleMedium
                                    )
                                    if (savedLots.unavailableCount > 0) {
                                        Text(
                                            text = if (savedLots.unavailableCount == 1) {
                                                "1 saved lot is no longer available."
                                            } else {
                                                "${savedLots.unavailableCount} saved lots are no longer available."
                                            },
                                            style = MaterialTheme.typography.bodySmall,
                                            color = MaterialTheme.colorScheme.onSurfaceVariant
                                        )
                                    }
                                }
                            }
                            items(savedLots.lots, key = { "lot-${it.id}" }) { lot ->
                                LotDetailCard(
                                    lot = lot,
                                    onClose = null,
                                    onEnquire = null,
                                    linkedPropertyName = lot.propertyId?.let { id ->
                                        properties.firstOrNull { it.id == id }?.name
                                    },
                                    isSaved = true,
                                    onToggleSave = {
                                        FirestoreRepository.removeSavedLot(user.id, lot.id)
                                            .addOnFailureListener { error ->
                                                errorMessage = error.localizedMessage
                                            }
                                    }
                                )
                            }
                        }
                    }
                }
            }
        }
    }
}
