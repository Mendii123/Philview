package com.example.philview_mobile.ui.screens

import com.example.philview_mobile.util.lifecycleLine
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
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import com.example.philview_mobile.data.FirestoreRepository
import com.example.philview_mobile.model.InteriorRequest
import com.example.philview_mobile.model.UserProfile
import com.example.philview_mobile.ui.components.ListErrorBanner
import com.example.philview_mobile.ui.components.PhilviewCard
import com.example.philview_mobile.ui.components.ListLoadingIndicator
import com.example.philview_mobile.ui.components.PhilviewTopBar
import com.example.philview_mobile.ui.components.StatusBadge
import com.example.philview_mobile.ui.theme.PhilviewSpacing
import com.example.philview_mobile.util.interiorRequestStatusColor
import com.example.philview_mobile.util.interiorSummaryLines
import com.example.philview_mobile.util.defaultEditorFloorId
import com.example.philview_mobile.model.Property
import com.example.philview_mobile.ui.components.SecondaryButton
import com.example.philview_mobile.ui.unityeditor.UnityFurnitureEditorActivity
import androidx.compose.ui.platform.LocalContext

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun InteriorRequestsScreen(user: UserProfile, onBack: () -> Unit) {
    var requests by remember { mutableStateOf<List<InteriorRequest>>(emptyList()) }
    var errorMessage by remember { mutableStateOf<String?>(null) }
    // Q25: cleared in *both* callbacks. Clearing only on success would turn a failed
    // listener into a spinner that never stops.
    var isLoading by remember { mutableStateOf(true) }
    // The catalogue, so "View in 3D" can hand the editor the property it opens (2026-10-03).
    var properties by remember { mutableStateOf<List<Property>>(emptyList()) }
    var catalogueLoaded by remember { mutableStateOf(false) }
    val context = LocalContext.current

    DisposableEffect(Unit) {
        val listener = FirestoreRepository.listenProperties(
            onUpdate = { list ->
                properties = list
                catalogueLoaded = true
            },
            onError = { error -> errorMessage = error.localizedMessage }
        )
        onDispose { listener.remove() }
    }

    DisposableEffect(user.id) {
        val listener = FirestoreRepository.listenInteriorRequestsByUserId(
            userId = user.id,
            onUpdate = { list ->
                requests = list // newest created first, from the repository
                isLoading = false
            },
            onError = { error ->
                errorMessage = error.localizedMessage
                isLoading = false
            }
        )
        onDispose { listener.remove() }
    }

    Column(modifier = Modifier.fillMaxSize()) {
        PhilviewTopBar(title = "My Interior Requests", onBack = onBack)
        Scaffold { padding ->
            Column(
                modifier = Modifier
                    .fillMaxSize()
                    .padding(padding)
                    .padding(PhilviewSpacing.lg)
            ) {
                // Q27: this screen used to check the error *first* and return early, so a
                // late or transient listener failure blanked out requests the customer
                // could still read. The banner sits above the content instead and leaves
                // it alone -- stale rows beat an empty screen.
                ListErrorBanner(message = errorMessage)
                if (isLoading) {
                    ListLoadingIndicator()
                } else if (requests.isEmpty()) {
                    Text(
                        text = "No interior requests yet. Submit a design from a property's AR view.",
                        style = MaterialTheme.typography.bodyMedium
                    )
                } else {
                    LazyColumn(
                        // Q34's last leftover: `fillMaxSize()` on a Column child that sits below
                        // the error banner. It happened to render because the banner is measured
                        // first, but `weight(1f)` is what actually expresses "take the rest",
                        // and it matches the four screens Q32 converted.
                        modifier = Modifier
                            .fillMaxWidth()
                            .weight(1f),
                        verticalArrangement = Arrangement.spacedBy(PhilviewSpacing.md)
                    ) {
                        items(requests, key = { it.id }) { request ->
                            val property = properties.firstOrNull { it.id == request.propertyId }
                            InteriorRequestCard(
                                request = request,
                                catalogueLoaded = catalogueLoaded,
                                // Bench, 2026-10-03: a request -- pending or approved -- must be viewable.
                                // The editor shows the saved layout and switches floors itself.
                                onView = property?.let { target ->
                                    {
                                        context.startActivity(
                                            UnityFurnitureEditorActivity.createIntent(
                                                context = context,
                                                propertyId = target.id,
                                                floorId = defaultEditorFloorId(target.arModels.keys, target.stories),
                                                entrySource = "interior_requests",
                                                propertySnapshot = target
                                            )
                                        )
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

@Composable
private fun InteriorRequestCard(request: InteriorRequest, catalogueLoaded: Boolean, onView: (() -> Unit)?) {
    PhilviewCard(modifier = Modifier.fillMaxWidth()) {
        Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            Text(text = request.propertyName, style = MaterialTheme.typography.titleMedium)
            StatusBadge(text = request.status, hue = interiorRequestStatusColor(request.status))
            lifecycleLine("Submitted" to request.createdAt, request.status to request.respondedAt)?.let { dates ->
                Text(text = dates, style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
            }
            // One request per property; one line per floor inside it.
            interiorSummaryLines(request.details).forEach { line ->
                Text(text = line, style = MaterialTheme.typography.bodyMedium)
            }
            if (!request.staffNote.isNullOrBlank()) {
                PhilviewCard {
                    Column(modifier = Modifier.padding(12.dp)) {
                        Text(text = "Director note", style = MaterialTheme.typography.labelMedium)
                        Text(text = request.staffNote, style = MaterialTheme.typography.bodySmall)
                    }
                }
            } else if (request.status == "Pending") {
                Text(
                    text = "Awaiting review from our team.",
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant
                )
            }
            if (onView != null) {
                SecondaryButton(text = "View in 3D", modifier = Modifier.fillMaxWidth(), onClick = onView)
            } else if (catalogueLoaded) {
                Text(
                    text = "This property is no longer in the catalogue, so the design cannot be shown.",
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant
                )
            }
        }
    }
}
