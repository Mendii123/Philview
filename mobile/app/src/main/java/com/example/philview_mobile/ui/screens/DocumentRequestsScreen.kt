package com.example.philview_mobile.ui.screens

import androidx.compose.ui.graphics.RectangleShape

import com.example.philview_mobile.util.lifecycleLine
import android.widget.Toast
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Add
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.ExposedDropdownMenuBox
import androidx.compose.material3.ExposedDropdownMenuDefaults
import androidx.compose.material3.FloatingActionButton
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import com.example.philview_mobile.R
import com.example.philview_mobile.data.FirebaseProvider
import com.example.philview_mobile.data.FirestoreRepository
import com.example.philview_mobile.model.DOCUMENT_REQUEST_TYPES
import com.example.philview_mobile.model.DocumentRequest
import com.example.philview_mobile.model.UserProfile
import com.example.philview_mobile.ui.components.ListErrorBanner
import com.example.philview_mobile.ui.components.PhilviewCard
import com.example.philview_mobile.ui.components.ListLoadingIndicator
import com.example.philview_mobile.ui.components.PhilviewTopBar
import com.example.philview_mobile.ui.components.StatusBadge
import com.example.philview_mobile.ui.theme.PhilviewSpacing
import com.example.philview_mobile.util.documentRequestStatusColor
import com.example.philview_mobile.util.documentRequestStatusLabel
import com.example.philview_mobile.util.canCancelDocumentRequest
import com.example.philview_mobile.util.documentRequestProblem
import com.example.philview_mobile.util.documentCancellationMessage
import com.example.philview_mobile.ui.components.ConfirmActionDialog
import java.net.HttpURLConnection
import java.net.URL
import kotlin.coroutines.resume
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlinx.coroutines.withContext
import org.json.JSONArray
import org.json.JSONObject

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun DocumentRequestsScreen(user: UserProfile, onBack: () -> Unit) {
    val colorScheme = MaterialTheme.colorScheme
    val context = LocalContext.current
    val coroutineScope = rememberCoroutineScope()
    val baseUrl = remember { context.getString(R.string.philview_web_base_url).trim().trimEnd('/') }

    var requests by remember { mutableStateOf<List<DocumentRequest>>(emptyList()) }
    var errorMessage by rememberSaveable { mutableStateOf<String?>(null) }
    // Q25: cleared in *both* callbacks. Clearing only on success would turn a failed
    // listener into a spinner that never stops. Not saveable — a fresh activity should
    // load again rather than restore a stale "done loading".
    var isLoading by remember { mutableStateOf(true) }
    // B46: survives rotation and process death. `requests` above stays a plain `remember` on
    // purpose — it is Firestore-backed and the listener refills it on recreation.
    var showDialog by rememberSaveable { mutableStateOf(false) }
    // Cancel request (Bench, 2026-10-03: only a `requested` one). All three dialog exits are guarded
    // while the write is in flight; the dialog closes on the result, and a failure goes to the
    // screen's banner, never into a closed dialog.
    var requestToCancel by remember { mutableStateOf<DocumentRequest?>(null) }
    var isCancelling by remember { mutableStateOf(false) }

    requestToCancel?.let { target ->
        ConfirmActionDialog(
            title = "Cancel this request?",
            message = "The accounting team will be told you no longer need a copy of ${target.documentType}. You can request it again later.",
            confirmLabel = if (isCancelling) "Cancelling…" else "Cancel request",
            isDestructive = true,
            onConfirm = {
                if (isCancelling) return@ConfirmActionDialog
                isCancelling = true
                FirestoreRepository.cancelDocumentRequest(target.id)
                    .addOnSuccessListener {
                        coroutineScope.launch {
                            notifyStaffOfDocumentRequest(
                                baseUrl = baseUrl,
                                title = "Document Request Cancelled",
                                message = documentCancellationMessage(target.customerName, target.documentType),
                                requestId = target.id
                            )
                        }
                    }
                    .addOnFailureListener {
                        errorMessage = "Couldn't cancel that request. It may already have been approved."
                    }
                    .addOnCompleteListener {
                        isCancelling = false
                        requestToCancel = null
                    }
            },
            onDismiss = { if (!isCancelling) requestToCancel = null }
        )
    }

    DisposableEffect(user.id) {
        val listener = FirestoreRepository.listenDocumentRequestsByUserId(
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
        PhilviewTopBar(title = "My Documents", onBack = onBack)
        Scaffold(
            contentWindowInsets = WindowInsets(0, 0, 0, 0),
            floatingActionButton = {
                FloatingActionButton(onClick = { showDialog = true }, shape = RectangleShape) {
                    Icon(imageVector = Icons.Filled.Add, contentDescription = "Request Document")
                }
            }
        ) { scaffoldPadding ->
            Column(
                modifier = Modifier
                    .fillMaxSize()
                    .padding(scaffoldPadding)
                    .padding(PhilviewSpacing.lg)
            ) {
                // Q27: above the list, and it never replaces it.
                ListErrorBanner(message = errorMessage)
                LazyColumn(
                    modifier = Modifier
                        .weight(1f)
                        .fillMaxWidth(),
                    contentPadding = PaddingValues(bottom = 88.dp),
                    verticalArrangement = Arrangement.spacedBy(12.dp)
                ) {
                    if (isLoading) {
                        item { ListLoadingIndicator() }
                    } else if (requests.isEmpty()) {
                        item {
                            Text(
                                text = "No document requests yet.",
                                style = MaterialTheme.typography.bodyMedium,
                                color = colorScheme.onSurfaceVariant
                            )
                        }
                    } else {
                        items(requests, key = { it.id }) { request ->
                            DocumentRequestCard(
                                request = request,
                                onCancel = if (canCancelDocumentRequest(request.status)) {
                                    { requestToCancel = request }
                                } else {
                                    null
                                }
                            )
                        }
                    }
                }
            }
        }
    }

    if (showDialog) {
        // B46: the customer's choices survive recreation (all plain Strings, so no Saver needed).
        var selectedType by rememberSaveable { mutableStateOf(DOCUMENT_REQUEST_TYPES.first()) }
        var notes by rememberSaveable { mutableStateOf("") }
        var dialogError by rememberSaveable { mutableStateOf<String?>(null) }
        // Transient affordance rather than data — an expanded dropdown should not be restored.
        var typeExpanded by remember { mutableStateOf(false) }
        // In-flight guard: must come back false, or Submit stays disabled with no live callback
        // left to clear it. Same reasoning as AppointmentsScreen.
        var isSubmitting by remember { mutableStateOf(false) }

        AlertDialog(
            // Guarding only the Cancel button would leave the back gesture and a scrim tap as
            // unguarded routes to the same "I cancelled it" misbelief.
            onDismissRequest = { if (!isSubmitting) showDialog = false },
            title = { Text(text = "Request Document") },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                    ExposedDropdownMenuBox(
                        expanded = typeExpanded,
                        onExpandedChange = { typeExpanded = !typeExpanded }
                    ) {
                        OutlinedTextField(
                            value = selectedType,
                            onValueChange = { },
                            label = { Text("Document Type") },
                            trailingIcon = { ExposedDropdownMenuDefaults.TrailingIcon(expanded = typeExpanded) },
                            modifier = Modifier
                                .fillMaxWidth()
                                .menuAnchor(),
                            readOnly = true,
                            colors = ExposedDropdownMenuDefaults.outlinedTextFieldColors()
                        )
                        DropdownMenu(
                            expanded = typeExpanded,
                            onDismissRequest = { typeExpanded = false }
                        ) {
                            DOCUMENT_REQUEST_TYPES.forEach { type ->
                                DropdownMenuItem(
                                    text = { Text(type) },
                                    onClick = {
                                        selectedType = type
                                        typeExpanded = false
                                    }
                                )
                            }
                        }
                    }
                    OutlinedTextField(
                        value = notes,
                        onValueChange = { notes = it },
                        label = { Text(if (selectedType == "Other") "Notes" else "Notes (Optional)") },
                        modifier = Modifier.fillMaxWidth(),
                        singleLine = false,
                        maxLines = 4
                    )
                    if (!dialogError.isNullOrBlank()) {
                        Text(
                            text = dialogError.orEmpty(),
                            style = MaterialTheme.typography.labelSmall,
                            color = MaterialTheme.colorScheme.error
                        )
                    }
                }
            },
            confirmButton = {
                TextButton(
                    enabled = !isSubmitting,
                    onClick = {
                        dialogError = documentRequestProblem(selectedType, notes, requests)
                        if (dialogError != null) return@TextButton
                        val name = listOf(user.firstName, user.lastName).filter { it.isNotBlank() }.joinToString(" ")
                        val request = DocumentRequest(
                            customerId = user.id,
                            customerName = name.ifBlank { user.email },
                            customerEmail = user.email,
                            documentType = selectedType,
                            notes = notes.takeIf { it.isNotBlank() }
                        )
                        isSubmitting = true
                        FirestoreRepository.createDocumentRequest(request)
                            .addOnSuccessListener { ref ->
                                isSubmitting = false
                                showDialog = false
                                Toast.makeText(context, "Document request sent.", Toast.LENGTH_SHORT).show()
                                coroutineScope.launch {
                                    notifyStaffOfDocumentRequest(
                                        baseUrl = baseUrl,
                                        title = "New Document Request",
                                        message = "${request.customerName} requested a copy of: $selectedType.",
                                        requestId = ref.id
                                    )
                                }
                            }
                            .addOnFailureListener { ex ->
                                isSubmitting = false
                                dialogError = ex.localizedMessage ?: "Failed to submit request."
                            }
                    }, shape = RectangleShape
                ) {
                    // Q35 / B41: `enabled` alone already stopped the duplicate write, but the
                    // label never changed, so the button looked live and inert -- which is the
                    // exact condition B41 says provokes the repeat tap. Matches
                    // `AppointmentsScreen`'s dialog, the reference implementation.
                    Text(
                        text = if (isSubmitting) "Submitting..." else "Submit",
                        color = MaterialTheme.colorScheme.primary
                    )
                }
            },
            dismissButton = {
                // Q35: this was unguarded, so Cancel closed the dialog while the write was still
                // in flight and landed anyway -- the customer believed they had cancelled a
                // request that was in fact created.
                TextButton(enabled = !isSubmitting, onClick = { showDialog = false }, shape = RectangleShape) {
                    Text(text = "Cancel")
                }
            }
        )
    }
}

@Composable
private fun DocumentRequestCard(request: DocumentRequest, onCancel: (() -> Unit)?) {
    val colorScheme = MaterialTheme.colorScheme
    PhilviewCard(modifier = Modifier.fillMaxWidth()) {
        Column(modifier = Modifier.padding(16.dp)) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                Text(
                    text = request.documentType,
                    color = colorScheme.onSurface,
                    style = MaterialTheme.typography.bodyLarge,
                    modifier = Modifier
                        .weight(1f)
                        .padding(end = 8.dp)
                )
                StatusBadge(
                    text = documentRequestStatusLabel(request.status),
                    hue = documentRequestStatusColor(request.status)
                )
            }
            lifecycleLine("Requested" to request.createdAt, "${documentRequestStatusLabel(request.status)}" to request.respondedAt)?.let { dates ->
                Spacer(modifier = Modifier.height(4.dp))
                Text(text = dates, style = MaterialTheme.typography.labelSmall, color = colorScheme.onSurfaceVariant)
            }
            val notes = request.notes
            if (!notes.isNullOrBlank()) {
                Spacer(modifier = Modifier.height(8.dp))
                Text(text = notes, color = colorScheme.onSurfaceVariant)
            }
            Spacer(modifier = Modifier.height(12.dp))
            val staffNote = request.staffNote
            if (!staffNote.isNullOrBlank()) {
                PhilviewCard(
                    modifier = Modifier.fillMaxWidth(),
                    backgroundColor = colorScheme.primary.copy(alpha = 0.05f)
                ) {
                    Column(modifier = Modifier.padding(12.dp)) {
                        Text(
                            text = "Staff note",
                            style = MaterialTheme.typography.labelMedium,
                            color = colorScheme.primary
                        )
                        Spacer(modifier = Modifier.height(4.dp))
                        Text(text = staffNote, color = colorScheme.onSurface)
                    }
                }
            } else if (request.status.equals("requested", ignoreCase = true)) {
                Text(
                    text = "Awaiting review from our team.",
                    style = MaterialTheme.typography.bodySmall,
                    color = colorScheme.onSurfaceVariant
                )
            }
            if (onCancel != null) {
                TextButton(onClick = onCancel, shape = RectangleShape) {
                    Text(text = "Cancel request", color = colorScheme.error)
                }
            }
        }
    }
}

private suspend fun fetchDocumentRequestIdToken(): String? = suspendCancellableCoroutine { continuation ->
    val firebaseUser = FirebaseProvider.auth.currentUser
    if (firebaseUser == null) {
        continuation.resume(null)
        return@suspendCancellableCoroutine
    }
    firebaseUser.getIdToken(false)
        .addOnSuccessListener { result -> continuation.resume(result.token) }
        .addOnFailureListener { continuation.resume(null) }
}

internal suspend fun notifyStaffOfDocumentRequest(
    baseUrl: String,
    title: String,
    message: String,
    requestId: String
) {
    val idToken = fetchDocumentRequestIdToken() ?: return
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
                put("type", "document_request")
                put("title", title)
                put("message", message)
                put("relatedId", requestId)
            }
            val payload = JSONObject().apply {
                put("roles", JSONArray(listOf("accountant")))
                put("notification", notification)
            }
            connection.outputStream.use { stream -> stream.write(payload.toString().toByteArray()) }
            connection.responseCode
            connection.disconnect()
        }
    }
    // Non-fatal by design, mirrors ChatbotScreen's notifyStaffOfEscalation/notifyStaffOfReschedule -
    // the request itself already succeeded; staff not being pinged is not worth surfacing as an error.
}
