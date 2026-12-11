package com.example.philview_mobile.ui.screens

import androidx.compose.ui.graphics.RectangleShape

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.IntrinsicSize
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsPressedAsState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.ArrowBack
import androidx.compose.material.icons.outlined.Add
import androidx.compose.material.icons.outlined.CalendarMonth
import androidx.compose.material.icons.outlined.Reply
import androidx.compose.material.icons.outlined.Schedule
import androidx.compose.material.icons.outlined.Work
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.DatePicker
import androidx.compose.material3.DatePickerDialog
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.ExposedDropdownMenuBox
import androidx.compose.material3.ExposedDropdownMenuDefaults
import androidx.compose.material3.Icon
import com.example.philview_mobile.ui.components.SquareIconButton as IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.MenuAnchorType
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.rememberDatePickerState
import androidx.compose.material3.SelectableDates
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.example.philview_mobile.R
import com.example.philview_mobile.data.FirestoreRepository
import com.example.philview_mobile.model.Appointment
import com.example.philview_mobile.model.AppointmentPrefill
import com.example.philview_mobile.model.Lot
import com.example.philview_mobile.model.LotStatus
import com.example.philview_mobile.model.Property
import com.example.philview_mobile.model.UserProfile
import com.example.philview_mobile.ui.components.ConfirmActionDialog
import com.example.philview_mobile.ui.components.ListEmptyState
import com.example.philview_mobile.ui.components.ListErrorBanner
import com.example.philview_mobile.ui.components.ListLoadingIndicator
import com.example.philview_mobile.ui.components.PhilviewCard
import com.example.philview_mobile.ui.components.PrimaryButton
import com.example.philview_mobile.ui.components.StatusBadge
import com.example.philview_mobile.ui.theme.PhilviewElevation
import com.example.philview_mobile.ui.theme.PhilviewRadius
import com.example.philview_mobile.ui.theme.PhilviewSpacing
import com.example.philview_mobile.ui.theme.PhilviewStatus
import com.example.philview_mobile.util.APPOINTMENT_SLOT_TAKEN
import com.example.philview_mobile.util.newestFirst
import com.example.philview_mobile.util.appointmentSlotProblem
import com.example.philview_mobile.util.hasOwnAppointmentAt
import com.example.philview_mobile.util.EVENT_CATEGORY_LABELS
import com.example.philview_mobile.util.EVENT_CATEGORY_REQUIRED
import com.example.philview_mobile.util.parseEventCategory
import com.example.philview_mobile.util.isBookableDate
import com.example.philview_mobile.util.ThreadKind
import com.example.philview_mobile.ui.components.ReplyThreadSection
import com.example.philview_mobile.util.appointmentStatusColor
import com.example.philview_mobile.util.canRescheduleAppointment
import com.example.philview_mobile.util.parseStrictTimeInput
import com.example.philview_mobile.util.rescheduleSlotError
import com.example.philview_mobile.util.to12HourTimeInput
import kotlinx.coroutines.launch
import com.example.philview_mobile.util.formatDisplayDate
import com.example.philview_mobile.util.isAppointmentPast
import com.example.philview_mobile.util.propertyOptionMatches
import com.example.philview_mobile.util.formatLotArea
import com.example.philview_mobile.util.lotIdFromOption
import com.example.philview_mobile.util.lotLabel
import com.example.philview_mobile.util.lotOptionId
import com.example.philview_mobile.util.selectNextAppointment
import com.example.philview_mobile.util.formatDisplayTime
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import java.time.ZoneOffset
import java.time.format.DateTimeFormatter
import com.example.philview_mobile.ui.theme.PhilviewRule
import com.example.philview_mobile.util.formatDisplayDateTime
import com.example.philview_mobile.ui.components.PhilviewTopBar
import com.example.philview_mobile.ui.components.NoticeTone
import com.example.philview_mobile.ui.components.PhilviewNotice
import com.example.philview_mobile.util.APPOINTMENT_NOT_SENT_HINT
import com.example.philview_mobile.util.APPOINTMENT_REQUEST_FAILED_NOTE
import com.example.philview_mobile.util.PhilipChatNotes
import com.example.philview_mobile.util.appointmentRequestSentNote

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun AppointmentsScreen(
    user: UserProfile,
    prefill: AppointmentPrefill? = null,
    scrollToResponses: Boolean = false,
    onPrefillConsumed: () -> Unit = {},
    onScrolledToResponses: () -> Unit = {},
    /**
     * Null when this screen is the selected bottom-nav tab, non-null when it was *pushed* from
     * somewhere else — today, the Dashboard.
     *
     * It has to be passed in rather than derived here. Both entries leave Dashboard on the back
     * stack (the tab navigates with `popUpTo(startDestination)`, which pops *above* Dashboard and
     * keeps it), so the two are indistinguishable from inside the screen: same depth, same
     * previous entry. The caller is the only thing that knows the difference.
     *
     * Null keeps the three tab screens consistent — Properties and Balance have no back affordance
     * either, and a top-level tab that shows one reads as a detail screen.
     */
    onBack: (() -> Unit)? = null
) {
    val appointments = remember { mutableStateListOf<Appointment>() }
    val properties = remember { mutableStateListOf<Property>() }
    // Available estate parcels, bookable for a viewing like web's "Available estate lots" group.
    val availableLots = remember { mutableStateListOf<Lot>() }
    // B46: everything the customer has typed or chosen is `rememberSaveable`, so it survives
    // activity recreation — rotation, and also process death while the app is backgrounded.
    // Plain `remember` loses it, which used to mean a tilt of the phone silently discarded a
    // half-filled appointment form and dropped the customer back on the list.
    var showDialog by rememberSaveable { mutableStateOf(false) }
    var errorMessage by rememberSaveable { mutableStateOf<String?>(null) }
    var requestSentNotice by rememberSaveable { mutableStateOf<String?>(null) }
    // B41: createAppointment() is a Firestore add() — a fresh auto-ID document every call, so
    // nothing dedupes it server-side. The dialog only closes on the *success* listener, which
    // fires on server acknowledgement, so without this flag the button stays live and visually
    // unchanged for the whole round trip and every extra tap writes another identical appointment.
    //
    // Deliberately NOT saveable, unlike the fields above: it guards an in-flight Firestore call
    // whose callbacks die with the activity. Restoring `true` would re-disable Submit with
    // nothing left alive to ever clear it, leaving the button reading "Submitting..." forever.
    // It must come back false so the customer can retry.
    var isSubmitting by remember { mutableStateOf(false) }
    var selectedPropertyId by rememberSaveable { mutableStateOf("none") }
    var date by rememberSaveable { mutableStateOf("") }
    var time by rememberSaveable { mutableStateOf("10:00") }
    // UI-only: what the customer actually types/picks for Preferred Time. `time` above stays the
    // single 24-hour canonical value everything else on this screen already reads (auto-submit,
    // the Firestore write, reset defaults) -- these two are re-derived from it wherever `time` is
    // set programmatically (prefill, reset) via `to12HourTimeInput()`, and the manual Submit path
    // converts them back into a canonical value via `parseStrictTimeInput()` before writing.
    var timeInputText by rememberSaveable { mutableStateOf("10:00") }
    var isTimePm by rememberSaveable { mutableStateOf(false) }
    var appointmentType by rememberSaveable { mutableStateOf("Residential Consultation") }
    // QC-14 (web `eventCategory`): asked only for a Venues & Events booking; "" = not chosen yet.
    var eventCategory by rememberSaveable { mutableStateOf("") }
    var notes by rememberSaveable { mutableStateOf("") }
    var contactPreference by rememberSaveable { mutableStateOf("") }
    var showDatePicker by rememberSaveable { mutableStateOf(false) }
    // Same reasoning as `isSubmitting` — an in-flight guard, not user input.
    var isCancelling by remember { mutableStateOf(false) }
    // B49: cancelling is irreversible — the appointment moves to "cancelled" and the
    // customer has to book a new slot — so the tap now only opens a confirmation.
    // Deliberately NOT saveable: if the activity is recreated mid-decision, the safe
    // default is no pending cancellation rather than a dialog resurrected out of context.
    var pendingCancellation by remember { mutableStateOf<Appointment?>(null) }
    // Reschedule (team QA 2026-10-19: until now only Philip could do it). The target is held by id
    // and re-read from the live list, so a recreated activity reopens the form on current data.
    var rescheduleId by rememberSaveable { mutableStateOf<String?>(null) }
    var rescheduleDate by rememberSaveable { mutableStateOf("") }
    var rescheduleTimeText by rememberSaveable { mutableStateOf("") }
    var rescheduleIsPm by rememberSaveable { mutableStateOf(false) }
    var rescheduleError by rememberSaveable { mutableStateOf<String?>(null) }
    var showRescheduleDatePicker by rememberSaveable { mutableStateOf(false) }
    // Not saveable: a confirmation must not reappear out of context after recreation.
    var confirmRescheduleTime by remember { mutableStateOf<String?>(null) }
    // In-flight guard, same reasoning as `isSubmitting`.
    var isRescheduling by remember { mutableStateOf(false) }
    val context = LocalContext.current
    val coroutineScope = rememberCoroutineScope()
    val baseUrl = remember { context.getString(R.string.philview_web_base_url).trim().trimEnd('/') }
    val openReschedule: (Appointment) -> Unit = { appointment ->
        val (text, pm) = to12HourTimeInput(appointment.time)
        rescheduleDate = appointment.date
        rescheduleTimeText = text
        rescheduleIsPm = pm
        rescheduleError = null
        rescheduleId = appointment.id
    }
    // Q25: cleared in *both* listener callbacks, so a failed listener cannot leave a
    // spinner running forever. Not saveable — a fresh activity should load again.
    var isLoadingAppointments by remember { mutableStateOf(true) }
    val listState = rememberLazyListState()

    // Newest booked first, as the repository delivers them -- never by the visit date (2026-11-09).
    val pendingAppointments = appointments.filter {
        it.status.equals("pending", ignoreCase = true)
    }
    // The latest response or update on top.
    val responseAppointments = appointments.filter {
        !it.status.equals("pending", ignoreCase = true) || !it.responseNote.isNullOrBlank()
    }.newestFirst { it.updatedAt ?: it.createdAt }
    // B42: this used to be pendingAppointments.firstOrNull() over an *ascending* sort, so the
    // oldest pending appointment was shown as "Next appointment" no matter how far in the past
    // it was — the staler it got, the more prominently it was featured. Past-dated pending
    // appointments still appear in the list below, flagged, rather than disappearing.
    val nextAppointment = selectNextAppointment(pendingAppointments)

    val propertyOptions = listOf(
        DropdownOption("none", "No specific property (Consultation)")
    ) + properties.filter { property ->
        // Team QA 2026-10-25: a reserved or sold house is not offered (the one already chosen stays).
        property.status.equals("Available", ignoreCase = true) || property.id == selectedPropertyId
    }.map { property ->
        // QA #16: name and location as two lines, not one "name - location" label that wrapped to
        // three. The collapsed field shows the name alone.
        DropdownOption(
            id = property.id,
            label = property.name.ifBlank { property.location },
            // The type leads the second line so "House and Lot" / "Lot Only" can be searched (2026-11-05).
            supporting = listOf(property.type, property.location.takeIf { property.name.isNotBlank() }.orEmpty())
                .filter { it.isNotBlank() }.joinToString(" - ").ifBlank { null }
        )
    } + availableLots.map { lot ->
        DropdownOption(
            id = lotOptionId(lot.id),
            label = lotLabel(lot),
            supporting = "Lot Only - ${formatLotArea(lot.areaSqm)}, Malolos Heights Estate"
        )
    }

    // Two steps instead of one flat list: pick who the appointment is with, and -- only for a
    // broker, who handles three different consultations -- which one.
    //
    // `appointmentType` remains the single source of truth for what gets submitted, and the role is
    // DERIVED from it via `departmentForType()` rather than held in a second state slot. That is
    // deliberate: a separate `selectedRole` could disagree with `appointmentType` after a prefill or
    // a process-death restore, and the submitted value is the one that reaches Firestore. It also
    // means the stored `type` and `department` strings are byte-identical to before, so this is a
    // UI change only -- no Firestore field moved and the web side reads exactly what it read before.
    val roleOptions = listOf(
        DropdownOption("accountant", "Payment or balance question"),
        DropdownOption("broker", "Property viewing or purchase"),
        DropdownOption("marketing", "Venues and events")
    )
    val brokerTypeOptions = listOf(
        // Web's list: picking a house or lot makes it a viewing (team QA batch 6, QF-2).
        DropdownOption("Viewing", "Viewing (visit a property or lot)"),
        DropdownOption("Residential Consultation", "Residential Consultation"),
        DropdownOption("Industrial Consultation", "Industrial Consultation"),
        DropdownOption("Commercial Consultation", "Commercial Consultation")
    )
    val selectedRole = departmentForType(appointmentType)
    val meridiemOptions = listOf(DropdownOption("AM", "AM"), DropdownOption("PM", "PM"))

    DisposableEffect(user.id) {
        val appointmentsListener = FirestoreRepository.listenAppointmentsForUser(
            userId = user.id,
            onUpdate = { list ->
                appointments.clear()
                appointments.addAll(list)
                isLoadingAppointments = false
            },
            onError = { error ->
                errorMessage = error.localizedMessage
                isLoadingAppointments = false
            }
        )
        val propertiesListener = FirestoreRepository.listenProperties(
            onUpdate = { list ->
                properties.clear()
                properties.addAll(list)
            },
            onError = { error -> errorMessage = error.localizedMessage }
        )
        val lotsListener = FirestoreRepository.listenLots(
            onUpdate = { list ->
                availableLots.clear()
                availableLots.addAll(list.filter { it.status == LotStatus.Available })
            }
        )
        onDispose {
            appointmentsListener.remove()
            propertiesListener.remove()
            lotsListener.remove()
        }
    }

    LaunchedEffect(prefill, properties.size) {
        if (prefill == null) return@LaunchedEffect

        if (prefill.reset) {
            selectedPropertyId = "none"
            date = ""
            time = "10:00"
            timeInputText = "10:00"
            isTimePm = false
            appointmentType = "Residential Consultation"
            eventCategory = ""
            notes = ""
            contactPreference = ""
        }

        val normalizedDate = normalizeDateValue(prefill.date, LocalDate.now())
        val normalizedTime = normalizeTimeValue(prefill.time, "10:00")
        val normalizedType = normalizeAppointmentType(prefill.type, appointmentType)

        if (!prefill.date.isNullOrBlank()) {
            date = normalizedDate
        }
        if (!prefill.time.isNullOrBlank()) {
            time = normalizedTime
            val (prefillInputText, prefillIsPm) = to12HourTimeInput(normalizedTime)
            timeInputText = prefillInputText
            isTimePm = prefillIsPm
        }
        if (!prefill.type.isNullOrBlank()) {
            appointmentType = normalizedType
        }
        prefill.notes?.let { notes = it }
        prefill.contact?.let { contactPreference = it }

        // B76: a prefill naming a specific property (by id or by search query) needs the
        // properties catalog loaded to resolve it correctly. Bail out WITHOUT calling
        // onPrefillConsumed() -- so the `properties.size` key genuinely re-fires this effect
        // once the listener's first snapshot lands, mirroring PropertiesScreen's identical guard
        // on its own intent-consuming effect. Consuming the prefill unconditionally here is what
        // let Philip's auto-submit fall through on a freshly-composed screen with an empty
        // catalog and write `propertyId = "n/a"` for a real property.
        val needsPropertyLookup = !prefill.propertyId.isNullOrBlank() || prefill.propertyQuery != null
        if (needsPropertyLookup && properties.isEmpty()) {
            return@LaunchedEffect
        }

        prefill.propertyId?.let { selectedPropertyId = it }
        if (prefill.propertyQuery != null && selectedPropertyId == "none") {
            val query = prefill.propertyQuery.trim().lowercase()
            val match = properties.firstOrNull { property ->
                property.name.lowercase().contains(query) ||
                    property.location.lowercase().contains(query) ||
                    property.type.lowercase().contains(query)
            }
            if (match != null) {
                selectedPropertyId = match.id
            }
        }

        if (prefill.openForm) {
            showDialog = true
        }

        val autoSubmitSlotProblem =
            if (prefill.autoSubmit && date.isNotBlank() && time.isNotBlank()) {
                appointmentSlotProblem(date, time) ?: APPOINTMENT_SLOT_TAKEN.takeIf { hasOwnAppointmentAt(appointments, date, time) }
            } else {
                null
            }
        if (autoSubmitSlotProblem != null) {
            // Philip confirmed a slot outside office hours or already past; say so instead of booking it.
            errorMessage = autoSubmitSlotProblem
            PhilipChatNotes.tell(autoSubmitSlotProblem)
        } else if (prefill.autoSubmit && date.isNotBlank() && time.isNotBlank()) {
            val property = bookableProperty(properties, selectedPropertyId, appointmentType)
            val lot = bookableLot(availableLots, selectedPropertyId, appointmentType)
            val name = listOf(user.firstName, user.lastName).filter { it.isNotBlank() }.joinToString(" ")
            val appointment = Appointment(
                id = "",
                userId = user.id,
                clientName = name.ifBlank { user.email },
                clientEmail = user.email,
                propertyId = property?.id ?: "n/a",
                propertyName = property?.name ?: lot?.let { lotLabel(it) } ?: "Consultation",
                lotId = lot?.id,
                lotLabel = lot?.let { lotLabel(it) },
                date = date,
                time = time,
                status = "Pending",
                type = appointmentType,
                department = departmentForType(appointmentType),
                notes = notes.takeIf { it.isNotBlank() },
                contact = contactPreference.takeIf { it.isNotBlank() }
            )
            // Guarded too: prefill.openForm can leave the dialog open while this write is still
            // in flight, which would otherwise re-expose the same duplicate path via the button.
            isSubmitting = true
            // This request was sent by PHILIP after the customer confirmed it in the chat, so its
            // result is said out loud -- on this screen and in the conversation. It used to finish
            // silently, leaving the customer unsure whether anything was requested (Bench, 2026-10-02).
            val sentNote = appointmentRequestSentNote(appointment.type, appointment.propertyName, appointment.date, appointment.time)
            FirestoreRepository.createAppointment(appointment)
                .addOnSuccessListener { ref ->
                    coroutineScope.launch { notifyStaffOfNewAppointment(baseUrl, ref.id, appointment) }
                    isSubmitting = false
                    selectedPropertyId = "none"
                    date = ""
                    time = "10:00"
                    timeInputText = "10:00"
                    isTimePm = false
                    appointmentType = "Residential Consultation"
                    eventCategory = ""
                    notes = ""
                    contactPreference = ""
                    showDialog = false
                    requestSentNotice = sentNote
                    PhilipChatNotes.tell(sentNote)
                }
                .addOnFailureListener { ex ->
                    isSubmitting = false
                    errorMessage = ex.localizedMessage ?: "Failed to create appointment."
                    PhilipChatNotes.tell(APPOINTMENT_REQUEST_FAILED_NOTE)
                }
        } else if (prefill.autoSubmit) {
            // Confirmed in the chat, but there is no date or time to send it with.
            PhilipChatNotes.tell("I filled in the booking form, but no request has been sent yet: it needs a date and a time. $APPOINTMENT_NOT_SENT_HINT")
        }

        onPrefillConsumed()
    }

    LaunchedEffect(scrollToResponses, pendingAppointments.size, responseAppointments.size) {
        if (!scrollToResponses) return@LaunchedEffect
        listState.animateScrollToItem(3)
        onScrolledToResponses()
    }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(MaterialTheme.colorScheme.background)
    ) {
        // Plan 2026-09-27 (M2): the shared bar, not a hand-rolled M3 TopAppBar -- those four left-aligned
        // their titles where every other screen centres them, and each had to opt into the B45 colours.
        PhilviewTopBar(
            title = "Appointments",
            onBack = onBack,
            actions = {
                IconButton(onClick = { showDialog = true }) {
                    Icon(
                        imageVector = Icons.Outlined.Add,
                        contentDescription = "New Appointment"
                    )
                }
            }
        )

        // Q32: above the list, never replacing it — the same placement as the five
        // existing ListErrorBanner sites. This used to be the *last* item in the
        // LazyColumn below, so a listener failure rendered underneath every
        // appointment, off the bottom of the screen, where nobody would scroll to
        // find it. That is the exact anti-pattern ListErrorBanner's KDoc names.
        ListErrorBanner(
            message = errorMessage,
            modifier = Modifier.padding(start = 16.dp, end = 16.dp, top = 16.dp)
        )

        // The result of a request Philip sent, in the same place as the error banner.
        requestSentNotice?.let { notice ->
            PhilviewNotice(
                text = notice,
                tone = NoticeTone.Info,
                modifier = Modifier.padding(start = 16.dp, end = 16.dp, top = 16.dp)
            )
        }

        LazyColumn(
            state = listState,
            modifier = Modifier
                .weight(1f)
                .fillMaxWidth(),
            // Extra room at the end so the last card's Reschedule button can scroll clear of the
            // floating Philip tab, which sits over the bottom-right corner (QA 2026-10-19).
            contentPadding = PaddingValues(start = 16.dp, top = 16.dp, end = 16.dp, bottom = 96.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp)
        ) {
            item {
                AppointmentHeroCard(
                    nextAppointment = nextAppointment,
                    upcomingCount = pendingAppointments.size,
                    onSchedule = { showDialog = true }
                )
            }

            item {
                SectionHeaderRow(
                    title = "Pending appointments",
                    count = pendingAppointments.size
                )
            }

            if (pendingAppointments.isEmpty()) {
                item {
                    if (isLoadingAppointments) {
                        ListLoadingIndicator()
                    } else {
                        ListEmptyState(
                            icon = Icons.Outlined.CalendarMonth,
                            title = "No pending appointments yet."
                        )
                    }
                }
            } else {
                item {
                    AppointmentList(
                        appointments = pendingAppointments,
                        threadUser = user,
                        onCancel = { appointment ->
                            if (!isCancelling) pendingCancellation = appointment
                        },
                        onReschedule = openReschedule,
                        flagPastDue = true
                    )
                }
            }

            item {
                SectionHeaderRow(
                    title = "Responses and updates",
                    count = responseAppointments.size
                )
            }
            if (responseAppointments.isEmpty()) {
                item {
                    if (isLoadingAppointments) {
                        ListLoadingIndicator()
                    } else {
                        ListEmptyState(
                            icon = Icons.Outlined.Reply,
                            title = "No responses yet."
                        )
                    }
                }
            } else {
                item {
                    AppointmentList(
                        appointments = responseAppointments,
                        threadUser = user,
                        showResponseMeta = true,
                        onReschedule = openReschedule
                    )
                }
            }

        }
    }

    pendingCancellation?.let { appointment ->
        ConfirmActionDialog(
            title = "Cancel this appointment?",
            message = "This cancels your ${formatDisplayDate(appointment.date)} appointment at " +
                "${formatDisplayTime(appointment.time)}. You would need to book a new slot, " +
                "and the time may not still be free.",
            confirmLabel = "Cancel appointment",
            isDestructive = true,
            dismissLabel = "Keep it",
            onConfirm = {
                pendingCancellation = null
                isCancelling = true
                FirestoreRepository.cancelAppointment(appointment.id)
                    .addOnSuccessListener {
                        coroutineScope.launch {
                            notifyStaffOfAppointment(baseUrl, appointment.id, "Appointment Cancelled", "${appointment.clientName.ifBlank { "A customer" }} cancelled their appointment for ${appointment.propertyName}.")
                        }
                    }
                    .addOnFailureListener { ex ->
                        errorMessage = ex.localizedMessage ?: "Failed to cancel appointment."
                    }
                    .addOnCompleteListener {
                        isCancelling = false
                    }
            },
            onDismiss = { pendingCancellation = null }
        )
    }

    val rescheduleTarget = rescheduleId?.let { id -> appointments.firstOrNull { it.id == id } }
    if (rescheduleTarget != null) {
        AlertDialog(
            onDismissRequest = { if (!isRescheduling) rescheduleId = null },
            title = { Text(text = "Reschedule Appointment") },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                    Text(
                        text = "Currently ${formatDisplayDate(rescheduleTarget.date)} at " +
                            "${formatDisplayTime(rescheduleTarget.time)}. A new time goes back to " +
                            "Pending until our team confirms it.",
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant
                    )
                    val rescheduleDateInteraction = remember { MutableInteractionSource() }
                    val isRescheduleDatePressed by rescheduleDateInteraction.collectIsPressedAsState()
                    LaunchedEffect(isRescheduleDatePressed) {
                        if (isRescheduleDatePressed) showRescheduleDatePicker = true
                    }
                    OutlinedTextField(
                        value = rescheduleDate,
                        onValueChange = { },
                        label = { Text("New Date") },
                        modifier = Modifier.fillMaxWidth(),
                        readOnly = true,
                        interactionSource = rescheduleDateInteraction,
                        trailingIcon = {
                            IconButton(onClick = { showRescheduleDatePicker = true }) {
                                Icon(
                                    imageVector = Icons.Outlined.CalendarMonth,
                                    contentDescription = "Select new date",
                                    tint = MaterialTheme.colorScheme.onSurfaceVariant
                                )
                            }
                        }
                    )
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(8.dp)
                    ) {
                        OutlinedTextField(
                            value = rescheduleTimeText,
                            onValueChange = { candidate ->
                                val filtered = candidate.filter { it.isDigit() || it == ':' }
                                if (filtered.length <= 5) rescheduleTimeText = filtered
                            },
                            label = { Text("New Time") },
                            placeholder = { Text("e.g. 2:30") },
                            supportingText = { Text("Format: h:mm") },
                            singleLine = true,
                            modifier = Modifier.weight(1f)
                        )
                        DropdownField(
                            label = "AM/PM",
                            options = meridiemOptions,
                            selectedId = if (rescheduleIsPm) "PM" else "AM",
                            onSelect = { rescheduleIsPm = it.id == "PM" },
                            modifier = Modifier.width(110.dp)
                        )
                    }
                    if (!rescheduleError.isNullOrBlank()) {
                        Text(
                            text = rescheduleError.orEmpty(),
                            style = MaterialTheme.typography.labelSmall,
                            color = MaterialTheme.colorScheme.error
                        )
                    }
                }
            },
            confirmButton = {
                TextButton(
                    enabled = !isRescheduling,
                    onClick = {
                        val resolvedTime = parseStrictTimeInput(rescheduleTimeText, rescheduleIsPm)
                        rescheduleError = rescheduleSlotError(rescheduleDate, resolvedTime)
                        if (rescheduleError == null) confirmRescheduleTime = resolvedTime
                    }, shape = RectangleShape
                ) {
                    Text(
                        text = if (isRescheduling) "Sending..." else "Continue",
                        color = MaterialTheme.colorScheme.primary
                    )
                }
            },
            dismissButton = {
                TextButton(enabled = !isRescheduling, onClick = { rescheduleId = null }, shape = RectangleShape) {
                    Text(text = "Cancel")
                }
            }
        )

        confirmRescheduleTime?.let { newTime ->
            ConfirmActionDialog(
                title = "Request this new time?",
                message = "Move your appointment to ${formatDisplayDate(rescheduleDate)} at " +
                    "${formatDisplayTime(newTime)}. It will show as Pending until our team confirms it.",
                confirmLabel = if (isRescheduling) "Sending..." else "Reschedule",
                onConfirm = {
                    if (isRescheduling) return@ConfirmActionDialog
                    isRescheduling = true
                    val targetId = rescheduleTarget.id
                    // Same write and the same staff notice as Philip's reschedule_appointment.
                    FirestoreRepository.rescheduleAppointment(targetId, rescheduleDate, newTime)
                        .addOnSuccessListener {
                            isRescheduling = false
                            confirmRescheduleTime = null
                            rescheduleId = null
                            requestSentNotice = "Reschedule request sent for " +
                                "${formatDisplayDate(rescheduleDate)} at ${formatDisplayTime(newTime)}. " +
                                "It is Pending until our team confirms it."
                            coroutineScope.launch { notifyStaffOfReschedule(baseUrl, targetId) }
                        }
                        .addOnFailureListener { ex ->
                            isRescheduling = false
                            confirmRescheduleTime = null
                            rescheduleError = ex.localizedMessage ?: "Unable to reschedule the appointment right now."
                        }
                },
                onDismiss = { if (!isRescheduling) confirmRescheduleTime = null }
            )
        }
    }

    if (showRescheduleDatePicker) {
        AppointmentDatePickerDialog(
            date = rescheduleDate,
            onPicked = { rescheduleDate = it },
            onDismiss = { showRescheduleDatePicker = false }
        )
    }

    if (showDialog) {
        // B78: dialog-local error, mirroring DocumentRequestsScreen's `dialogError`. This used
        // to share the screen's own `errorMessage` slot, so tapping Cancel (which never clears
        // anything) left the dialog's own validation text behind as a persistent, wrongly-worded
        // banner over the appointments list -- and the leak ran both ways, a listener failure
        // would render *inside the form* as though the form itself had been rejected. Scoped
        // inside `if (showDialog)` rather than kept at screen level so it resets for free every
        // time the dialog reopens, with no explicit clear-on-close needed.
        var dialogError by rememberSaveable { mutableStateOf<String?>(null) }
        AlertDialog(
            // Q35: the Cancel button below is guarded on `isSubmitting`, but this was not — so the
            // back gesture and a scrim tap still closed the dialog mid-write. Same hole the sibling
            // DocumentRequests dialog had; found while fixing that one, so fixed in both rather
            // than left for a later sweep to rediscover.
            onDismissRequest = { if (!isSubmitting) showDialog = false },
            title = { Text(text = "Schedule Appointment") },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                    val dateInteractionSource = remember { MutableInteractionSource() }
                    val isDatePressed by dateInteractionSource.collectIsPressedAsState()
                    LaunchedEffect(isDatePressed) {
                        if (isDatePressed) {
                            showDatePicker = true
                        }
                    }
                    OutlinedTextField(
                        value = date,
                        onValueChange = { },
                        label = { Text("Preferred Date") },
                        modifier = Modifier.fillMaxWidth(),
                        readOnly = true,
                        interactionSource = dateInteractionSource,
                        trailingIcon = {
                            IconButton(onClick = { showDatePicker = true }) {
                                Icon(
                                    imageVector = Icons.Outlined.CalendarMonth,
                                    contentDescription = "Select date",
                                    tint = MaterialTheme.colorScheme.onSurfaceVariant
                                )
                            }
                        }
                    )
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(8.dp)
                    ) {
                        OutlinedTextField(
                            value = timeInputText,
                            // Light filtering only -- digits and a colon, capped at 5 characters
                            // ("12:00"). Strict validity (hour 1-12, minute 00-59) is enforced at
                            // Submit by `parseStrictTimeInput()`, the same place `date.isBlank()`
                            // is already guarded, rather than fighting the user mid-keystroke.
                            onValueChange = { candidate ->
                                val filtered = candidate.filter { it.isDigit() || it == ':' }
                                if (filtered.length <= 5) timeInputText = filtered
                            },
                            label = { Text("Preferred Time") },
                            placeholder = { Text("e.g. 2:30") },
                            supportingText = { Text("Format: h:mm") },
                            singleLine = true,
                            modifier = Modifier.weight(1f)
                        )
                        DropdownField(
                            label = "AM/PM",
                            options = meridiemOptions,
                            selectedId = if (isTimePm) "PM" else "AM",
                            onSelect = { isTimePm = it.id == "PM" },
                            modifier = Modifier.width(110.dp)
                        )
                    }
                    DropdownField(
                        label = "Appointment Type",
                        options = roleOptions,
                        selectedId = selectedRole,
                        onSelect = { option ->
                            if (option.id != "broker") selectedPropertyId = "none"
                            appointmentType = when (option.id) {
                                "accountant" -> "Payment/Balance Consultation"
                                "marketing" -> "Venues & Events Consultation"
                                // Re-selecting Broker must not silently discard a broker type the
                                // customer already chose; only fall back when arriving from another
                                // role, where the current value belongs to that role.
                                else -> if (departmentForType(appointmentType) == "broker") {
                                    appointmentType
                                } else {
                                    "Residential Consultation"
                                }
                            }
                        }
                    )
                    if (selectedRole == "marketing") {
                        DropdownField(
                            label = "What is it for?",
                            options = listOf(DropdownOption("", "Choose one")) +
                                EVENT_CATEGORY_LABELS.map { (id, label) -> DropdownOption(id, label) },
                            selectedId = eventCategory,
                            onSelect = { eventCategory = it.id }
                        )
                    }
                    if (selectedRole == "broker") {
                        DropdownField(
                            label = "Consultation Type",
                            options = brokerTypeOptions,
                            selectedId = appointmentType,
                            onSelect = { appointmentType = it.id }
                        )
                    }
                    // Team QA batch 6 (QF-2, web's form): the type comes first; a property only for a
                    // viewing or purchase (not a payment question or a venue), and choosing one makes
                    // it a viewing.
                    if (selectedRole == "broker") {
                        SearchablePropertyField(
                            label = "Property or lot (optional)",
                            options = propertyOptions,
                            selectedId = selectedPropertyId,
                            onSelect = { option ->
                                selectedPropertyId = option.id
                                if (option.id != "none") appointmentType = "Viewing"
                            }
                        )
                    }
                    OutlinedTextField(
                        value = notes,
                        onValueChange = { notes = it.take(1000) },
                        label = { Text("Notes *") },
                        modifier = Modifier.fillMaxWidth(),
                        singleLine = false,
                        maxLines = 4
                    )
                    OutlinedTextField(
                        value = contactPreference,
                        onValueChange = { contactPreference = it.take(200) },
                        label = { Text("Contact Preference (Optional)") },
                        placeholder = { Text("+63 9xx xxx xxxx or email") },
                        modifier = Modifier.fillMaxWidth()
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
                        dialogError = null
                        if (date.isBlank()) {
                            dialogError = "Please select a date for the appointment."
                            return@TextButton
                        }
                        val resolvedTime = parseStrictTimeInput(timeInputText, isTimePm)
                        if (resolvedTime == null) {
                            dialogError = "Please enter a valid time, e.g. 2:30."
                            return@TextButton
                        }
                        appointmentSlotProblem(date, resolvedTime)?.let {
                            dialogError = it
                            return@TextButton
                        }
                        if (hasOwnAppointmentAt(appointments, date, resolvedTime)) {
                            dialogError = APPOINTMENT_SLOT_TAKEN
                            return@TextButton
                        }
                        if (notes.isBlank()) {
                            dialogError = "Please add a note about what the appointment is for."
                            return@TextButton
                        }
                        val category = parseEventCategory(eventCategory)
                        if (departmentForType(appointmentType) == "marketing" && category == null) {
                            dialogError = EVENT_CATEGORY_REQUIRED
                            return@TextButton
                        }
                        val property = bookableProperty(properties, selectedPropertyId, appointmentType)
                        val lot = bookableLot(availableLots, selectedPropertyId, appointmentType)
                        val name = listOf(user.firstName, user.lastName).filter { it.isNotBlank() }.joinToString(" ")
                        val appointment = Appointment(
                            id = "",
                            userId = user.id,
                            clientName = name.ifBlank { user.email },
                            clientEmail = user.email,
                            propertyId = property?.id ?: "n/a",
                            propertyName = property?.name ?: lot?.let { lotLabel(it) } ?: "Consultation",
                            lotId = lot?.id,
                            lotLabel = lot?.let { lotLabel(it) },
                            date = date,
                            time = resolvedTime,
                            status = "Pending",
                            type = appointmentType,
                            department = departmentForType(appointmentType),
                            eventCategory = category.takeIf { departmentForType(appointmentType) == "marketing" },
                            notes = notes.takeIf { it.isNotBlank() },
                            contact = contactPreference.takeIf { it.isNotBlank() }
                        )
                        isSubmitting = true
                        FirestoreRepository.createAppointment(appointment)
                            .addOnSuccessListener { ref ->
                                coroutineScope.launch { notifyStaffOfNewAppointment(baseUrl, ref.id, appointment) }
                                isSubmitting = false
                                selectedPropertyId = "none"
                                date = ""
                                time = "10:00"
                                timeInputText = "10:00"
                                isTimePm = false
                                appointmentType = "Residential Consultation"
                                eventCategory = ""
                                notes = ""
                                contactPreference = ""
                                showDialog = false
                            }
                            .addOnFailureListener { ex ->
                                isSubmitting = false
                                dialogError = ex.localizedMessage ?: "Failed to create appointment."
                            }
                    }, shape = RectangleShape
                ) {
                    // Disabling alone would still look like the tap did nothing, which is what
                    // prompted the repeat taps in the first place — so say what is happening.
                    Text(
                        text = if (isSubmitting) "Submitting..." else "Submit",
                        color = MaterialTheme.colorScheme.primary
                    )
                }
            },
            dismissButton = {
                TextButton(enabled = !isSubmitting, onClick = { showDialog = false }, shape = RectangleShape) {
                    Text(text = "Cancel")
                }
            }
        )
    }

    if (showDatePicker) {
        AppointmentDatePickerDialog(
            date = date,
            onPicked = { date = it },
            onDismiss = { showDatePicker = false }
        )
    }
}

/** The booking form's date picker, shared with the reschedule form: today onwards only. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun AppointmentDatePickerDialog(
    date: String,
    onPicked: (String) -> Unit,
    onDismiss: () -> Unit
) {
    val datePickerState = rememberDatePickerState(
        initialSelectedDateMillis = dateMillisFromString(date),
        selectableDates = BookableDatesOnly
    )
    DatePickerDialog(
        onDismissRequest = onDismiss,
        confirmButton = {
            TextButton(
                onClick = {
                    val selectedMillis = datePickerState.selectedDateMillis
                    if (selectedMillis != null) {
                        onPicked(
                            Instant.ofEpochMilli(selectedMillis)
                                .atZone(ZoneId.systemDefault())
                                .toLocalDate()
                                .toString()
                        )
                    }
                    onDismiss()
                }, shape = RectangleShape
            ) {
                Text(text = "OK")
            }
        },
        dismissButton = {
            TextButton(onClick = onDismiss, shape = RectangleShape) {
                Text(text = "Cancel")
            }
        }
    ) {
        DatePicker(state = datePickerState)
    }
}

@Composable
private fun AppointmentHeroCard(
    nextAppointment: Appointment?,
    upcomingCount: Int,
    onSchedule: () -> Unit,
    modifier: Modifier = Modifier
) {
    Card(
        modifier = modifier.fillMaxWidth(),
        shape = RoundedCornerShape(PhilviewRadius.md),
        // Plan 2026-09-27 (M3): appBar/onAppBar, not primary/onPrimary (B45) -- in dark mode `primary` is a
        // light accent, so this Next appointment card was a pale slab on the dark page.
        colors = CardDefaults.cardColors(containerColor = PhilviewStatus.colors.appBar)
    ) {
        Column(
            modifier = Modifier.padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp)
        ) {
            Text(
                text = "Next appointment",
                style = MaterialTheme.typography.labelLarge,
                color = PhilviewStatus.colors.onAppBar.copy(alpha = 0.7f)
            )
            if (nextAppointment == null) {
                Text(
                    text = "No upcoming appointments scheduled.",
                    style = MaterialTheme.typography.bodyMedium,
                    color = PhilviewStatus.colors.onAppBar.copy(alpha = 0.85f)
                )
            } else {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(12.dp)
                ) {
                    val (monthStr, dayStr) = parseDateParts(nextAppointment.date)
                    Box(
                        modifier = Modifier
                            .clip(RoundedCornerShape(PhilviewRadius.sm))
                            .background(PhilviewStatus.colors.onAppBar.copy(alpha = 0.15f))
                            .padding(horizontal = 12.dp, vertical = 8.dp),
                        contentAlignment = Alignment.Center
                    ) {
                        Column(horizontalAlignment = Alignment.CenterHorizontally) {
                            Text(
                                text = monthStr,
                                style = MaterialTheme.typography.labelSmall,
                                color = PhilviewStatus.colors.onAppBar.copy(alpha = 0.8f)
                            )
                            Text(
                                text = dayStr,
                                style = MaterialTheme.typography.titleLarge,
                                fontWeight = FontWeight.Bold,
                                color = PhilviewStatus.colors.onAppBar
                            )
                        }
                    }
                    Column(
                        modifier = Modifier.weight(1f),
                        verticalArrangement = Arrangement.spacedBy(4.dp)
                    ) {
                        Text(
                            text = nextAppointment.propertyName,
                            style = MaterialTheme.typography.titleMedium,
                            color = PhilviewStatus.colors.onAppBar,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis
                        )
                        Row(
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(4.dp)
                        ) {
                            Icon(
                                imageVector = Icons.Outlined.Schedule,
                                contentDescription = null,
                                tint = PhilviewStatus.colors.onAppBar.copy(alpha = 0.8f),
                                modifier = Modifier.size(14.dp)
                            )
                            Text(
                                text = formatDisplayTime(nextAppointment.time),
                                style = MaterialTheme.typography.bodySmall,
                                color = PhilviewStatus.colors.onAppBar.copy(alpha = 0.8f)
                            )
                        }
                        Text(
                            text = nextAppointment.type,
                            style = MaterialTheme.typography.bodySmall,
                            color = PhilviewStatus.colors.onAppBar.copy(alpha = 0.65f),
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis
                        )
                    }
                }
            }
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                if (upcomingCount > 0) {
                    Box(
                        modifier = Modifier
                            .clip(RoundedCornerShape(PhilviewRadius.pill))
                            .background(PhilviewStatus.colors.onAppBar.copy(alpha = 0.2f))
                            .padding(horizontal = 12.dp, vertical = 6.dp)
                    ) {
                        Text(
                            text = "$upcomingCount pending",
                            style = MaterialTheme.typography.labelSmall,
                            color = PhilviewStatus.colors.onAppBar
                        )
                    }
                } else {
                    Spacer(modifier = Modifier.size(0.dp))
                }
                Box(
                    modifier = Modifier
                        .clip(RoundedCornerShape(PhilviewRadius.pill))
                        .background(PhilviewStatus.colors.onAppBar)
                        .clickable { onSchedule() }
                        .padding(horizontal = 16.dp, vertical = 10.dp)
                ) {
                    Text(
                        text = "Schedule New",
                        style = MaterialTheme.typography.labelLarge,
                        color = PhilviewStatus.colors.appBar,
                        fontWeight = FontWeight.SemiBold
                    )
                }
            }
        }
    }
}

@Composable
private fun SectionHeaderRow(title: String, count: Int, modifier: Modifier = Modifier) {
    Row(
        modifier = modifier.fillMaxWidth(),
        horizontalArrangement = Arrangement.SpaceBetween,
        verticalAlignment = Alignment.CenterVertically
    ) {
        Text(
            text = title,
            style = MaterialTheme.typography.titleSmall,
            color = MaterialTheme.colorScheme.onSurface
        )
        Text(
            text = "$count total",
            style = MaterialTheme.typography.bodySmall,
            color = MaterialTheme.colorScheme.onSurfaceVariant
        )
    }
}

@Composable
private fun AppointmentList(
    appointments: List<Appointment>,
    modifier: Modifier = Modifier,
    threadUser: UserProfile? = null,
    onCancel: ((Appointment) -> Unit)? = null,
    onReschedule: ((Appointment) -> Unit)? = null,
    showResponseMeta: Boolean = false,
    flagPastDue: Boolean = false
) {
    Column(
        modifier = modifier.fillMaxWidth(),
        verticalArrangement = Arrangement.spacedBy(8.dp)
    ) {
        appointments.forEach { appointment ->
            AppointmentCard(
                appointment = appointment,
                threadUser = threadUser,
                onCancel = if (onCancel != null && appointment.status.equals("pending", ignoreCase = true)) {
                    { onCancel(appointment) }
                } else null,
                onReschedule = if (onReschedule != null && canRescheduleAppointment(appointment)) {
                    { onReschedule(appointment) }
                } else null,
                showResponseMeta = showResponseMeta,
                isPastDue = flagPastDue && isAppointmentPast(appointment)
            )
        }
    }
}

@Composable
private fun AppointmentCard(
    appointment: Appointment,
    modifier: Modifier = Modifier,
    /** Who replies in the card's thread (team QA 2026-10-25); null shows no thread. */
    threadUser: UserProfile? = null,
    onCancel: (() -> Unit)? = null,
    onReschedule: (() -> Unit)? = null,
    showResponseMeta: Boolean = false,
    isPastDue: Boolean = false
) {
    val statusColor = appointmentStatusColor(appointment.status)
    Card(
        modifier = modifier.fillMaxWidth(),
        shape = RoundedCornerShape(PhilviewRadius.md),
        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
        // Q28: was a raw 2.dp. Content cards are `level1` everywhere else — this one and
        // Balance's three were each a different height above the page for no reason.
        // 2026-09-14: every `PhilviewElevation` step is 0.dp now, so this outline is what
        // actually separates the card from the page. One of four hand-rolled `Card(...)`
        // sites that bypass `PhilviewCard` and so did not inherit its border for free.
        border = BorderStroke(PhilviewRule.width, MaterialTheme.colorScheme.outlineVariant),
        elevation = CardDefaults.cardElevation(defaultElevation = PhilviewElevation.level1)
    ) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .height(IntrinsicSize.Min)
        ) {
            Box(
                modifier = Modifier
                    .width(4.dp)
                    .fillMaxHeight()
                    .background(statusColor)
            )
            Column(
                modifier = Modifier
                    .weight(1f)
                    .padding(12.dp),
                verticalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.Top
                ) {
                    Text(
                        text = appointment.propertyName,
                        style = MaterialTheme.typography.bodyLarge,
                        fontWeight = FontWeight.SemiBold,
                        color = MaterialTheme.colorScheme.onSurface,
                        modifier = Modifier
                            .weight(1f)
                            .padding(end = 8.dp),
                        maxLines = 2,
                        overflow = TextOverflow.Ellipsis
                    )
                    StatusBadge(
                        text = appointment.status,
                        hue = statusColor
                    )
                }
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    InfoPill(icon = Icons.Outlined.CalendarMonth, label = formatDisplayDate(appointment.date))
                    InfoPill(icon = Icons.Outlined.Schedule, label = formatDisplayTime(appointment.time))
                }
                if (isPastDue) {
                    Text(
                        text = "This date has passed and is still awaiting confirmation. " +
                            "Cancel it or schedule a new one.",
                        style = MaterialTheme.typography.labelMedium,
                        color = MaterialTheme.colorScheme.error
                    )
                }
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(4.dp)
                ) {
                    Icon(
                        imageVector = Icons.Outlined.Work,
                        contentDescription = null,
                        tint = MaterialTheme.colorScheme.onSurfaceVariant,
                        modifier = Modifier.size(13.dp)
                    )
                    Text(
                        text = appointment.type,
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant
                    )
                }
                if (!appointment.notes.isNullOrBlank() || !appointment.contact.isNullOrBlank()) {
                    Column(
                        modifier = Modifier
                            .fillMaxWidth()
                            .clip(RoundedCornerShape(PhilviewRadius.sm))
                            .background(MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.5f))
                            .padding(8.dp),
                        verticalArrangement = Arrangement.spacedBy(2.dp)
                    ) {
                        appointment.notes?.takeIf { it.isNotBlank() }?.let {
                            Text(
                                text = it,
                                style = MaterialTheme.typography.bodySmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant
                            )
                        }
                        appointment.contact?.takeIf { it.isNotBlank() }?.let {
                            Text(
                                text = "Contact: $it",
                                style = MaterialTheme.typography.labelSmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant
                            )
                        }
                    }
                }
                appointment.responseNote?.takeIf { it.isNotBlank() }?.let { note ->
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .clip(RoundedCornerShape(PhilviewRadius.sm))
                            .background(MaterialTheme.colorScheme.primary.copy(alpha = 0.08f))
                            .padding(8.dp),
                        horizontalArrangement = Arrangement.spacedBy(6.dp)
                    ) {
                        Icon(
                            imageVector = Icons.Outlined.Reply,
                            contentDescription = null,
                            tint = MaterialTheme.colorScheme.primary,
                            modifier = Modifier.size(14.dp)
                        )
                        Text(
                            text = note,
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.primary
                        )
                    }
                }
                // Team QA 2026-10-25: reply back and forth with the team, one turn at a time.
                if (threadUser != null && (appointment.status.equals("pending", true) || appointment.status.equals("confirmed", true))) {
                    ReplyThreadSection(
                        kind = ThreadKind.APPOINTMENTS,
                        recordId = appointment.id,
                        customerUid = threadUser.id,
                        customerName = listOf(threadUser.firstName, threadUser.lastName).filter { it.isNotBlank() }.joinToString(" "),
                        department = appointment.department,
                        subject = appointment.propertyName.ifBlank { "their appointment" }
                    )
                }
                if (showResponseMeta) {
                    val requestedLabel = formatTimestampLabel("Requested", appointment.requestedAt)
                    val approvedLabel = formatTimestampLabel("Approved", appointment.approvedAt)
                    val cancelledLabel = formatTimestampLabel("Cancelled", appointment.cancelledAt)
                    val completedLabel = formatTimestampLabel("Completed", appointment.completedAt)
                    val metaLines = listOfNotNull(requestedLabel, approvedLabel, cancelledLabel, completedLabel)
                    if (metaLines.isNotEmpty()) {
                        Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
                            metaLines.forEach { line ->
                                Text(
                                    text = line,
                                    style = MaterialTheme.typography.labelSmall,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant
                                )
                            }
                        }
                    }
                }
                if (onCancel != null || onReschedule != null) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.End
                    ) {
                        if (onReschedule != null) {
                            TextButton(onClick = onReschedule, shape = RectangleShape) {
                                Text(
                                    text = "Reschedule",
                                    style = MaterialTheme.typography.labelMedium,
                                    color = MaterialTheme.colorScheme.primary
                                )
                            }
                        }
                        if (onCancel != null) TextButton(onClick = onCancel, shape = RectangleShape) {
                            Text(
                                text = "Cancel appointment",
                                style = MaterialTheme.typography.labelMedium,
                                color = MaterialTheme.colorScheme.error
                            )
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun InfoPill(icon: ImageVector, label: String) {
    Row(
        modifier = Modifier
            .clip(RoundedCornerShape(PhilviewRadius.pill))
            .background(MaterialTheme.colorScheme.primaryContainer.copy(alpha = 0.4f))
            .padding(horizontal = 8.dp, vertical = 4.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(4.dp)
    ) {
        Icon(
            imageVector = icon,
            contentDescription = null,
            tint = MaterialTheme.colorScheme.primary,
            modifier = Modifier.size(12.dp)
        )
        Text(
            text = label,
            style = MaterialTheme.typography.labelSmall,
            color = MaterialTheme.colorScheme.primary
        )
    }
}

/** Same wording as web `createAppointment()` in `src/lib/appointments.ts`. */
private suspend fun notifyStaffOfNewAppointment(baseUrl: String, appointmentId: String, appointment: Appointment) =
    notifyStaffOfAppointment(
        baseUrl,
        appointmentId,
        "New Appointment Request",
        "${appointment.clientName.ifBlank { "A customer" }} requested ${appointment.type} for ${appointment.propertyName} on ${appointment.date}."
    )

private fun departmentForType(type: String): String {
    return when (type) {
        "Payment/Balance Consultation" -> "accountant"
        "Venues & Events Consultation" -> "marketing"
        else -> "broker"
    }
}

/** The property a booking is for: never one for a venue consultation, whatever is selected (QA 2026-10-21). */
private fun bookableProperty(properties: List<Property>, selectedId: String, type: String): Property? =
    if (departmentForType(type) == "marketing") null else properties.firstOrNull { it.id == selectedId }

private fun bookableLot(lots: List<Lot>, selectedId: String, type: String): Lot? =
    if (departmentForType(type) == "marketing") null else lotIdFromOption(selectedId)?.let { id -> lots.firstOrNull { it.id == id } }

internal data class DropdownOption(
    val id: String,
    val label: String,
    /** A smaller second line under [label], drawn only by [SearchablePropertyField] (QA #16). */
    val supporting: String? = null
)

@OptIn(ExperimentalMaterial3Api::class)
@Composable
internal fun DropdownField(
    label: String,
    options: List<DropdownOption>,
    selectedId: String,
    onSelect: (DropdownOption) -> Unit,
    modifier: Modifier = Modifier
) {
    var expanded by remember { mutableStateOf(false) }
    val selected = options.firstOrNull { it.id == selectedId } ?: options.firstOrNull()

    ExposedDropdownMenuBox(
        expanded = expanded,
        onExpandedChange = { expanded = !expanded },
        modifier = modifier
    ) {
        OutlinedTextField(
            value = selected?.label.orEmpty(),
            onValueChange = { },
            label = { Text(label) },
            trailingIcon = { ExposedDropdownMenuDefaults.TrailingIcon(expanded = expanded) },
            modifier = Modifier
                .fillMaxWidth()
                .menuAnchor(),
            readOnly = true,
            colors = ExposedDropdownMenuDefaults.outlinedTextFieldColors()
        )
        DropdownMenu(
            expanded = expanded,
            onDismissRequest = { expanded = false }
        ) {
            options.forEach { option ->
                DropdownMenuItem(
                    text = { Text(option.label) },
                    onClick = {
                        onSelect(option)
                        expanded = false
                    }
                )
            }
        }
    }
}

/**
 * A type-to-filter variant of [DropdownField], for option lists that grow with the property
 * catalog instead of staying fixed (Appointment Type/Role/AM-PM keep [DropdownField] unchanged --
 * their lists are small and enumerated, and `DEVELOPER_GUIDE.md`'s own narrow-option-list pitfall already
 * governs that component's behavior for them).
 *
 * The committed value ([selectedId], via [onSelect]) changes **only** when a real option is
 * tapped -- the text field is a filter query, never the field's value, so there is no path from
 * typed text to a property that does not exist. Collapsed, it shows the selected option's own
 * label; opening it (tap or the first keystroke) clears to a blank query over the full list.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
internal fun SearchablePropertyField(
    label: String,
    options: List<DropdownOption>,
    selectedId: String,
    onSelect: (DropdownOption) -> Unit,
    modifier: Modifier = Modifier
) {
    var expanded by remember { mutableStateOf(false) }
    var query by remember { mutableStateOf("") }
    val selected = options.firstOrNull { it.id == selectedId } ?: options.firstOrNull()
    val filtered = options.filter { propertyOptionMatches(it.label, it.supporting, query) }

    ExposedDropdownMenuBox(
        expanded = expanded,
        onExpandedChange = { next ->
            expanded = next
            if (next) query = ""
        },
        modifier = modifier
    ) {
        OutlinedTextField(
            value = if (expanded) query else selected?.label.orEmpty(),
            onValueChange = {
                query = it
                expanded = true
            },
            label = { Text(label) },
            trailingIcon = { ExposedDropdownMenuDefaults.TrailingIcon(expanded = expanded) },
            // PrimaryEditable, not the plain no-arg overload DropdownField uses for its
            // read-only fields: that legacy anchor type only forwards a tap to toggle the
            // menu and never gives the field real text-input focus, so typed characters had
            // nowhere to go and the list silently never filtered -- caught live on an
            // emulator, not by review.
            modifier = Modifier
                .fillMaxWidth()
                .menuAnchor(MenuAnchorType.PrimaryEditable, enabled = true),
            singleLine = true,
            colors = ExposedDropdownMenuDefaults.outlinedTextFieldColors()
        )
        // ExposedDropdownMenu, not the plain DropdownMenu DropdownField uses: that generic
        // popup was found live to interfere with the anchor field's own IME connection once
        // the field is genuinely editable rather than read-only, so a keystroke opened the
        // menu but never reached `query` and the list silently never filtered. This
        // box-scoped variant is the one built not to fight the anchor for input focus.
        ExposedDropdownMenu(
            expanded = expanded,
            onDismissRequest = {
                expanded = false
                query = ""
            }
        ) {
            if (filtered.isEmpty()) {
                DropdownMenuItem(text = { Text("No matching property or lot") }, onClick = {}, enabled = false)
            }
            filtered.forEach { option ->
                // QA #16: the name keeps the item's default text style, the same one the
                // Appointment Type items use; the location sits under it as one smaller muted
                // line, so no item wraps to three lines and butts against the next. The vertical
                // padding gives each item the air the type list's short labels get for free;
                // the 48dp minimum height is DropdownMenuItem's own and is unchanged.
                DropdownMenuItem(
                    text = {
                        Column {
                            Text(
                                text = option.label,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis
                            )
                            option.supporting?.let { supporting ->
                                Text(
                                    text = supporting,
                                    style = MaterialTheme.typography.bodySmall,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis
                                )
                            }
                        }
                    },
                    onClick = {
                        onSelect(option)
                        query = ""
                        expanded = false
                    },
                    contentPadding = PaddingValues(horizontal = PhilviewSpacing.md, vertical = PhilviewSpacing.sm)
                )
            }
        }
    }
}

private fun dateMillisFromString(dateString: String): Long? {
    if (dateString.isBlank()) return null
    return runCatching {
        LocalDate.parse(dateString)
            .atStartOfDay(ZoneId.systemDefault())
            .toInstant()
            .toEpochMilli()
    }.getOrNull()
}

private fun normalizeAppointmentType(value: String?, fallback: String): String {
    if (value.isNullOrBlank()) return fallback
    val lowered = value.lowercase()
    return when {
        lowered.contains("payment") || lowered.contains("balance") -> "Payment/Balance Consultation"
        lowered.contains("venue") || lowered.contains("event") -> "Venues & Events Consultation"
        lowered.contains("industrial") -> "Industrial Consultation"
        lowered.contains("commercial") -> "Commercial Consultation"
        lowered.contains("residential") -> "Residential Consultation"
        else -> fallback
    }
}

private fun normalizeDateValue(value: String?, fallback: LocalDate): String {
    if (value.isNullOrBlank()) return fallback.toString()
    val trimmed = value.trim()
    val lowered = trimmed.lowercase()
    if (lowered == "today") return fallback.toString()
    if (lowered == "tomorrow") return fallback.plusDays(1).toString()
    if (Regex("^\\d{4}-\\d{2}-\\d{2}$").matches(trimmed)) return trimmed
    return runCatching { LocalDate.parse(trimmed).toString() }.getOrElse { fallback.toString() }
}

private fun normalizeTimeValue(value: String?, fallback: String): String {
    if (value.isNullOrBlank()) return fallback
    val trimmed = value.trim().lowercase()
    val match = Regex("^(\\d{1,2})(?::(\\d{2}))?\\s*(am|pm)?$").find(trimmed) ?: return fallback
    val rawHours = match.groupValues[1].toIntOrNull() ?: return fallback
    val rawMinutes = match.groupValues[2].ifBlank { "0" }.toIntOrNull() ?: return fallback
    if (rawHours < 0 || rawHours > 23 || rawMinutes < 0 || rawMinutes > 59) return fallback
    val meridiem = match.groupValues[3]
    var hours = rawHours
    if (meridiem == "pm" && hours < 12) hours += 12
    if (meridiem == "am" && hours == 12) hours = 0
    return "${hours.toString().padStart(2, '0')}:${rawMinutes.toString().padStart(2, '0')}"
}

// to12HourTimeInput() and parseStrictTimeInput() live in util/Appointments.kt: the reschedule
// dialog shares them with the booking form.

private fun formatTimestampLabel(label: String, millis: Long?): String? {
    if (millis == null) return null
    return "$label: ${formatDisplayDateTime(millis)}"
}

private fun formatPropertyLabel(appointment: Appointment): String? {
    val name = appointment.propertyName.trim()
    val id = appointment.propertyId.trim().lowercase()
    if (id.isBlank() || id == "n/a" || id == "none") {
        return "No specific property"
    }
    return name.ifBlank { appointment.propertyId }
}

private fun parseDateParts(dateStr: String): Pair<String, String> {
    return runCatching {
        val date = LocalDate.parse(dateStr)
        val month = date.format(DateTimeFormatter.ofPattern("MMM", java.util.Locale.ENGLISH)).uppercase()
        month to date.dayOfMonth.toString()
    }.getOrElse { "—" to "—" }
}

@OptIn(ExperimentalMaterial3Api::class)
/**
 * Team QA 2026-10-25: weekends, past days and today after office hours cannot be picked (web
 * `AppointmentDatePicker`). The picker hands over each day as its UTC midnight.
 */
private object BookableDatesOnly : SelectableDates {
    override fun isSelectableDate(utcTimeMillis: Long): Boolean =
        isBookableDate(Instant.ofEpochMilli(utcTimeMillis).atZone(ZoneOffset.UTC).toLocalDate())
}
