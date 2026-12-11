package com.example.philview_mobile.ui.components

import android.widget.Toast
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import com.example.philview_mobile.R
import com.example.philview_mobile.data.FirestoreRepository
import com.example.philview_mobile.ui.screens.notifyStaffOfReply
import com.example.philview_mobile.util.REPLY_MAX_LENGTH
import com.example.philview_mobile.util.ThreadKind
import com.example.philview_mobile.util.ThreadMessage
import com.example.philview_mobile.util.ThreadState
import com.example.philview_mobile.util.canFollowUp
import com.example.philview_mobile.util.customerCanReply
import com.example.philview_mobile.util.formatDisplayDateTime
import kotlinx.coroutines.launch

/**
 * The reply thread under an inquiry or an appointment (team QA 2026-10-25, web `ReplyThread.tsx`):
 * every message oldest first, a reply box on the customer's turn, otherwise who it is waiting for,
 * and on an open inquiry waiting for staff a once-a-day "Follow up".
 */
@Composable
fun ReplyThreadSection(
    kind: ThreadKind,
    recordId: String,
    customerUid: String,
    customerName: String,
    department: String?,
    subject: String,
    /** An inquiry answered before the history existed has only its `response` field: shown as staff's. */
    legacyResponse: String? = null
) {
    val colorScheme = MaterialTheme.colorScheme
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val baseUrl = remember { context.getString(R.string.philview_web_base_url).trim().trimEnd('/') }
    var stored by remember(recordId) { mutableStateOf<List<ThreadMessage>>(emptyList()) }
    var state by remember(recordId) { mutableStateOf(ThreadState()) }
    var draft by rememberSaveable(recordId) { mutableStateOf("") }
    // In-flight guard stays unsaved: restoring `true` would leave the button disabled for good.
    var busy by remember(recordId) { mutableStateOf(false) }

    DisposableEffect(kind, recordId) {
        val messages = FirestoreRepository.listenThread(kind, recordId) { stored = it }
        val turn = FirestoreRepository.listenThreadState(kind, recordId) { state = it }
        onDispose {
            messages.remove()
            turn.remove()
        }
    }

    val messages = if (stored.isEmpty() && !legacyResponse.isNullOrBlank()) {
        listOf(ThreadMessage(id = "legacy", message = legacyResponse, fromCustomer = false))
    } else stored
    val myTurn = customerCanReply(kind, state.nextReplyBy)

    Column(verticalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.fillMaxWidth()) {
        if (messages.isNotEmpty()) {
            Text("Replies", style = MaterialTheme.typography.labelLarge, color = colorScheme.onSurface)
            messages.forEach { m ->
                Column(modifier = Modifier.padding(vertical = 2.dp)) {
                    val who = if (m.fromCustomer) "You" else (m.authorName ?: "Philstar team")
                    val stamp = m.createdAt?.let { " · ${formatDisplayDateTime(it)}" }.orEmpty()
                    Text("$who$stamp", style = MaterialTheme.typography.labelSmall, color = colorScheme.onSurfaceVariant)
                    Text(m.message, style = MaterialTheme.typography.bodyMedium, color = colorScheme.onSurface)
                }
            }
        }

        if (myTurn) {
            OutlinedTextField(
                value = draft,
                onValueChange = { draft = it.take(REPLY_MAX_LENGTH) },
                label = { Text("Your reply") },
                minLines = 2,
                modifier = Modifier.fillMaxWidth()
            )
            PrimaryButton(
                text = if (busy) "Sending..." else "Send reply",
                enabled = !busy && draft.isNotBlank(),
                onClick = {
                    busy = true
                    val reopen = kind == ThreadKind.INQUIRIES && state.status == "Resolved"
                    FirestoreRepository.sendCustomerReply(kind, recordId, draft, customerUid, customerName, reopen)
                        .addOnSuccessListener {
                            draft = ""
                            Toast.makeText(context, "Reply sent.", Toast.LENGTH_SHORT).show()
                            scope.launch {
                                notifyStaffOfReply(
                                    baseUrl, kind, department, recordId, "Customer Reply",
                                    "${customerName.ifBlank { "A customer" }} replied about $subject."
                                )
                            }
                        }
                        .addOnFailureListener {
                            Toast.makeText(context, "Couldn't send your reply. Try again.", Toast.LENGTH_SHORT).show()
                        }
                        .addOnCompleteListener { busy = false }
                }
            )
        } else {
            Text(
                "Waiting for our team to reply. You can reply again after that.",
                style = MaterialTheme.typography.bodySmall,
                color = colorScheme.onSurfaceVariant
            )
        }

        if (kind == ThreadKind.INQUIRIES && canFollowUp(state)) {
            OutlineButton(
                text = "Follow up",
                enabled = !busy,
                onClick = {
                    busy = true
                    FirestoreRepository.sendInquiryFollowUp(recordId)
                        .addOnSuccessListener {
                            Toast.makeText(context, "Follow-up sent. Our team has been reminded.", Toast.LENGTH_SHORT).show()
                            scope.launch {
                                notifyStaffOfReply(
                                    baseUrl, kind, department, recordId, "Inquiry Follow-up",
                                    "${customerName.ifBlank { "A customer" }} is following up on their inquiry about $subject."
                                )
                            }
                        }
                        .addOnFailureListener {
                            Toast.makeText(context, "Couldn't send the follow-up. You can follow up once a day.", Toast.LENGTH_SHORT).show()
                        }
                        .addOnCompleteListener { busy = false }
                }
            )
        } else if (kind == ThreadKind.INQUIRIES && state.followUpAt != null && state.status != "Resolved") {
            Text(
                "You followed up on ${formatDisplayDateTime(state.followUpAt!!)}. You can follow up again a day later.",
                style = MaterialTheme.typography.bodySmall,
                color = colorScheme.onSurfaceVariant
            )
        }
    }
}
