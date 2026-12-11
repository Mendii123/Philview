package com.example.philview_mobile.ui.unityeditor

import androidx.compose.ui.graphics.RectangleShape

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import androidx.compose.ui.window.DialogProperties
import com.example.philview_mobile.data.AppPreferences
import com.example.philview_mobile.data.FirestoreRepository
import com.example.philview_mobile.model.LegalSection
import com.example.philview_mobile.util.LegalDocumentIds
import com.example.philview_mobile.util.interiorPolicyFingerprint
import com.example.philview_mobile.util.interiorPolicySection

/**
 * Shows the interior customization policy (a Terms section, util/InteriorPolicy.kt) before the furniture
 * editor opens. Agreed once per account on this device, and again whenever the wording changes. If the
 * policy cannot be read the editor stays closed: nobody agrees to text they were not shown.
 */
@Composable
internal fun InteriorPolicyGate(uid: String, onAccepted: () -> Unit, onDeclined: () -> Unit) {
    val context = LocalContext.current
    var section by remember { mutableStateOf<LegalSection?>(null) }
    var unavailable by remember { mutableStateOf(false) }

    DisposableEffect(Unit) {
        val listener = FirestoreRepository.listenLegalDocument(
            documentId = LegalDocumentIds.TERMS,
            onUpdate = { terms ->
                section = interiorPolicySection(terms)
                unavailable = section == null
            },
            onError = { unavailable = section == null }
        )
        onDispose { listener.remove() }
    }

    val policy = section
    val alreadyAgreed = policy != null && uid.isNotBlank() &&
        AppPreferences.agreedInteriorPolicy(context, uid) == interiorPolicyFingerprint(policy)
    LaunchedEffect(alreadyAgreed) { if (alreadyAgreed) onAccepted() }
    if (alreadyAgreed) return

    val properties = DialogProperties(dismissOnClickOutside = false)
    when {
        policy != null -> AlertDialog(
            onDismissRequest = onDeclined,
            properties = properties,
            title = { Text(policy.heading) },
            text = {
                Column(
                    modifier = Modifier.heightIn(max = 420.dp).verticalScroll(rememberScrollState()),
                    verticalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    policy.paragraphs.forEach { Text(it, style = MaterialTheme.typography.bodyMedium) }
                    policy.items.forEach { Text("•  $it", style = MaterialTheme.typography.bodyMedium) }
                    Text(
                        "By tapping I agree, you agree to this policy. It is also in the Terms and Conditions.",
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant
                    )
                }
            },
            confirmButton = {
                TextButton(onClick = {
                    if (uid.isNotBlank()) AppPreferences.setAgreedInteriorPolicy(context, uid, interiorPolicyFingerprint(policy))
                    onAccepted()
                }, shape = RectangleShape) { Text("I agree") }
            },
            dismissButton = { TextButton(onClick = onDeclined, shape = RectangleShape) { Text("Not now") } }
        )

        unavailable -> AlertDialog(
            onDismissRequest = onDeclined,
            properties = properties,
            title = { Text("Interior customization policy") },
            text = { Text("We couldn't load the policy you need to agree to before using the editor. Check your connection and try again.") },
            confirmButton = { TextButton(onClick = onDeclined, shape = RectangleShape) { Text("Close") } }
        )
    }
}
