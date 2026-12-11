package com.example.philview_mobile.ui.screens

import androidx.compose.ui.graphics.RectangleShape

import androidx.compose.foundation.Image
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
import androidx.compose.foundation.gestures.scrollBy
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.isImeVisible
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.ArrowBack
import androidx.compose.material.icons.automirrored.outlined.ArrowForward
import androidx.compose.material.icons.automirrored.outlined.Send
import androidx.compose.material.icons.outlined.AddPhotoAlternate
import androidx.compose.material.icons.outlined.Close
import androidx.compose.material.icons.outlined.Delete
import androidx.compose.material.icons.outlined.Edit
import androidx.compose.material.icons.outlined.History
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.TextButton
import androidx.compose.material3.Icon
import com.example.philview_mobile.ui.components.SquareIconButton as IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.SuggestionChip
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.setValue
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import android.Manifest
import android.content.Context
import android.net.Uri
import android.util.Log
import coil.compose.AsyncImage
import androidx.compose.ui.layout.ContentScale
import com.example.philview_mobile.model.Property
import com.example.philview_mobile.util.chatInputLimit
import com.example.philview_mobile.util.CHAT_SUGGESTIONS
import com.example.philview_mobile.util.IMAGE_SEARCH_CHAT_USER_TEXT
import com.example.philview_mobile.util.imageSearchChatReply
import com.example.philview_mobile.util.PhotoSearchResult
import com.example.philview_mobile.util.photoSearchChatReply
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.example.philview_mobile.R
import com.example.philview_mobile.data.FirebaseProvider
import com.example.philview_mobile.data.FirestoreRepository
import com.example.philview_mobile.model.AppointmentPrefill
import com.example.philview_mobile.model.ChatMessage
import com.example.philview_mobile.model.DocumentRequest
import com.example.philview_mobile.model.ChatSender
import com.example.philview_mobile.model.PropertyIntent
import com.example.philview_mobile.model.UserProfile
import com.example.philview_mobile.ui.components.PhilipReply
import com.example.philview_mobile.ui.components.PhilviewCard
import com.example.philview_mobile.ui.theme.PhilviewSpacing
import com.example.philview_mobile.util.ChatAction
import com.example.philview_mobile.util.appointmentBookingRequested
import com.example.philview_mobile.util.appointmentCancellationRequested
import com.example.philview_mobile.util.ThreadKind
import com.example.philview_mobile.util.appointmentSlotProblem
import com.example.philview_mobile.util.ChatContract
import com.example.philview_mobile.util.chatPropertyIntent
import com.example.philview_mobile.util.chatThinkingLabel
import com.example.philview_mobile.util.restoreChatMessages
import com.example.philview_mobile.util.toStoredChatMessage
import com.example.philview_mobile.util.PastConversation
import com.example.philview_mobile.util.PhilipChatNotes
import com.example.philview_mobile.util.StoredChatMessage
import com.example.philview_mobile.util.announceAction
import com.example.philview_mobile.util.isActionAnnouncement
import java.time.Instant
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.time.format.FormatStyle
import com.example.philview_mobile.util.ChatResponse
import com.example.philview_mobile.util.PHILIP_BASIC_MODE_NOTICE
import com.example.philview_mobile.util.buildCompanyChatSummary
import com.example.philview_mobile.util.parseChatResponse
import com.example.philview_mobile.util.philipHeaderStatus
import com.example.philview_mobile.util.sanitizeChatReply
import com.example.philview_mobile.util.newCustomerInquiry
import com.example.philview_mobile.util.normalizeInquiryDepartment
import java.net.HttpURLConnection
import java.net.URL
import java.util.UUID
import kotlinx.coroutines.Dispatchers
import com.google.android.gms.tasks.Task
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlinx.coroutines.withContext
import org.json.JSONArray
import org.json.JSONObject
import kotlin.coroutines.resume
import com.example.philview_mobile.ui.theme.PhilviewStatus

@OptIn(ExperimentalLayoutApi::class)
@Composable
fun ChatbotScreen(
    user: UserProfile,
    onClose: () -> Unit,
    onLogout: () -> Unit,
    onOpenAppointments: (AppointmentPrefill?, Boolean) -> Unit,
    onOpenBalance: () -> Unit,
    onOpenProperties: (PropertyIntent?) -> Unit,
    onOpenDashboard: () -> Unit,
    onOpenFaq: () -> Unit,
    onOpenAr: (String?) -> Unit,
    onOpenMenu: () -> Unit,
    onOpenNotifications: () -> Unit,
    onOpenImageSearch: () -> Unit,
    /** The customer's own pushed screens (Inquiries, Documents, Interiors, My Properties, Saved). */
    onOpenAccountScreen: (ChatContract.Destination) -> Unit,
    currentRoute: String,
    currentPropertyId: String? = null
) {
    val colorScheme = MaterialTheme.colorScheme
    val followThresholdPx = with(androidx.compose.ui.platform.LocalDensity.current) { 48.dp.toPx() * fontScale }
    val messages = remember { mutableStateListOf<ChatMessage>() }
    var inputText by remember { mutableStateOf("") }
    val listState = rememberLazyListState()
    val coroutineScope = rememberCoroutineScope()
    val sessionId = remember { UUID.randomUUID().toString() }
    var messageCounter by remember { mutableStateOf(0) }
    var pendingAction by remember { mutableStateOf<ChatAction?>(null) }
    var pendingActionPlan by remember { mutableStateOf<List<ChatAction>>(emptyList()) }
    var isSending by remember { mutableStateOf(false) }
    // QA #19: drives the header status line. null until the first answer, so nothing is claimed
    // before anything has been checked; true after a degraded server answer or a local fallback.
    var lastReplyDegraded by remember { mutableStateOf<Boolean?>(null) }
    val context = LocalContext.current
    val baseUrl = remember {
        context.getString(R.string.philview_web_base_url).trim().trimEnd('/')
    }
    // Team QA 2026-10-28: image search lives in the chat. The photo goes to the website's image search
    // (`/api/image-search`), never to Philip's language model; the chat only shows the verdict.
    var chatProperties by remember { mutableStateOf<List<Property>>(emptyList()) }
    // Photo search v2: the last photo verdict in this conversation, sent on every later turn so
    // Philip can answer "how much is it?" about it. Cleared by a new or reopened conversation.
    var photoMatch by remember { mutableStateOf<PhotoSearchResult?>(null) }
    var typingLabel by remember { mutableStateOf("Philip is typing...") }
    // A text turn's start. Null for a photo, whose line says what it is doing already.
    var thinkingSince by remember { mutableStateOf<Long?>(null) }
    var thinkingNow by remember { mutableStateOf(0L) }
    LaunchedEffect(isSending) { if (!isSending) thinkingSince = null }
    LaunchedEffect(thinkingSince) {
        while (thinkingSince != null) {
            thinkingNow = System.currentTimeMillis()
            delay(1_000)
        }
    }
    var showPhotoMenu by remember { mutableStateOf(false) }
    // Saveable: the camera app can outlive this activity (recreated on return), and a plain remember lost the photo.
    var pendingCameraUri by rememberSaveable { mutableStateOf<Uri?>(null) }
    DisposableEffect(Unit) {
        val listener = FirestoreRepository.listenProperties(
            onUpdate = { list -> chatProperties = list }
        )
        onDispose { listener.remove() }
    }

    // QA #21: the conversation is saved in the customer's account and shared with the website.
    // Nothing is saved until the saved history has been read, so opening the chat cannot overwrite it.
    var historyLoaded by remember { mutableStateOf(false) }
    // Past conversations (Bench, 2026-10-02): the list replaces the messages in place, like web's.
    var showHistory by remember { mutableStateOf(false) }
    var pastConversations by remember { mutableStateOf<List<PastConversation>?>(null) }
    var historyError by remember { mutableStateOf<String?>(null) }
    var historyBusy by remember { mutableStateOf(false) }
    var conversationToDelete by remember { mutableStateOf<PastConversation?>(null) }
    val greeting = "Hello! I'm Philip, your virtual assistant. How can I help you today?"

    LaunchedEffect(Unit) {
        if (messages.isEmpty()) {
            val uid = FirebaseProvider.auth.currentUser?.uid
            val restored = if (uid != null) restoreChatMessages(FirestoreRepository.loadChatHistory(uid)) else emptyList()
            if (restored.isNotEmpty()) {
                messages.addAll(restored)
                messageCounter = restored.maxOf { it.id }
            } else {
                addMessage(
                    messages = messages,
                    sender = ChatSender.Bot,
                    text = greeting, reveal = false,
                    idProvider = { ++messageCounter }
                )
            }
        }
        // Results of things Philip started on another screen (an appointment request that was
        // really sent, or really failed) are told here, when the customer comes back to the chat.
        PhilipChatNotes.take().forEach { note ->
            addMessage(messages = messages, sender = ChatSender.Bot, text = note, idProvider = { ++messageCounter })
        }
        historyLoaded = true
    }

    // Saves after each change, debounced like the website's (a new change cancels the pending save).
    val savedSnapshot = messages.toList()
    LaunchedEffect(savedSnapshot, historyLoaded) {
        if (!historyLoaded) return@LaunchedEffect
        val uid = FirebaseProvider.auth.currentUser?.uid ?: return@LaunchedEffect
        delay(800)
        // A save landing in the middle of New/Open would write the old conversation back into
        // `current` after the batch moved it; the screen saves again once the swap is shown.
        if (historyBusy) return@LaunchedEffect
        FirestoreRepository.saveChatHistory(uid, savedSnapshot.map(::toStoredChatMessage))
    }

    // A page Philip opens closes this screen at once, which cancels the debounced save above, so his
    // reply and its "Taking you to ..." line were never stored (2026-10-05, emulator: the next turn saw
    // "Open my documents" unanswered and opened My Documents again instead of My Properties). The
    // write is a Firestore task, not a coroutine, so it still runs after the screen is gone.
    DisposableEffect(Unit) {
        onDispose {
            val uid = FirebaseProvider.auth.currentUser?.uid
            if (historyLoaded && !historyBusy && uid != null) {
                FirestoreRepository.saveChatHistory(uid, messages.toList().map(::toStoredChatMessage))
            }
        }
    }

    fun showConversation(stored: List<StoredChatMessage>) {
        messages.clear()
        messageCounter = 0
        lastReplyDegraded = null
        photoMatch = null
        pendingAction = null
        pendingActionPlan = emptyList()
        val restored = restoreChatMessages(stored)
        if (restored.isNotEmpty()) {
            messages.addAll(restored)
            messageCounter = restored.maxOf { it.id }
        } else {
            addMessage(messages = messages, sender = ChatSender.Bot, text = greeting, reveal = false, idProvider = { ++messageCounter })
        }
    }

    fun refreshPastConversations() {
        val uid = FirebaseProvider.auth.currentUser?.uid ?: return
        coroutineScope.launch {
            historyError = null
            pastConversations = runCatching { FirestoreRepository.listPastConversations(uid) }
                .getOrElse {
                    historyError = "Could not load your past conversations. Please try again."
                    emptyList()
                }
        }
    }

    // Bench, 2026-10-02: starting over must not lose the old conversation. It is kept under Past
    // conversations (in the app and on the website); a failure leaves it where it was.
    fun startNewConversation() {
        if (historyBusy) return
        val uid = FirebaseProvider.auth.currentUser?.uid ?: return
        coroutineScope.launch {
            historyBusy = true
            val result = runCatching {
                FirestoreRepository.startNewConversation(uid, messages.map(::toStoredChatMessage))
            }
            historyBusy = false
            if (result.isFailure) {
                historyError = "Could not start a new conversation. Please try again."
                return@launch
            }
            historyError = null
            showHistory = false
            showConversation(emptyList())
        }
    }

    fun openPastConversation(conversation: PastConversation) {
        if (historyBusy) return
        val uid = FirebaseProvider.auth.currentUser?.uid ?: return
        coroutineScope.launch {
            historyBusy = true
            val result = runCatching {
                FirestoreRepository.openPastConversation(uid, conversation.id, messages.map(::toStoredChatMessage))
            }
            historyBusy = false
            result.onSuccess { reopened ->
                historyError = null
                showHistory = false
                showConversation(reopened)
            }.onFailure {
                historyError = "Could not open that conversation. Please try again."
                refreshPastConversations()
            }
        }
    }

    conversationToDelete?.let { conversation ->
        AlertDialog(
            onDismissRequest = { conversationToDelete = null },
            title = { Text(text = "Delete this conversation?") },
            text = { Text(text = "This deletes it in the app and on the website. It cannot be undone.") },
            confirmButton = {
                TextButton(onClick = {
                    conversationToDelete = null
                    val uid = FirebaseProvider.auth.currentUser?.uid ?: return@TextButton
                    coroutineScope.launch {
                        runCatching { FirestoreRepository.deletePastConversation(uid, conversation.id) }
                            .onSuccess { pastConversations = pastConversations?.filterNot { it.id == conversation.id } }
                            .onFailure { historyError = "Could not delete that conversation. Please try again." }
                    }
                }, shape = RectangleShape) { Text("Delete conversation") }
            },
            dismissButton = { TextButton(onClick = { conversationToDelete = null }, shape = RectangleShape) { Text("Cancel") } }
        )
    }

    // Keep the newest message (and the typing indicator) in view, at the VERY bottom -- web's
    // scrollIntoView({ block: 'end' }). animateScrollToItem alone aligns the item's TOP with the
    // viewport, so a long reply stopped with its end below the fold; the scrollBy after it moves on
    // to the end of the content (a LazyColumn clamps a scroll at its last item). Re-run when the
    // keyboard opens or closes too, since that changes the viewport under the last message.
    val imeVisible = WindowInsets.isImeVisible
    LaunchedEffect(messages.size, isSending, imeVisible) {
        val targetIndex = when {
            isSending -> messages.size
            messages.isNotEmpty() -> messages.lastIndex
            else -> return@LaunchedEffect
        }
        runCatching {
            listState.animateScrollToItem(targetIndex)
            listState.scrollBy(100_000f)
        }
    }

    // Every action is announced -- which screen it opens and why -- in a line built from the action
    // itself (`ChatAnnouncements.kt`), so the customer is never moved without being told (Bench,
    // 2026-10-02). It replaces "Okay, working on that now.", which said nothing about where.
    fun addChatFailure() {
        addMessage(
            messages = messages,
            sender = ChatSender.Bot,
            text = "Sorry, I couldn't do that just now. Please try again.",
            idProvider = { ++messageCounter }
        )
    }

    fun reportChatWrite(write: Task<*>, done: String) {
        write
            .addOnSuccessListener { addMessage(messages = messages, sender = ChatSender.Bot, text = done, idProvider = { ++messageCounter }) }
            .addOnFailureListener { ex ->
                Log.e("PhilipChat", "chat action failed", ex)
                addChatFailure()
            }
    }

    fun handleAction(action: ChatAction) {
        // An action from ChatContract.INSTANT_ACTION_NAMES stays on this screen and reports its own result.
        if (action.name !in ChatContract.INSTANT_ACTION_NAMES) {
            announceAction(action)?.let { line ->
                addMessage(messages = messages, sender = ChatSender.Bot, text = line, idProvider = { ++messageCounter })
            }
        }

        when (action.type) {
            "logout" -> onLogout()
            "navigate" -> {
                // Exhaustive over ChatContract.Destination: a new destination without a branch here
                // does not compile. An unknown target used to fall through silently after Philip had
                // already said "Okay, working on that now."
                when (val destination = ChatContract.destination(action.target)) {
                    ChatContract.Destination.DASHBOARD -> onOpenDashboard()
                    ChatContract.Destination.PROPERTIES -> onOpenProperties(null)
                    ChatContract.Destination.APPOINTMENTS -> onOpenAppointments(null, false)
                    ChatContract.Destination.BALANCE -> onOpenBalance()
                    ChatContract.Destination.FAQ -> onOpenFaq()
                    ChatContract.Destination.MENU -> onOpenMenu()
                    ChatContract.Destination.NOTIFICATIONS -> onOpenNotifications()
                    ChatContract.Destination.IMAGE_SEARCH -> onOpenImageSearch()
                    ChatContract.Destination.CHAT_HISTORY -> {
                        showHistory = true
                        refreshPastConversations()
                    }
                    ChatContract.Destination.AR_VIEWER ->
                        onOpenAr(action.payload?.get("propertyId") as? String)
                    ChatContract.Destination.INQUIRIES,
                    ChatContract.Destination.DOCUMENTS,
                    ChatContract.Destination.INTERIORS,
                    ChatContract.Destination.MY_PROPERTIES,
                    ChatContract.Destination.WISHLIST,
                    ChatContract.Destination.ACTIVITY,
                    ChatContract.Destination.TERMS,
                    ChatContract.Destination.PRIVACY ->
                        onOpenAccountScreen(destination)
                    null -> addMessage(
                        messages = messages,
                        sender = ChatSender.Bot,
                        text = "Sorry, I can't open that screen in the app.",
                        idProvider = { ++messageCounter }
                    )
                }
            }
            "client" -> {
                when (action.name) {
                    "filter_properties" -> onOpenProperties(chatPropertyIntent(action.name, action.payload))
                    "clear_property_filters" -> onOpenProperties(chatPropertyIntent(action.name, action.payload))
                    "set_view_mode",
                    "show_property",
                    "close_property" -> {
                        onOpenProperties(chatPropertyIntent(action.name, action.payload))
                    }
                    "schedule_appointment" -> {
                        val prefill = buildAppointmentPrefill(action.payload, openForm = true, autoSubmit = false)
                        onOpenAppointments(prefill, false)
                    }
                    "submit_appointment" -> {
                        val prefill = buildAppointmentPrefill(action.payload, openForm = true, autoSubmit = true)
                        onOpenAppointments(prefill, false)
                    }
                    "reset_appointment_form" -> {
                        onOpenAppointments(AppointmentPrefill(reset = true, openForm = true), false)
                    }
                    "toggle_appointment_form" -> {
                        onOpenAppointments(AppointmentPrefill(openForm = true), false)
                    }
                    "cancel_appointment" -> {
                        val appointmentId = action.payload?.get("appointmentId") as? String
                        if (!appointmentId.isNullOrBlank()) {
                            FirestoreRepository.cancelAppointment(appointmentId)
                                .addOnSuccessListener {
                                    addMessage(
                                        messages = messages,
                                        sender = ChatSender.Bot,
                                        text = "Your appointment has been cancelled.",
                                        idProvider = { ++messageCounter }
                                    )
                                    coroutineScope.launch {
                                        notifyStaffOfAppointment(baseUrl, appointmentId, "Appointment Cancelled", "A customer cancelled their appointment.")
                                    }
                                }
                                .addOnFailureListener { ex ->
                                    addMessage(
                                        messages = messages,
                                        sender = ChatSender.Bot,
                                        text = ex.localizedMessage ?: "Unable to cancel the appointment right now.",
                                        idProvider = { ++messageCounter }
                                    )
                                }
                        } else {
                            addMessage(
                                messages = messages,
                                sender = ChatSender.Bot,
                                text = "Please open Pending appointments to cancel a request.",
                                idProvider = { ++messageCounter }
                            )
                            onOpenAppointments(null, false)
                        }
                    }
                    "dismiss_appointment" -> {
                        addMessage(
                            messages = messages,
                            sender = ChatSender.Bot,
                            text = "Please open Responses and updates to dismiss an appointment.",
                            idProvider = { ++messageCounter }
                        )
                        onOpenAppointments(null, true)
                    }
                    "reschedule_appointment" -> {
                        val newDate = action.payload?.get("newDate") as? String
                        val newTime = action.payload?.get("newTime") as? String
                        if (newDate.isNullOrBlank() || newTime.isNullOrBlank()) {
                            addMessage(
                                messages = messages,
                                sender = ChatSender.Bot,
                                text = "Please specify the new date and time.",
                                idProvider = { ++messageCounter }
                            )
                        } else if (appointmentSlotProblem(newDate, newTime) != null) {
                            addMessage(
                                messages = messages,
                                sender = ChatSender.Bot,
                                text = appointmentSlotProblem(newDate, newTime).orEmpty(),
                                idProvider = { ++messageCounter }
                            )
                        } else {
                            FirestoreRepository.fetchAppointmentsForUser(
                                userId = user.id,
                                onResult = { appointments ->
                                    val target = appointments.firstOrNull {
                                        it.status == "Pending" || it.status == "Confirmed"
                                    }
                                    if (target == null) {
                                        addMessage(
                                            messages = messages,
                                            sender = ChatSender.Bot,
                                            text = "Could not find an appointment to reschedule.",
                                            idProvider = { ++messageCounter }
                                        )
                                    } else {
                                        FirestoreRepository.rescheduleAppointment(target.id, newDate, newTime)
                                            .addOnSuccessListener {
                                                addMessage(
                                                    messages = messages,
                                                    sender = ChatSender.Bot,
                                                    text = "Reschedule request sent.",
                                                    idProvider = { ++messageCounter }
                                                )
                                                coroutineScope.launch {
                                                    notifyStaffOfReschedule(baseUrl, target.id)
                                                }
                                            }
                                            .addOnFailureListener { ex ->
                                                addMessage(
                                                    messages = messages,
                                                    sender = ChatSender.Bot,
                                                    text = ex.localizedMessage ?: "Unable to reschedule the appointment right now.",
                                                    idProvider = { ++messageCounter }
                                                )
                                            }
                                    }
                                },
                                onError = {
                                    addMessage(
                                        messages = messages,
                                        sender = ChatSender.Bot,
                                        text = "Unable to reschedule the appointment right now.",
                                        idProvider = { ++messageCounter }
                                    )
                                }
                            )
                        }
                    }
                    "escalate_inquiry" -> {
                        val payload = action.payload
                        val message = (payload?.get("message") as? String)
                            ?.takeIf { it.isNotBlank() }
                            ?: "I'd like to speak with someone about my account."
                        // The one inquiry builder (util/Inquiries.kt); Philip is the only way an inquiry is made.
                        val department = normalizeInquiryDepartment(payload?.get("department") as? String)
                        val inquiry = newCustomerInquiry(
                            user = user,
                            message = message,
                            department = department,
                            propertyId = payload?.get("propertyId") as? String,
                            propertyName = payload?.get("propertyName") as? String
                        )
                        FirestoreRepository.createInquiry(inquiry)
                            .addOnSuccessListener { docRef ->
                                addMessage(
                                    messages = messages,
                                    sender = ChatSender.Bot,
                                    text = "I've sent your message to our team — they'll respond soon.",
                                    idProvider = { ++messageCounter }
                                )
                                coroutineScope.launch {
                                    notifyStaffOfEscalation(baseUrl, department, docRef.id)
                                }
                            }
                            .addOnFailureListener { ex ->
                                addMessage(
                                    messages = messages,
                                    sender = ChatSender.Bot,
                                    text = ex.localizedMessage ?: "Unable to send that to our team right now.",
                                    idProvider = { ++messageCounter }
                                )
                            }
                    }
                    "save_property", "unsave_property" -> {
                        val propertyId = action.payload?.get("propertyId") as? String
                        val name = action.payload?.get("propertyName") as? String
                        if (propertyId.isNullOrBlank()) return
                        val saving = action.name == "save_property"
                        val write = if (saving) FirestoreRepository.saveToWishlist(user.id, propertyId)
                        else FirestoreRepository.removeFromWishlist(user.id, propertyId)
                        reportChatWrite(write, if (saving) "Saved $name to your Saved Properties." else "Removed $name from your Saved Properties.")
                    }
                    "request_document" -> {
                        val documentType = action.payload?.get("documentType") as? String
                        if (documentType.isNullOrBlank()) return
                        val customerName = listOf(user.firstName, user.lastName).filter { it.isNotBlank() }.joinToString(" ")
                        val request = DocumentRequest(customerId = user.id, customerName = customerName, customerEmail = user.email, documentType = documentType)
                        FirestoreRepository.createDocumentRequest(request)
                            .addOnSuccessListener { ref ->
                                addMessage(
                                    messages = messages,
                                    sender = ChatSender.Bot,
                                    text = "Your request for a copy of your $documentType is sent to our accounting team. You can follow it on My Documents.",
                                    idProvider = { ++messageCounter }
                                )
                                coroutineScope.launch {
                                    notifyStaffOfDocumentRequest(baseUrl, "New Document Request", "$customerName requested a copy of: $documentType.", ref.id)
                                }
                            }
                            .addOnFailureListener { ex ->
                                Log.e("PhilipChat", "document request failed", ex)
                                addChatFailure()
                            }
                    }
                    "mark_notifications_read" ->
                        reportChatWrite(FirestoreRepository.markAllNotificationsRead(user.id), "All your notifications are marked as read.")
                    "show_balance" -> onOpenBalance()
                    "show_responses" -> onOpenAppointments(null, true)
                    "show_company_details" -> onOpenFaq()
                    "open_ar_view",
                    "view_confirmed_property" -> {
                        val payload = action.payload
                        val propertyId = payload?.get("propertyId") as? String
                        val propertyQuery = payload?.get("propertyName") as? String
                            ?: payload?.get("query") as? String
                        if (!propertyId.isNullOrBlank()) {
                            onOpenAr(propertyId)
                        } else {
                            onOpenProperties(
                                PropertyIntent(
                                    propertyId = null,
                                    query = propertyQuery,
                                    openAr = true
                                )
                            )
                        }
                    }
                }
            }
        }
    }

    suspend fun executeActionPlan(actions: List<ChatAction>) {
        actions.forEach { action ->
            handleAction(action)
            delay(150)
        }
    }

    fun queueConfirmation(action: ChatAction, reply: String, degraded: Boolean = false) {
        val safeReply = sanitizeChatReply(reply).ifBlank { "Noted." }.trim()
        val description =
            sanitizeChatReply(action.description.orEmpty()).trim().ifBlank { describeAction(action) }
        val prompt = if (description.isNotBlank()) {
            "${safeReply}\n\nProceed with: $description? (yes/no)"
        } else {
            "${safeReply}\n\nProceed? (yes/no)"
        }
        pendingAction = action
        addMessage(
            messages = messages,
            sender = ChatSender.Bot,
            text = prompt,
            idProvider = { ++messageCounter },
            degraded = degraded
        )
    }

    fun handleSendMessage() {
        val trimmed = inputText.trim()
        if (trimmed.isBlank() || chatInputLimit(trimmed).tooLong) return
        addMessage(
            messages = messages,
            sender = ChatSender.User,
            text = trimmed,
            idProvider = { ++messageCounter }
        )
        inputText = ""

        val pending = pendingAction
        if (pending != null) {
            val lower = trimmed.lowercase()
            val isYes = listOf("yes", "confirm", "do it", "go ahead").any { lower.contains(it) }
            val isNo = listOf("no", "cancel", "stop").any { lower.contains(it) }
            if (isYes) {
                val plan = pendingActionPlan.ifEmpty { listOf(pending) }
                pendingAction = null
                pendingActionPlan = emptyList()
                coroutineScope.launch {
                    executeActionPlan(plan)
                }
                return
            }
            if (isNo) {
                pendingAction = null
                pendingActionPlan = emptyList()
                addMessage(
                    messages = messages,
                    sender = ChatSender.Bot,
                    text = "Okay, cancelled that request.",
                    idProvider = { ++messageCounter }
                )
                return
            }
            addMessage(
                messages = messages,
                sender = ChatSender.Bot,
                text = "Please reply with \"yes\" to proceed or \"no\" to cancel.",
                idProvider = { ++messageCounter }
            )
            return
        }

        if (isSending) return
        val history = buildHistory(messages)

        coroutineScope.launch {
            isSending = true
            thinkingSince = System.currentTimeMillis()
            thinkingNow = thinkingSince ?: 0L
            val idToken = fetchIdToken()
            val configured = baseUrl.isNotBlank() && !baseUrl.contains("YOUR_PHILVIEW_WEB_URL")
            if (!configured) {
                addMessage(
                    messages = messages,
                    sender = ChatSender.Bot,
                    text = "Chat service is not configured. Update philview_web_base_url in strings.xml.",
                    idProvider = { ++messageCounter }
                )
                isSending = false
                return@launch
            }
            if (!baseUrl.startsWith("https://", ignoreCase = true)) {
                addMessage(
                    messages = messages,
                    sender = ChatSender.Bot,
                    text = "Chat service must use HTTPS to protect your account. Update philview_web_base_url.",
                    idProvider = { ++messageCounter }
                )
                isSending = false
                return@launch
            }

            val payload = buildChatPayload(trimmed, user, history, idToken, sessionId, currentRoute, currentPropertyId, photoMatch)
            val response = runCatching { postChatMessage("$baseUrl/api/mobile-agent", payload) }.getOrNull()
            if (response == null) {
                // No usable answer from the server: these replies are local keyword matches, so they
                // are marked exactly like the route's own degraded answers (QA #19).
                lastReplyDegraded = true
                val fallback = fallbackCommand(trimmed)
                handleFallback(fallback, messages, ::handleAction, ::queueConfirmation, { ++messageCounter })
                isSending = false
                return@launch
            }

            val degraded = response.degraded
            lastReplyDegraded = degraded
            val replyText = sanitizeChatReply(response.reply).ifBlank { "Noted." }
            val actions = response.actions?.map { action ->
                action.copy(actionId = action.actionId ?: UUID.randomUUID().toString())
            }.orEmpty()

            if (actions.isNotEmpty()) {
                val needsConfirmation = actions.firstOrNull { shouldConfirmAction(it) }
                if (needsConfirmation != null) {
                    pendingActionPlan = actions
                    queueConfirmation(needsConfirmation, replyText, degraded)
                    isSending = false
                    return@launch
                }
                if (replyText.isNotBlank()) {
                    addMessage(
                        messages = messages,
                        sender = ChatSender.Bot,
                        text = replyText,
                        idProvider = { ++messageCounter },
                        degraded = degraded
                    )
                }
                executeActionPlan(actions)
                isSending = false
                return@launch
            }

            addMessage(
                messages = messages,
                sender = ChatSender.Bot,
                text = replyText,
                idProvider = { ++messageCounter },
                degraded = degraded
            )
            isSending = false
        }
    }

    fun runImageSearch(uri: Uri) {
        if (isSending) return
        addMessage(
            messages = messages,
            sender = ChatSender.User,
            text = IMAGE_SEARCH_CHAT_USER_TEXT,
            idProvider = { ++messageCounter },
            imageUri = uri.toString()
        )
        // Set before launching, so a second photo or a typed message cannot slip in meanwhile.
        isSending = true
        coroutineScope.launch {
            typingLabel = "Searching our listings for this photo..."
            val reply = runCatching {
                val outcome = searchByPhoto(context, baseUrl, uri) { stage ->
                    if (stage != "Preparing image...") typingLabel = stage
                }
                // A new photo replaces the last verdict; a failed search leaves none behind.
                photoMatch = (outcome as? PhotoSearchOutcome.Verdict)?.result
                when (outcome) {
                    is PhotoSearchOutcome.Verdict -> {
                        val top = outcome.result.matches.firstOrNull()
                        photoSearchChatReply(outcome.result, chatProperties.firstOrNull { it.id == top?.propertyId }?.location)
                    }
                    is PhotoSearchOutcome.Failed -> imageSearchChatReply(outcome.error, catalogHasEmbeddings = true, best = null)
                }
            }.getOrElse { failure ->
                // The chat closing cancels the search: rethrow that, never report it as a failed search.
                if (failure is kotlinx.coroutines.CancellationException) throw failure
                imageSearchChatReply("error", catalogHasEmbeddings = true, best = null)
            }
            addMessage(
                messages = messages,
                sender = ChatSender.Bot,
                text = reply.text,
                idProvider = { ++messageCounter },
                linkPropertyId = reply.propertyId,
                linkPropertyName = reply.propertyName,
                browseAll = reply.browseAll
            )
            typingLabel = "Philip is typing..."
            isSending = false
        }
    }

    val photoPicker = rememberLauncherForActivityResult(ActivityResultContracts.GetContent()) { uri ->
        if (uri != null) runImageSearch(uri)
    }
    val takePicture = rememberLauncherForActivityResult(ActivityResultContracts.TakePicture()) { saved ->
        val uri = pendingCameraUri
        pendingCameraUri = null
        // Some camera apps write the photo yet report it unsaved, so a non-empty file counts as taken.
        if (uri != null && (saved || photoBytes(context, uri) > 0L)) runImageSearch(uri)
    }
    fun launchCamera() {
        val uri = fileToUri(context, createTempImageFile(context))
        pendingCameraUri = uri
        takePicture.launch(uri)
    }
    // The app declares CAMERA (CameraX), so the system camera intent needs the permission granted.
    val cameraPermission = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { granted ->
        if (granted) {
            launchCamera()
        } else {
            addMessage(
                messages = messages,
                sender = ChatSender.Bot,
                text = "Camera permission denied. You can still choose a photo from your gallery.",
                idProvider = { ++messageCounter }
            )
        }
    }

    Column(modifier = Modifier.fillMaxSize()) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                // Plan 2026-09-27 (M3): appBar/onAppBar, not primary/onPrimary (B45) -- in dark mode `primary` is a
                // light accent, so this chat header was a pale slab on the dark page.
                .background(PhilviewStatus.colors.appBar)
                .statusBarsPadding()
                .padding(horizontal = 16.dp, vertical = 12.dp)
        ) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                Text(
                    text = if (showHistory) "Past conversations" else "Ask Philip",
                    style = MaterialTheme.typography.titleSmall,
                    color = PhilviewStatus.colors.onAppBar
                )
                Row(verticalAlignment = Alignment.CenterVertically) {
                    IconButton(onClick = {
                        if (showHistory) {
                            showHistory = false
                        } else {
                            showHistory = true
                            pastConversations = null
                            refreshPastConversations()
                        }
                    }) {
                        Icon(
                            imageVector = if (showHistory) Icons.AutoMirrored.Outlined.ArrowBack else Icons.Outlined.History,
                            contentDescription = if (showHistory) "Back to the conversation" else "Past conversations",
                            tint = PhilviewStatus.colors.onAppBar
                        )
                    }
                    IconButton(onClick = { startNewConversation() }, enabled = !historyBusy) {
                        Icon(
                            imageVector = Icons.Outlined.Edit,
                            contentDescription = "New conversation",
                            tint = PhilviewStatus.colors.onAppBar
                        )
                    }
                    IconButton(onClick = onClose) {
                        Icon(
                            imageVector = Icons.Outlined.Close,
                            contentDescription = "Close",
                            tint = PhilviewStatus.colors.onAppBar
                        )
                    }
                }
            }
            Row(verticalAlignment = Alignment.CenterVertically) {
                // Philip, not the PhilView wordmark (Bench, 2026-10-03).
                Image(
                    painter = painterResource(R.drawable.philip_avatar),
                    contentDescription = "Philip",
                    modifier = Modifier.size(40.dp)
                )
                Spacer(modifier = Modifier.width(8.dp))
                Column {
                    Text(text = "Philip - AI Assistant", color = PhilviewStatus.colors.onAppBar, fontWeight = FontWeight.Medium)
                    Text(
                        text = philipHeaderStatus(lastReplyDegraded),
                        color = PhilviewStatus.colors.onAppBar.copy(alpha = 0.8f),
                        style = MaterialTheme.typography.labelSmall
                    )
                }
            }
        }

        historyError?.let { error ->
            Text(
                text = error,
                modifier = Modifier.padding(horizontal = 16.dp, vertical = PhilviewSpacing.xs),
                style = MaterialTheme.typography.bodySmall,
                color = colorScheme.error
            )
        }

        if (showHistory) {
            LazyColumn(
                modifier = Modifier
                    .weight(1f)
                    .fillMaxWidth()
                    .background(colorScheme.background)
                    .navigationBarsPadding()
                    .padding(16.dp),
                verticalArrangement = Arrangement.spacedBy(PhilviewSpacing.sm)
            ) {
                item(key = "note") {
                    Text(
                        text = "Saved in the app and on the website for 90 days. Tap one to continue it.",
                        style = MaterialTheme.typography.bodySmall,
                        color = colorScheme.onSurfaceVariant
                    )
                }
                val list = pastConversations
                when {
                    list == null -> item(key = "loading") {
                        Text(text = "Loading…", color = colorScheme.onSurfaceVariant)
                    }
                    list.isEmpty() -> item(key = "none") {
                        Text(
                            text = "No past conversations yet. Start a new one with the pencil button and this one is kept here.",
                            color = colorScheme.onSurfaceVariant
                        )
                    }
                    else -> items(list, key = { it.id }) { conversation ->
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .clickable(enabled = !historyBusy) { openPastConversation(conversation) },
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Column(modifier = Modifier.weight(1f).padding(vertical = PhilviewSpacing.sm)) {
                                Text(
                                    text = conversation.title,
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis,
                                    color = colorScheme.onSurface
                                )
                                Text(
                                    text = PAST_CONVERSATION_DATE.format(
                                        Instant.ofEpochMilli(conversation.updatedAtMs).atZone(ZoneId.systemDefault())
                                    ),
                                    style = MaterialTheme.typography.labelSmall,
                                    color = colorScheme.onSurfaceVariant
                                )
                            }
                            IconButton(onClick = { conversationToDelete = conversation }) {
                                Icon(
                                    imageVector = Icons.Outlined.Delete,
                                    contentDescription = "Delete conversation: ${conversation.title}",
                                    tint = colorScheme.onSurfaceVariant
                                )
                            }
                        }
                    }
                }
            }
        } else {
        LazyColumn(
            modifier = Modifier
                .weight(1f)
                .fillMaxWidth()
                .background(colorScheme.background)
                .padding(16.dp),
            state = listState,
            verticalArrangement = Arrangement.spacedBy(12.dp)
        ) {
            if (messages.isEmpty()) {
                item(key = "empty") {
                    PhilviewCard {
                        Text(
                            text = "Ask Philip is ready to assist. Start by typing your question below.",
                            modifier = Modifier.padding(12.dp),
                            color = colorScheme.onSurface
                        )
                    }
                }
            } else {
                items(messages, key = { it.id }) { message ->
                    val isUser = message.sender == ChatSender.User
                    // An action announcement is a status line, not a reply: small, with an arrow.
                    if (!isUser && isActionAnnouncement(message.text)) {
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            Icon(
                                imageVector = Icons.AutoMirrored.Outlined.ArrowForward,
                                contentDescription = null,
                                modifier = Modifier.size(14.dp),
                                tint = colorScheme.onSurfaceVariant
                            )
                            Spacer(modifier = Modifier.width(PhilviewSpacing.xs))
                            Text(
                                text = message.text,
                                style = MaterialTheme.typography.bodySmall,
                                color = colorScheme.onSurfaceVariant
                            )
                        }
                        return@items
                    }
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = if (isUser) Arrangement.End else Arrangement.Start
                    ) {
                        Column(horizontalAlignment = if (isUser) Alignment.End else Alignment.Start) {
                            PhilviewCard(
                                backgroundColor = if (isUser) colorScheme.primary else colorScheme.surface
                            ) {
                                if (isUser) {
                                    Column {
                                        if (message.imageUri != null) {
                                            AsyncImage(
                                                model = message.imageUri,
                                                contentDescription = "Photo you sent",
                                                contentScale = ContentScale.Crop,
                                                modifier = Modifier
                                                    .padding(start = 12.dp, end = 12.dp, top = 12.dp)
                                                    .size(160.dp)
                                            )
                                        }
                                        Text(
                                            text = message.text,
                                            modifier = Modifier.padding(12.dp),
                                            color = colorScheme.onPrimary
                                        )
                                    }
                                } else {
                                    // Paragraphs, lists and bold (util/ChatFormat.kt, = web).
                                    PhilipReply(
                                        text = message.text,
                                        startedAt = message.revealStartedAt,
                                        onAdvance = {
                                            val layout = listState.layoutInfo
                                            val last = layout.visibleItemsInfo.lastOrNull()
                                            // Follow new words only near the end; leave a reader's upward scroll alone.
                                            if (!listState.isScrollInProgress && last?.index == messages.lastIndex &&
                                                last.offset + last.size <= layout.viewportEndOffset + followThresholdPx) {
                                                listState.scrollBy(followThresholdPx)
                                            }
                                        },
                                        modifier = Modifier.padding(12.dp)
                                    )
                                }
                            }
                            // QA #19: a visible sentence, not a badge or a tooltip, so the meaning
                            // does not depend on knowing what "limited mode" means or on a long-press.
                            if (message.degraded) {
                                Text(
                                    text = PHILIP_BASIC_MODE_NOTICE,
                                    modifier = Modifier.padding(top = PhilviewSpacing.xs),
                                    style = MaterialTheme.typography.bodySmall,
                                    color = colorScheme.onSurfaceVariant
                                )
                            }
                            // Team QA 2026-10-28: an image-search answer offers the match, or the listings.
                            if (!isUser && message.linkPropertyId != null) {
                                OutlinedButton(
                                    onClick = {
                                        onOpenProperties(
                                            PropertyIntent(propertyId = message.linkPropertyId, query = message.linkPropertyName)
                                        )
                                    },
                                    modifier = Modifier.padding(top = PhilviewSpacing.xs), shape = RectangleShape
                                ) {
                                    Text("View ${message.linkPropertyName ?: "property"}")
                                }
                            } else if (!isUser && message.browseAll) {
                                OutlinedButton(
                                    onClick = { onOpenProperties(null) },
                                    modifier = Modifier.padding(top = PhilviewSpacing.xs), shape = RectangleShape
                                ) {
                                    Text("Browse all properties")
                                }
                            }
                        }
                    }
                }
            }

            if (isSending) {
                item(key = "typing") {
                    Text(
                        text = thinkingSince?.let { chatThinkingLabel(thinkingNow - it) } ?: typingLabel,
                        style = MaterialTheme.typography.labelSmall,
                        color = colorScheme.onSurfaceVariant
                    )
                }
            }
        }

        // C31: Philip's capability is otherwise invisible -- the customer faces an empty box and
        // has to guess, so most of its 18 actions are never found. Shown only while the input is
        // blank, so they answer "what can I even ask?" and then get out of the way the moment
        // someone starts typing. And only at the START of a conversation (Bench, 2026-10-02): once
        // the customer has said anything they are gone until a new conversation.
        if (inputText.isBlank() && messages.none { it.sender == ChatSender.User }) {
            LazyRow(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = PhilviewSpacing.md),
                horizontalArrangement = Arrangement.spacedBy(PhilviewSpacing.sm)
            ) {
                items(CHAT_SUGGESTIONS) { suggestion ->
                    SuggestionChip(
                        // PASTE, never send. Bench asked for this explicitly, and it is also the
                        // safer design: several of Philip's actions are side-effectful (cancelling
                        // an appointment, escalating an inquiry), so a chip that fired immediately
                        // would put one stray tap between a customer and a real consequence.
                        // Pasting keeps their confirmation step intact.
                        onClick = { inputText = suggestion },
                        label = { Text(suggestion) }, shape = RectangleShape
                    )
                }
            }
        }

        Row(
            modifier = Modifier
                .fillMaxWidth()
                .navigationBarsPadding()
                .imePadding()
                .padding(12.dp),
            verticalAlignment = Alignment.CenterVertically
        ) {
            // Team QA 2026-10-28: image search moved here from the Dashboard tile.
            Box {
                IconButton(onClick = { showPhotoMenu = true }, enabled = !isSending) {
                    Icon(
                        imageVector = Icons.Outlined.AddPhotoAlternate,
                        contentDescription = "Search by photo",
                        tint = colorScheme.primary
                    )
                }
                DropdownMenu(expanded = showPhotoMenu, onDismissRequest = { showPhotoMenu = false }) {
                    DropdownMenuItem(
                        text = { Text("Choose a photo") },
                        onClick = {
                            showPhotoMenu = false
                            photoPicker.launch("image/*")
                        }
                    )
                    DropdownMenuItem(
                        text = { Text("Take a photo") },
                        onClick = {
                            showPhotoMenu = false
                            if (checkCameraPermission(context)) launchCamera()
                            else cameraPermission.launch(Manifest.permission.CAMERA)
                        }
                    )
                }
            }
            val inputLimit = chatInputLimit(inputText)
            OutlinedTextField(
                value = inputText,
                onValueChange = { inputText = it },
                modifier = Modifier.weight(1f),
                label = { Text("Type your message") },
                // Four lines, then it scrolls: unbounded, a long message pushed the chat off the screen.
                maxLines = 4,
                isError = inputLimit.tooLong,
                supportingText = inputLimit.note?.let { note -> { Text(note) } }
            )
            IconButton(enabled = !inputLimit.tooLong, onClick = { handleSendMessage() }) {
                Icon(
                    imageVector = Icons.AutoMirrored.Outlined.Send,
                    contentDescription = "Send",
                    tint = if (inputLimit.tooLong) colorScheme.onSurfaceVariant else colorScheme.primary
                )
            }
        }
        }
    }
}

private val PAST_CONVERSATION_DATE: DateTimeFormatter =
    DateTimeFormatter.ofLocalizedDateTime(FormatStyle.MEDIUM, FormatStyle.SHORT)

private data class ChatHistoryMessage(val role: String, val content: String)

private val autoExecuteActions = setOf(
    "filter_properties",
    "clear_property_filters",
    "set_view_mode",
    "show_property",
    "close_property",
    "schedule_appointment",
    "reset_appointment_form",
    "toggle_appointment_form",
    "show_balance",
    "show_responses",
    "show_company_details",
    "view_confirmed_property",
    "open_ar_view"
)

private val forcedConfirmationActions = setOf(
    "cancel_appointment",
    "dismiss_appointment",
    "submit_appointment",
    "reschedule_appointment",
    "escalate_inquiry"
)

private fun shouldConfirmAction(action: ChatAction): Boolean {
    // Never allow the server/agent to auto-execute actions that have side effects for the user.
    if (action.type == "logout") return true
    if (action.type == "client" && action.name in forcedConfirmationActions) return true

    if (action.requiresConfirmation == false) return false
    if (action.requiresConfirmation == true) return true
    if (action.type == "navigate") return false
    if (action.type == "client" && action.name in autoExecuteActions) return false
    return true
}

private fun buildChatPayload(
    message: String,
    user: UserProfile,
    history: List<ChatHistoryMessage>,
    idToken: String?,
    sessionId: String,
    currentRoute: String,
    currentPropertyId: String?,
    photoMatch: PhotoSearchResult?
): JSONObject {
    val payload = JSONObject()
    payload.put("message", message)
    payload.put(
        "user",
        JSONObject()
            .put("name", listOf(user.firstName, user.lastName).filter { it.isNotBlank() }.joinToString(" "))
            .put("email", user.email)
            .put("role", "client")
    )
    val historyArray = JSONArray()
    history.forEach { item ->
        historyArray.put(JSONObject().put("role", item.role).put("content", item.content))
    }
    payload.put("history", historyArray)
    if (!idToken.isNullOrBlank()) payload.put("idToken", idToken)
    payload.put("sessionId", sessionId)
    payload.put(
        "appState",
        JSONObject()
            .put("currentRoute", currentRoute)
            .put("propertyId", currentPropertyId)
            .put("timestamp", System.currentTimeMillis())
    )
    val actionNames = JSONArray(ChatContract.ACTION_NAMES)
    val navTargets = JSONArray(ChatContract.NAV_TARGETS)
    payload.put(
        "capabilities",
        JSONObject()
            .put("actions", actionNames)
            .put("navTargets", navTargets)
            .put("instantActions", JSONArray(ChatContract.INSTANT_ACTION_NAMES))
            .put("instantNavTargets", JSONArray(ChatContract.INSTANT_NAV_TARGETS))
            .put("propertyFilters", true)
            .put(ChatContract.PHOTO_MATCH_CAPABILITY, true)
    )
    if (photoMatch != null) payload.put("photoMatch", JSONObject(ChatContract.photoMatchPayload(photoMatch)))
    return payload
}

private fun buildHistory(messages: List<ChatMessage>): List<ChatHistoryMessage> {
    return messages
        .filter { it.text.isNotBlank() }
        .filterNot {
            val lower = it.text.lowercase()
            lower.contains("proceed with:") ||
                lower.contains("please reply with") ||
                lower == "okay, working on that now." ||
                (it.sender == ChatSender.Bot && isActionAnnouncement(it.text))
        }
        // Keep in step with web: Chatbot.tsx HISTORY_LIMIT, chat/route.ts and
        // mobile-agent/route.ts .slice(-20). All four are one cap on the same conversation --
        // a lower value here means Android remembers less of it than the server is willing to use.
        .takeLast(20)
        .map {
            ChatHistoryMessage(
                role = if (it.sender == ChatSender.Bot) "assistant" else "user",
                content = it.text
            )
        }
}

internal suspend fun notifyStaffOfReschedule(baseUrl: String, appointmentId: String) =
    notifyStaffOfAppointment(baseUrl, appointmentId, "Appointment Reschedule Request", "A customer has requested to reschedule their appointment.")

/**
 * A booking, cancellation or reschedule request reaches the staff (mock defense 2026-10-21, M1: a
 * booking or cancellation made on Android used to notify nobody). The server replaces the roles sent
 * with the appointment's own department + the Director (web `appointmentNoticeRoles()`).
 */
internal suspend fun notifyStaffOfAppointment(baseUrl: String, appointmentId: String, title: String, message: String) =
    postNotifyRole(baseUrl, listOf("broker", "director", "marketing"), "appointment", title, message, appointmentId)

/** A customer who just signed up reaches the accountant and the Director (mock defense M1; web `useAuthSession`). */
internal suspend fun notifyStaffOfNewCustomer(baseUrl: String, uid: String, name: String, email: String) =
    postNotifyRole(
        baseUrl,
        listOf("accountant", "director"),
        "account",
        "New Customer",
        "${name.ifBlank { "A customer" }}${if (email.isNotBlank()) " ($email)" else ""} signed up for a customer account.",
        uid
    )

/** Team QA 2026-10-25: a customer's reply in a thread reaches the record's team (web `sendCustomerReply`). */
internal suspend fun notifyStaffOfReply(baseUrl: String, kind: ThreadKind, department: String?, recordId: String, title: String, message: String) =
    postNotifyRole(
        baseUrl,
        listOf(
            when (department) {
                "accountant" -> "accountant"
                "marketing" -> "marketing"
                else -> "broker"
            }
        ),
        if (kind == ThreadKind.INQUIRIES) "inquiry" else "appointment",
        title,
        message,
        recordId
    )

/**
 * Team QA 2026-10-25: "your account details were changed" in the customer's own bell and as a push.
 * `/api/notify-role` admits an `account` notice to exactly the caller (web `selfAccountNotice`).
 */
internal suspend fun notifySelfOfAccountChange(baseUrl: String, uid: String, message: String) =
    postNotifyRole(baseUrl, emptyList(), "account", "Account details updated", message, uid, uids = listOf(uid))

private suspend fun postNotifyRole(
    baseUrl: String,
    roles: List<String>,
    type: String,
    title: String,
    message: String,
    relatedId: String,
    uids: List<String> = emptyList()
) {
    val idToken = fetchIdToken() ?: return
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
                put("type", type)
                put("title", title)
                put("message", message)
                put("relatedId", relatedId)
            }
            val payload = JSONObject().apply {
                if (uids.isNotEmpty()) put("uids", JSONArray(uids)) else put("roles", JSONArray(roles))
                put("notification", notification)
            }
            connection.outputStream.use { stream -> stream.write(payload.toString().toByteArray()) }
            connection.responseCode
            connection.disconnect()
        }
    }
    // Non-fatal by design, mirrors web's createNotificationsForRole - the reschedule itself
    // already succeeded; staff not being pinged is not worth surfacing as an error.
}

internal suspend fun notifyStaffOfEscalation(baseUrl: String, department: String, inquiryId: String) {
    val idToken = fetchIdToken() ?: return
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
                put("type", "inquiry")
                put("title", "New Customer Inquiry")
                put("message", "A customer has sent a new inquiry that needs a response.")
                put("relatedId", inquiryId)
            }
            val payload = JSONObject().apply {
                put("roles", JSONArray(listOf(department)))
                put("notification", notification)
            }
            connection.outputStream.use { stream -> stream.write(payload.toString().toByteArray()) }
            connection.responseCode
            connection.disconnect()
        }
    }
    // Non-fatal by design, mirrors notifyStaffOfReschedule - the inquiry itself
    // already succeeded; staff not being pinged is not worth surfacing as an error.
}

private suspend fun fetchIdToken(): String? = suspendCancellableCoroutine { continuation ->
    val firebaseUser = FirebaseProvider.auth.currentUser
    if (firebaseUser == null) {
        continuation.resume(null)
        return@suspendCancellableCoroutine
    }
    firebaseUser.getIdToken(false)
        .addOnSuccessListener { result -> continuation.resume(result.token) }
        .addOnFailureListener { continuation.resume(null) }
}

private suspend fun postChatMessage(url: String, payload: JSONObject): ChatResponse? {
    return withContext(Dispatchers.IO) {
        val connection = (URL(url).openConnection() as HttpURLConnection).apply {
            requestMethod = "POST"
            connectTimeout = 15000
            // App Hosting can cold start; allow extra time before falling back locally.
            readTimeout = 45000
            doOutput = true
            setRequestProperty("Content-Type", "application/json")
        }

        connection.outputStream.use { stream ->
            stream.write(payload.toString().toByteArray())
        }

        val responseCode = connection.responseCode
        val stream = if (responseCode in 200..299) connection.inputStream else connection.errorStream
        val responseText = stream?.bufferedReader()?.use { it.readText() }.orEmpty()
        connection.disconnect()

        // Null (a 5xx, a blank body, or anything that is not a JSON object) sends the caller to its
        // local fallback; see util/ChatResponseParser.kt.
        parseChatResponse(responseCode, responseText)
    }
}

private fun addMessage(
    messages: MutableList<ChatMessage>,
    sender: ChatSender,
    text: String,
    idProvider: () -> Int,
    degraded: Boolean = false,
    imageUri: String? = null,
    linkPropertyId: String? = null,
    linkPropertyName: String? = null,
    browseAll: Boolean = false,
    reveal: Boolean = true
) {
    messages.add(
        ChatMessage(
            id = idProvider(),
            sender = sender,
            text = text,
            degraded = degraded,
            imageUri = imageUri,
            linkPropertyId = linkPropertyId,
            linkPropertyName = linkPropertyName,
            browseAll = browseAll,
            revealStartedAt = if (reveal && sender == ChatSender.Bot) android.os.SystemClock.elapsedRealtime() else null
        )
    )

    // Prevent unbounded growth (and jank) in long chat sessions.
    val overflow = messages.size - MAX_STORED_MESSAGES
    if (overflow > 0) {
        repeat(overflow) { messages.removeAt(0) }
    }
}

private fun describeAction(action: ChatAction): String {
    if (action.type == "logout") return "sign you out"
    if (action.type == "navigate") return "open ${action.target}"
    return when (action.name) {
        "filter_properties" -> "open the properties list"
        "clear_property_filters" -> "clear property filters"
        "set_view_mode" -> "switch the property view"
        "show_property" -> "open a property detail card"
        "close_property" -> "close the property details"
        "schedule_appointment" -> "open the appointment request form"
        "submit_appointment" -> "submit the appointment request"
        "reset_appointment_form" -> "clear the appointment form"
        "toggle_appointment_form" -> "toggle the appointment form"
        "cancel_appointment" -> "cancel a pending appointment"
        "dismiss_appointment" -> "remove an appointment from the list"
        "reschedule_appointment" -> "reschedule your appointment"
        "view_confirmed_property" -> "open the viewing confirmation"
        "open_ar_view" -> "open the AR viewing prompt"
        "show_balance" -> "open your balance page"
        "show_responses" -> "open appointment responses and updates"
        "show_company_details" -> "open company details"
        "escalate_inquiry" -> "send this to our team"
        else -> "continue"
    }
}

private data class FallbackResult(val reply: String, val action: ChatAction? = null)

private const val MAX_STORED_MESSAGES = 200

private fun fallbackCommand(input: String): FallbackResult {
    val text = input.lowercase()
    val baseReply =
        "I can help with properties, appointments, balances, company details, and navigation (notifications, image search, AR)."
    // PMDI's real details, mirrored from web's companyInfo.ts. This list used to be invented, and
    // it is shown precisely when Philip is offline (QA #19).
    val companyDetails = buildCompanyChatSummary()

    val hasPhoneNumber = Regex("(\\+?\\d[\\d\\s-]{7,}\\d)").containsMatchIn(input)
    val isSchedulingRequest = appointmentBookingRequested(input)
    val isArRequest =
        Regex("\\bar\\b").containsMatchIn(text) ||
            listOf("augmented", "3d", "viewer", "customize", "furniture", "interior").any { text.contains(it) }
    val isImageSearchRequest =
        listOf("image search", "image-search", "photo search", "search by image", "camera", "scan")
            .any { text.contains(it) }

    if (text.contains("notification")) {
        return FallbackResult(
            reply = "Opening notifications now.",
            action = ChatAction(type = "navigate", target = "notifications", requiresConfirmation = false)
        )
    }
    if (isImageSearchRequest) {
        return FallbackResult(
            reply = "Opening image search now.",
            action = ChatAction(type = "navigate", target = "image_search", requiresConfirmation = false)
        )
    }
    if (text.contains("menu")) {
        return FallbackResult(
            reply = "Opening the menu.",
            action = ChatAction(type = "navigate", target = "menu", requiresConfirmation = false)
        )
    }
    if (text.contains("dashboard") || text.contains("home")) {
        return FallbackResult(
            reply = "Opening the dashboard.",
            action = ChatAction(type = "navigate", target = "dashboard", requiresConfirmation = false)
        )
    }
    if (text.contains("logout") || text.contains("sign out")) {
        return FallbackResult(
            reply = "I can sign you out.",
            action = ChatAction(type = "logout", requiresConfirmation = true)
        )
    }
    if (appointmentCancellationRequested(input)) {
        return FallbackResult(
            reply = "I can cancel a pending appointment.",
            action = ChatAction(type = "client", name = "cancel_appointment", requiresConfirmation = true)
        )
    }
    if (isSchedulingRequest) {
        return FallbackResult(
            reply = "Opening the appointment form.",
            action = ChatAction(type = "client", name = "schedule_appointment", requiresConfirmation = false)
        )
    }
    if (isArRequest) {
        val propertyIdMatch =
            Regex("\\bproperty\\s*(?:id|#)\\s*[:#]?\\s*([a-z0-9_-]{3,})\\b", RegexOption.IGNORE_CASE)
                .find(input)
                ?.groupValues
                ?.getOrNull(1)
                ?: Regex("\\bpropertyId\\s*[:#]?\\s*([a-z0-9_-]{3,})\\b", RegexOption.IGNORE_CASE)
                    .find(input)
                    ?.groupValues
                    ?.getOrNull(1)

        val query = input
            .replace(Regex("\\b(open|show|view|launch)\\b", RegexOption.IGNORE_CASE), "")
            .replace(Regex("\\b(ar|augmented|reality|viewer|customize)\\b", RegexOption.IGNORE_CASE), "")
            .replace(Regex("\\bfor\\b", RegexOption.IGNORE_CASE), "")
            .replace(Regex("\\bproperty\\b", RegexOption.IGNORE_CASE), "")
            .trim()

        val payload = mutableMapOf<String, Any?>()
        if (!propertyIdMatch.isNullOrBlank()) payload["propertyId"] = propertyIdMatch
        if (query.isNotBlank()) payload["query"] = query
        val payloadOrNull = payload.takeIf { it.isNotEmpty() }

        return FallbackResult(
            reply = "Opening the AR viewer.",
            action = ChatAction(
                type = "client",
                name = "open_ar_view",
                payload = payloadOrNull,
                requiresConfirmation = false
            )
        )
    }
    if (text.contains("balance")) {
        return FallbackResult(
            reply = "I can show your account balance.",
            action = ChatAction(type = "client", name = "show_balance", requiresConfirmation = false)
        )
    }
    if (text.contains("response") || text.contains("update")) {
        return FallbackResult(
            reply = "I can show your appointment responses and updates.",
            action = ChatAction(type = "client", name = "show_responses", requiresConfirmation = false)
        )
    }
    if (listOf("property", "properties", "browse", "listing", "listings").any { text.contains(it) }) {
        return FallbackResult(
            reply = "I can open the properties list.",
            action = ChatAction(type = "client", name = "filter_properties", requiresConfirmation = false)
        )
    }

    if (
        text.contains("company") ||
            text.contains("philview") ||
            text.contains("philstar") ||
            text.contains("address") ||
            text.contains("email") ||
            text.contains("phone") ||
            (text.contains("contact") && !isSchedulingRequest && !hasPhoneNumber)
    ) {
        return FallbackResult(
            reply = companyDetails,
            action = ChatAction(type = "client", name = "show_company_details", requiresConfirmation = false)
        )
    }

    return FallbackResult(reply = baseReply)
}

/** Every bubble this writes is a local keyword reply, so every one is marked degraded (QA #19). */
private fun handleFallback(
    fallback: FallbackResult,
    messages: MutableList<ChatMessage>,
    onExecuteAction: (ChatAction) -> Unit,
    onQueueConfirmation: (ChatAction, String, Boolean) -> Unit,
    idProvider: () -> Int
) {
    val action = fallback.action
    if (action != null) {
        val actionWithId = action.copy(actionId = action.actionId ?: UUID.randomUUID().toString())
        if (shouldConfirmAction(actionWithId)) {
            onQueueConfirmation(actionWithId, fallback.reply, true)
            return
        }
        if (fallback.reply.isNotBlank()) {
            addMessage(messages, ChatSender.Bot, fallback.reply, idProvider, degraded = true)
        }
        onExecuteAction(actionWithId)
        return
    }
    addMessage(messages, ChatSender.Bot, fallback.reply, idProvider, degraded = true)
}

private fun buildAppointmentPrefill(
    payload: Map<String, Any?>?,
    openForm: Boolean,
    autoSubmit: Boolean
): AppointmentPrefill {
    val noProperty = payload?.get("noProperty") as? Boolean ?: false
    val propertyId = if (noProperty) "none" else payload?.get("propertyId") as? String
    val propertyQuery = payload?.get("propertyName") as? String ?: payload?.get("query") as? String
    return AppointmentPrefill(
        propertyId = propertyId,
        propertyQuery = propertyQuery,
        date = payload?.get("date") as? String,
        time = payload?.get("time") as? String,
        type = payload?.get("type") as? String,
        notes = payload?.get("notes") as? String,
        contact = payload?.get("contact") as? String,
        autoSubmit = autoSubmit || (payload?.get("autoSubmit") as? Boolean ?: false),
        openForm = openForm
    )
}


private fun photoBytes(context: Context, uri: Uri): Long =
    runCatching { context.contentResolver.openAssetFileDescriptor(uri, "r")?.use { it.length } }.getOrNull() ?: 0L
