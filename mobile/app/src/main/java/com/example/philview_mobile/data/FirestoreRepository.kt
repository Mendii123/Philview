package com.example.philview_mobile.data

import com.example.philview_mobile.util.positiveLotMeasure

import com.example.philview_mobile.model.AccountBalance
import com.example.philview_mobile.model.Appointment
import com.example.philview_mobile.model.ArScaleProfile
import com.example.philview_mobile.model.DocumentRequest
import com.example.philview_mobile.model.FaqEntry
import com.example.philview_mobile.model.FurnitureItem
import com.example.philview_mobile.model.Inquiry
import com.example.philview_mobile.model.InteriorRequest
import com.example.philview_mobile.model.LegalDocument
import com.example.philview_mobile.model.Lot
import com.example.philview_mobile.model.NotificationItem
import com.example.philview_mobile.model.NearbyPlace
import com.example.philview_mobile.model.Property
import com.example.philview_mobile.model.PropertyArModel
import com.example.philview_mobile.model.Quotation
import com.example.philview_mobile.model.UserAccountProfile
import com.example.philview_mobile.model.UserProfile
import com.example.philview_mobile.model.PaymentSchedule
import com.example.philview_mobile.model.PaymentSchedulePayment
import com.example.philview_mobile.model.UserTransaction
import com.example.philview_mobile.model.WishlistEntry
import com.example.philview_mobile.data.editor.FurnitureCatalogSource
import com.example.philview_mobile.data.editor.orderFurnitureCatalog
import com.example.philview_mobile.util.AndroidAppConfigRead
import com.example.philview_mobile.util.decodeLotShape
import com.example.philview_mobile.util.parseAndroidAppConfig
import com.example.philview_mobile.util.parseLegalDocument
import com.example.philview_mobile.util.parseLotStatus
import com.example.philview_mobile.util.REPLY_MAX_LENGTH
import com.example.philview_mobile.util.ThreadKind
import com.example.philview_mobile.util.ThreadMessage
import com.example.philview_mobile.util.ThreadState
import com.example.philview_mobile.util.StoredChatMessage
import com.example.philview_mobile.util.CURRENT_CHAT_SESSION_ID
import com.example.philview_mobile.util.PAST_CONVERSATIONS_MAX
import com.example.philview_mobile.util.PastConversation
import com.example.philview_mobile.util.conversationTitle
import com.example.philview_mobile.util.hasCustomerMessages
import com.example.philview_mobile.util.parseIsoMillis
import com.example.philview_mobile.util.PurchaseProgress
import com.example.philview_mobile.util.parsePurchaseProgress
import com.example.philview_mobile.util.chatExpiryMs
import com.example.philview_mobile.util.chatHistoryFields
import com.example.philview_mobile.util.parseStoredChatMessages
import com.example.philview_mobile.util.pruneChatMessages
import com.example.philview_mobile.util.parseWholeFrameOffset
import com.example.philview_mobile.util.sortLots
import com.example.philview_mobile.util.parseTimestampString
import com.example.philview_mobile.util.newestFirst
import com.example.philview_mobile.util.recordTime
import com.google.android.gms.tasks.Task
import com.google.android.gms.tasks.Tasks
import com.google.firebase.firestore.DocumentReference
import com.google.firebase.firestore.WriteBatch
import com.example.philview_mobile.util.notificationBatches
import com.google.firebase.Timestamp
import com.google.firebase.firestore.DocumentSnapshot
import com.google.firebase.firestore.EventListener
import com.google.firebase.firestore.FieldValue
import com.google.firebase.firestore.GeoPoint
import com.google.firebase.firestore.ListenerRegistration
import com.google.firebase.firestore.MetadataChanges
import com.google.firebase.firestore.Query
import com.google.firebase.firestore.SetOptions
import java.security.MessageDigest
import java.time.Instant
import java.time.ZoneId
import kotlin.coroutines.resume
import kotlin.coroutines.resumeWithException
import kotlinx.coroutines.suspendCancellableCoroutine
import com.example.philview_mobile.util.formatDisplayDateMillis
import com.example.philview_mobile.util.formatDisplayDateTime

object FirestoreRepository {
    private const val USERS_COLLECTION = "users"
    private const val APPOINTMENTS_COLLECTION = "appointments"
    private const val PROPERTIES_COLLECTION = "properties"
    private const val INQUIRIES_COLLECTION = "inquiries"
    private const val NOTIFICATIONS_COLLECTION = "notifications"
    private const val FAQS_COLLECTION = "faqs"
    private const val LEGAL_DOCUMENTS_COLLECTION = "legalDocuments"
    // QA #20: the update gate's config, `appConfig/android` -- owned and written by the web repo.
    private const val APP_CONFIG_COLLECTION = "appConfig"
    private const val ANDROID_APP_CONFIG_DOCUMENT = "android"
    private const val FURNITURES_COLLECTION = "furnitures"
    private const val ACCOUNT_BALANCES_COLLECTION = "accountBalances"
    private const val TRANSACTIONS_COLLECTION = "transactions"
    private const val PAYMENT_SCHEDULES_COLLECTION = "paymentSchedules"
    private const val QUOTATIONS_COLLECTION = "quotations"
    private const val DOCUMENT_REQUESTS_COLLECTION = "documentRequests"
    private const val FCM_TOKENS_COLLECTION = "fcmTokens"
    private const val WISHLIST_COLLECTION = "wishlist"
    private const val SAVED_LOTS_COLLECTION = "savedLots"
    private const val INTERIORS_COLLECTION = "interiors"
    private const val LOTS_COLLECTION = "lots"
    // QA #21: Philip's saved conversation, shared with the website (see util/ChatRetention.kt).
    private const val CHAT_SESSIONS_COLLECTION = "chat_sessions"
    private const val CHAT_SESSION_DOCUMENT = "current"
    // QA #22: after-purchase steps, written by the accountant on the website (util/PurchaseProgress.kt).
    private const val PURCHASE_PROGRESS_COLLECTION = "purchaseProgress"

    private val firestore = FirebaseProvider.firestore

    /**
     * Creates `users/{uid}` if absent; on an existing document it only FILLS fields that are missing
     * or blank. The website pre-creates a customer's document (name, phone, money fields) with the
     * Auth account, and this runs on every sign-in with a profile built from Firebase Auth, whose
     * display name is often absent -- overwriting turned "Juan Dela Cruz" into "juan".
     *
     * @param isSignUp the name was just typed on the sign-up form, so it replaces whatever the
     *   auth-state listener may have written a moment earlier from the email address.
     */
    fun ensureUserProfile(
        user: UserProfile,
        isSignUp: Boolean = false,
        /** Runs once the customer record is first written: the staff are told of the new customer (M1). */
        onCreated: (name: String, email: String) -> Unit = { _, _ -> },
        onComplete: (Boolean, Exception?) -> Unit = { _, _ -> }
    ) {
        val userRef = firestore.collection(USERS_COLLECTION).document(user.id)
        val displayName = buildDisplayName(user)
        userRef.get()
            .addOnSuccessListener { snapshot ->
                val data = snapshot.data.orEmpty()
                val transactions = parseTransactions(data)
                val creditsStored = parseNumber(data["credits"])
                val debitsStored = parseNumber(data["debits"])
                val balance = parseNumber(data["balance"]) ?: 0.0
                val computedCredits = transactions.filter { it.amount > 0 }.sumOf { it.amount }
                val computedDebits = transactions.filter { it.amount < 0 }.sumOf { it.amount }
                val credits = creditsStored ?: computedCredits
                val debits = debitsStored ?: computedDebits
                val availableStored = parseNumber(data["available"])
                val available = availableStored ?: (balance + credits + debits)

                if (!snapshot.exists()) {
                    val payload = mutableMapOf<String, Any>(
                        "balance" to 0,
                        "transactions" to emptyList<Map<String, Any>>(),
                        "credits" to credits,
                        "debits" to debits,
                        "available" to available,
                        "role" to "client",
                        "name" to displayName,
                        "email" to user.email,
                        "archived" to false,
                        // On create only (the update rule's key allowlist refuses it): without it an
                        // Android sign-up sorted last on every staff customer list. UTC day, as web writes.
                        "joinDate" to Instant.now().toString().substringBefore('T')
                    )
                    if (user.phone.isNotBlank()) {
                        payload["phone"] = user.phone
                    }
                    if (user.photoUrl.isNotBlank()) {
                        payload["photoUrl"] = user.photoUrl
                    }
                    userRef.set(payload)
                        .addOnSuccessListener {
                            onCreated(displayName, user.email)
                            onComplete(true, null)
                        }
                        .addOnFailureListener { ex -> onComplete(false, ex) }
                } else {
                    val updates = mutableMapOf<String, Any>()
                    fun fillIfBlank(field: String, value: String) {
                        if (value.isNotBlank() && (data[field] as? String).isNullOrBlank()) {
                            updates[field] = value
                        }
                    }
                    if (isSignUp && displayName.isNotBlank()) {
                        updates["name"] = displayName
                    } else {
                        fillIfBlank("name", displayName)
                    }
                    fillIfBlank("email", user.email)
                    fillIfBlank("phone", user.phone)
                    fillIfBlank("photoUrl", user.photoUrl)
                    if (!data.containsKey("role")) {
                        updates["role"] = "client"
                    }
                    if (!data.containsKey("transactions")) {
                        updates["transactions"] = emptyList<Map<String, Any>>()
                    }
                    if (parseNumber(data["balance"]) == null) {
                        updates["balance"] = 0
                    }
                    if (creditsStored == null) {
                        updates["credits"] = credits
                    }
                    if (debitsStored == null) {
                        updates["debits"] = debits
                    }
                    if (availableStored == null) {
                        updates["available"] = available
                    }
                    userRef.set(updates, SetOptions.merge())
                        .addOnSuccessListener { onComplete(true, null) }
                        .addOnFailureListener { ex -> onComplete(false, ex) }
                }
            }
            .addOnFailureListener { ex -> onComplete(false, ex) }
    }

    fun updateUserProfile(
        user: UserProfile,
        onComplete: (Boolean, Exception?) -> Unit = { _, _ -> }
    ) {
        val userRef = firestore.collection(USERS_COLLECTION).document(user.id)
        val payload = mutableMapOf<String, Any>(
            "name" to buildDisplayName(user),
            "email" to user.email
        )
        if (user.phone.isNotBlank()) {
            payload["phone"] = user.phone
        }
        if (user.photoUrl.isNotBlank()) {
            payload["photoUrl"] = user.photoUrl
        }
        userRef.set(payload, SetOptions.merge())
            .addOnSuccessListener { onComplete(true, null) }
            .addOnFailureListener { ex -> onComplete(false, ex) }
    }

    fun listenUserAccountProfile(
        userId: String,
        onUpdate: (UserAccountProfile) -> Unit,
        onError: (Exception) -> Unit = {}
    ): ListenerRegistration {
        val userRef = firestore.collection(USERS_COLLECTION).document(userId)
        return userRef.addSnapshotListener(EventListener { snapshot, error ->
            if (error != null) {
                onError(error)
                return@EventListener
            }
            if (snapshot == null || !snapshot.exists()) {
                onUpdate(UserAccountProfile())
                return@EventListener
            }
            onUpdate(mapUserAccountProfile(snapshot))
        })
    }

    fun listenAccountBalance(
        userId: String,
        onUpdate: (AccountBalance) -> Unit,
        onError: (Exception) -> Unit = {}
    ): ListenerRegistration {
        return firestore.collection(ACCOUNT_BALANCES_COLLECTION).document(userId)
            .addSnapshotListener(EventListener { snapshot, error ->
                if (error != null) {
                    onError(error)
                    return@EventListener
                }
                if (snapshot == null || !snapshot.exists()) {
                    onUpdate(AccountBalance())
                    return@EventListener
                }
                onUpdate(mapAccountBalance(snapshot))
            })
    }

    fun listenTransactionsForUser(
        userId: String,
        onUpdate: (List<UserTransaction>) -> Unit,
        onError: (Exception) -> Unit = {}
    ): ListenerRegistration {
        return firestore.collection(TRANSACTIONS_COLLECTION)
            .whereEqualTo("customerId", userId)
            .addSnapshotListener(EventListener { snapshot, error ->
                if (error != null) {
                    onError(error)
                    return@EventListener
                }
                val transactions = snapshot?.documents
                    ?.mapNotNull { mapTransaction(it) }
                    ?.sortedWith(com.example.philview_mobile.util.TRANSACTIONS_NEWEST_FIRST)
                    .orEmpty()
                onUpdate(transactions)
            })
    }

    /**
     * The customer's payment schedules, one per property (`paymentSchedules/`).
     *
     * **Android had no access to this collection at all until My Properties.** Balance reads
     * `accountBalances/{uid}` and `transactions/`, which answer "what do I owe PMDI?" and cannot
     * answer "how does this house stand?" -- a single aggregate moves when either property is paid.
     */
    /**
     * QA #22: the customer's own purchase steps, read-only. Scoped by `customerId`, which is what the
     * rules (authored in the web repo) allow a customer to query.
     */
    fun listenPurchaseProgressForUser(
        userId: String,
        onUpdate: (List<PurchaseProgress>) -> Unit,
        onError: (Exception) -> Unit = {}
    ): ListenerRegistration {
        return firestore.collection(PURCHASE_PROGRESS_COLLECTION)
            .whereEqualTo("customerId", userId)
            .addSnapshotListener(EventListener { snapshot, error ->
                if (error != null) {
                    onError(error)
                    return@EventListener
                }
                onUpdate(snapshot?.documents.orEmpty().newestFirstByRecord().map { parsePurchaseProgress(it.id, it.data) })
            })
    }

    fun listenPaymentSchedulesForUser(
        userId: String,
        onUpdate: (List<PaymentSchedule>) -> Unit,
        onError: (Exception) -> Unit = {}
    ): ListenerRegistration {
        return firestore.collection(PAYMENT_SCHEDULES_COLLECTION)
            .whereEqualTo("customerId", userId)
            .addSnapshotListener(EventListener { snapshot, error ->
                if (error != null) {
                    onError(error)
                    return@EventListener
                }
                onUpdate(snapshot?.documents.orEmpty().newestFirstByRecord().mapNotNull { mapPaymentSchedule(it) })
            })
    }

    private fun mapPaymentSchedule(doc: DocumentSnapshot): PaymentSchedule? {
        val data = doc.getData(ESTIMATE) ?: return null
        val propertyId = data["propertyId"] as? String ?: return null
        val rawPayments = data["payments"] as? List<*> ?: emptyList<Any>()
        val payments = rawPayments.mapNotNull { entry ->
            val row = entry as? Map<*, *> ?: return@mapNotNull null
            PaymentSchedulePayment(
                periodNumber = (parseNumber(row["periodNumber"]) ?: 0.0).toInt(),
                dueDate = when (val raw = row["dueDate"]) {
                    is com.google.firebase.Timestamp -> java.time.format.DateTimeFormatter.ISO_LOCAL_DATE
                        .format(raw.toDate().toInstant().atZone(java.time.ZoneId.systemDefault()).toLocalDate())
                    is String -> raw
                    else -> ""
                },
                totalPayment = parseNumber(row["totalPayment"]) ?: 0.0,
                status = row["status"] as? String ?: "pending",
                paidAmount = parseNumber(row["paidAmount"])
            )
        }
        return PaymentSchedule(
            id = doc.id,
            customerId = data["customerId"] as? String ?: "",
            propertyId = propertyId,
            propertyName = data["propertyName"] as? String ?: "",
            propertyType = data["propertyType"] as? String ?: "",
            totalPrice = parseNumber(data["totalPrice"]) ?: 0.0,
            downPayment = parseNumber(data["downPayment"]) ?: 0.0,
            monthlyAmortization = parseNumber(data["monthlyAmortization"]) ?: 0.0,
            interestRate = parseNumber(data["interestRate"]) ?: 0.0,
            termMonths = (parseNumber(data["termMonths"]) ?: 0.0).toInt(),
            totalAmountPayable = parseNumber(data["totalAmountPayable"]) ?: 0.0,
            payments = payments,
            createdAtMillis = (data["createdAt"] as? com.google.firebase.Timestamp)?.toDate()?.time ?: 0L
        )
    }

    fun listenQuotationsForUser(
        userId: String,
        onUpdate: (List<Quotation>) -> Unit,
        onError: (Exception) -> Unit = {}
    ): ListenerRegistration {
        return firestore.collection(QUOTATIONS_COLLECTION)
            .whereEqualTo("customerId", userId)
            .addSnapshotListener(EventListener { snapshot, error ->
                if (error != null) {
                    onError(error)
                    return@EventListener
                }
                // Newest first: every quotation is valid 30 days from issue, so the latest expiry is the latest issued.
                val quotations = snapshot?.documents?.mapNotNull { mapQuotation(it) }.orEmpty()
                    .sortedByDescending { it.validUntil }
                onUpdate(quotations)
            })
    }

    fun listenAppointmentsForUser(
        userId: String,
        onUpdate: (List<Appointment>) -> Unit,
        onError: (Exception) -> Unit = {}
    ): ListenerRegistration {
        val query = firestore.collection(APPOINTMENTS_COLLECTION).whereEqualTo("userId", userId)
        return query.addSnapshotListener(EventListener { snapshot, error ->
            if (error != null) {
                onError(error)
                return@EventListener
            }
            // Newest BOOKED first, never by the visit date (Bench, 2026-11-09).
            val appointments = snapshot?.documents.orEmpty().newestFirstByRecord().mapNotNull { mapAppointment(it) }
            onUpdate(appointments)
        })
    }

    fun createAppointment(appointment: Appointment) =
        firestore.collection(APPOINTMENTS_COLLECTION).add(buildAppointmentPayload(appointment))

    // ── Reply threads (team QA 2026-10-25, util/ReplyThreads.kt; web src/lib/replyThreads.ts) ──

    /** Every message under `{kind}/{id}/responses`, oldest first. An entry with no `author` is staff's. */
    fun listenThread(kind: ThreadKind, id: String, onUpdate: (List<ThreadMessage>) -> Unit): ListenerRegistration =
        firestore.collection(kind.collection).document(id).collection("responses")
            .addSnapshotListener(EventListener { snapshot, error ->
                if (error != null) {
                    android.util.Log.w("FirestoreRepository", "thread ${kind.collection}/$id failed", error)
                    return@EventListener
                }
                val messages = snapshot?.documents.orEmpty().map { doc ->
                    ThreadMessage(
                        id = doc.id,
                        message = doc.getString("message").orEmpty(),
                        fromCustomer = doc.getString("author") == "client",
                        authorName = doc.getString("authorName"),
                        createdAt = doc.getTimestamp("createdAt")?.toDate()?.time
                    )
                }.sortedBy { it.createdAt ?: Long.MAX_VALUE }
                onUpdate(messages)
            })

    /** Whose turn it is, the status and the last follow-up, live from the parent record. */
    fun listenThreadState(kind: ThreadKind, id: String, onUpdate: (ThreadState) -> Unit): ListenerRegistration =
        firestore.collection(kind.collection).document(id)
            .addSnapshotListener(EventListener { snapshot, error ->
                if (error != null || snapshot == null) return@EventListener
                onUpdate(
                    ThreadState(
                        nextReplyBy = snapshot.getString("nextReplyBy"),
                        status = snapshot.getString("status"),
                        followUpAt = snapshot.getTimestamp("followUpAt")?.toDate()?.time
                    )
                )
            })

    /**
     * The customer's reply: the message and the turn switch in ONE batch, which web's rules require
     * (they check the parent after the write). A reply to a Resolved inquiry reopens it.
     */
    fun sendCustomerReply(kind: ThreadKind, id: String, message: String, uid: String, name: String, reopen: Boolean): Task<Void> {
        val parent = firestore.collection(kind.collection).document(id)
        val batch = firestore.batch()
        batch.set(
            parent.collection("responses").document(),
            mapOf(
                "message" to message.trim().take(REPLY_MAX_LENGTH),
                "author" to "client",
                "authorUid" to uid,
                "authorName" to name,
                "createdAt" to FieldValue.serverTimestamp()
            )
        )
        val update = mutableMapOf<String, Any>(
            "nextReplyBy" to "staff",
            "lastReplyAt" to FieldValue.serverTimestamp(),
            "updatedAt" to FieldValue.serverTimestamp()
        )
        if (reopen) update["status"] = "In Progress"
        batch.update(parent, update)
        return batch.commit()
    }

    /** The once-a-day nudge on an open inquiry that waits on staff (web `inquiryOwnerFollowUp()`). */
    fun sendInquiryFollowUp(id: String) =
        firestore.collection(INQUIRIES_COLLECTION).document(id).update(
            mapOf("followUpAt" to FieldValue.serverTimestamp(), "updatedAt" to FieldValue.serverTimestamp())
        )

    fun cancelAppointment(appointmentId: String) =
        firestore.collection(APPOINTMENTS_COLLECTION).document(appointmentId).update(
            mapOf(
                "status" to "Cancelled",
                "cancelledAt" to FieldValue.serverTimestamp(),
                "updatedAt" to FieldValue.serverTimestamp()
            )
        )

    fun rescheduleAppointment(appointmentId: String, newDate: String, newTime: String) =
        firestore.collection(APPOINTMENTS_COLLECTION).document(appointmentId).update(
            mapOf(
                "date" to newDate,
                "time" to newTime,
                "status" to "Pending",
                "responseNote" to null,
                "updatedAt" to FieldValue.serverTimestamp()
            )
        )

    fun fetchAppointmentsForUser(
        userId: String,
        onResult: (List<Appointment>) -> Unit,
        onError: (Exception) -> Unit = {}
    ) {
        firestore.collection(APPOINTMENTS_COLLECTION).whereEqualTo("userId", userId).get()
            .addOnSuccessListener { snapshot -> onResult(snapshot.documents.mapNotNull { mapAppointment(it) }) }
            .addOnFailureListener { onError(it) }
    }

    fun listenProperties(
        onUpdate: (List<Property>) -> Unit,
        onError: (Exception) -> Unit = {}
    ): ListenerRegistration {
        return firestore.collection(PROPERTIES_COLLECTION)
            .addSnapshotListener(EventListener { snapshot, error ->
                if (error != null) {
                    onError(error)
                    return@EventListener
                }
                // Newest created-or-updated first, as web's fetchProperties() orders the catalogue.
                val properties = snapshot?.documents.orEmpty()
                    .newestFirst { doc ->
                        maxOf(parseTimestamp(doc.get("createdAt", ESTIMATE)) ?: 0L, parseTimestamp(doc.get("updatedAt", ESTIMATE)) ?: 0L)
                    }
                    .mapNotNull { mapProperty(it) }
                onUpdate(properties)
            })
    }

    /**
     * Live lots for the Site Plan tab.
     *
     * **Deliberately not scoped to a signed-in user, and deliberately not sorted in the query.**
     * `lots/` is `allow read: if true` because the site plan is marketing material -- a prospective
     * buyer must be able to see which parcels are free *before* creating an account -- so this
     * works signed out, exactly as web's `subscribeToLots()` does. Sorting happens in Kotlin via
     * `sortLots()`: the collection is 16 documents, and a `where(...) + orderBy(...)` would need a
     * composite index that exists only in the Firebase project, invisible to review and
     * unrecreatable from a clean checkout.
     */
    fun listenLots(
        onUpdate: (List<Lot>) -> Unit,
        onError: (Exception) -> Unit = {}
    ): ListenerRegistration {
        return firestore.collection(LOTS_COLLECTION)
            .addSnapshotListener(EventListener { snapshot, error ->
                if (error != null) {
                    onError(error)
                    return@EventListener
                }
                val lots = snapshot?.documents?.mapNotNull { mapLot(it) }.orEmpty()
                onUpdate(sortLots(lots))
            })
    }

    /**
     * One Firestore document to a [Lot].
     *
     * Every field is read defensively and independently: a lot with a malformed `areaSqm` still
     * draws and is still tappable, it simply shows an unknown area. The one field that is NOT
     * permissive is `status` -- `parseLotStatus()` sends anything unrecognised to
     * `NotAvailable`, because the safe failure is refusing to offer a parcel rather than offering
     * one that has already been sold.
     *
     * Firestore may return Long or Double. Blocks remain integers; area and rate retain decimals.
     */
    private fun mapLot(document: DocumentSnapshot): Lot? {
        val data = document.data ?: return null
        return Lot(
            id = document.id,
            block = (data["block"] as? Number)?.toInt(),
            number = (data["number"] as? String) ?: (data["number"] as? Number)?.toString() ?: "",
            areaSqm = positiveLotMeasure(data["areaSqm"]),
            status = parseLotStatus(data["status"]),
            pricePerSqm = positiveLotMeasure(data["pricePerSqm"]),
            propertyId = (data["propertyId"] as? String)?.takeIf { it.isNotBlank() },
            shape = decodeLotShape(data["shape"])
        )
    }

    fun listenInquiriesByUserId(
        userId: String,
        onUpdate: (List<Inquiry>) -> Unit,
        onError: (Exception) -> Unit = {}
    ): ListenerRegistration {
        val query = firestore.collection(INQUIRIES_COLLECTION).whereEqualTo("userId", userId)
        return listenInquiryQuery(query, onUpdate, onError)
    }

    // `listenInquiriesByEmail()` was removed here (Q35c). It had zero call sites since the initial
    // commit and was kept for a while as the record of a real gap: web's public contact form created
    // inquiries with no `userId`, so the person who sent one could never see it.
    //
    // **Do not reintroduce it.** That gap is now closed in the web repo the sound way — a signed-in
    // submitter's ID token is verified and `userId` recorded, so `listenInquiriesByUserId()` above
    // already returns those inquiries. An email-keyed query is not a weaker version of that fix, it
    // is an unsound one: `clientEmail` arrives as unvalidated request-body input on a public
    // endpoint, so it never encoded ownership, and password accounts in this project are not
    // email-verified, so matching it against `request.auth.token.email` would let anyone register an
    // unused address and read that person's messages. Anonymous inquiries have no owner and are
    // staff-only on purpose.

    fun createInquiry(inquiry: Inquiry) =
        firestore.collection(INQUIRIES_COLLECTION).add(buildInquiryPayload(inquiry))

    fun listenDocumentRequestsByUserId(
        userId: String,
        onUpdate: (List<DocumentRequest>) -> Unit,
        onError: (Exception) -> Unit = {}
    ): ListenerRegistration {
        val query = firestore.collection(DOCUMENT_REQUESTS_COLLECTION).whereEqualTo("customerId", userId)
        return query.addSnapshotListener(EventListener { snapshot, error ->
            if (error != null) {
                onError(error)
                return@EventListener
            }
            val requests = snapshot?.documents.orEmpty().newestFirstByRecord().mapNotNull { mapDocumentRequest(it) }
            onUpdate(requests)
        })
    }

    fun createDocumentRequest(request: DocumentRequest) =
        firestore.collection(DOCUMENT_REQUESTS_COLLECTION).add(buildDocumentRequestPayload(request))

    /**
     * The customer withdraws a still-`requested` request (web: `cancelDocumentRequest`). Exactly the
     * three keys `firestore.rules` lets a customer change; the rule refuses it once staff have acted.
     */
    fun cancelDocumentRequest(requestId: String): Task<Void> =
        firestore.collection(DOCUMENT_REQUESTS_COLLECTION).document(requestId).update(
            mapOf(
                "status" to "cancelled",
                "cancelledAt" to FieldValue.serverTimestamp(),
                "updatedAt" to FieldValue.serverTimestamp()
            )
        )

    fun listenInteriorRequestsByUserId(
        userId: String,
        onUpdate: (List<InteriorRequest>) -> Unit,
        onError: (Exception) -> Unit = {}
    ): ListenerRegistration {
        val query = firestore.collection(INTERIORS_COLLECTION).whereEqualTo("userId", userId)
        return query.addSnapshotListener(EventListener { snapshot, error ->
            if (error != null) {
                onError(error)
                return@EventListener
            }
            val requests = snapshot?.documents.orEmpty().newestFirstByRecord().mapNotNull { mapInteriorRequest(it) }
            onUpdate(requests)
        })
    }

    fun submitInteriorForReview(user: UserProfile, property: Property, summary: String): Task<Void> {
        val clientName = listOf(user.firstName, user.lastName)
            .filter { it.isNotBlank() }
            .joinToString(" ")
            .ifBlank { user.email }
        val docId = "${user.id}_${property.id}"
        return firestore.collection(INTERIORS_COLLECTION).document(docId).set(
            mapOf(
                "userId" to user.id,
                "propertyId" to property.id,
                "clientName" to clientName,
                "propertyName" to property.name,
                "details" to summary,
                "status" to "Pending",
                "createdAt" to FieldValue.serverTimestamp(),
                "updatedAt" to FieldValue.serverTimestamp()
            )
        )
    }

    fun listenNotificationsForUser(
        userId: String,
        onUpdate: (List<NotificationItem>) -> Unit,
        onError: (Exception) -> Unit = {}
    ): ListenerRegistration {
        val query = firestore.collection(NOTIFICATIONS_COLLECTION).whereEqualTo("uid", userId)
        return query.addSnapshotListener(EventListener { snapshot, error ->
            if (error != null) {
                onError(error)
                return@EventListener
            }
            // Newest first (mock defense 2026-10-21): an unsorted query returns document-id order,
            // which put new notices anywhere in the list.
            val newestFirst = snapshot?.documents.orEmpty()
                .sortedByDescending { (it.get("createdAt") as? Timestamp)?.toDate()?.time ?: 0L }
            val notifications = newestFirst.mapNotNull { doc ->
                val data = doc.data.orEmpty()
                NotificationItem(
                    id = doc.id,
                    type = data["type"] as? String ?: "general",
                    title = data["title"] as? String ?: "Notification",
                    message = data["message"] as? String ?: "",
                    timestamp = (data["createdAt"] as? Timestamp)?.toDate()?.time
                        ?.let { formatDisplayDateTime(it) } ?: "",
                    isRead = data["read"] as? Boolean ?: false
                )
            }
            onUpdate(notifications)
        })
    }

    fun updateNotificationRead(notificationId: String, isRead: Boolean) =
        firestore.collection(NOTIFICATIONS_COLLECTION).document(notificationId).set(
            mapOf("read" to isRead),
            SetOptions.merge()
        )

    fun deleteNotification(notificationId: String) =
        firestore.collection(NOTIFICATIONS_COLLECTION).document(notificationId).delete()

    /**
     * "Mark all read" on the Notifications screen (web: `markAllNotificationsRead`). Takes the ids
     * the screen's own listener already holds -- that listener reads every notification of the user,
     * unfiltered -- so no second query is needed. One batch per [NOTIFICATION_BATCH_SIZE] ids,
     * because Firestore caps a batch at 500 writes. Rules allow only the `read` key to change.
     */
    fun markNotificationsRead(notificationIds: List<String>): Task<Void> =
        commitNotificationBatches(notificationIds) { batch, ref -> batch.update(ref, "read", true) }

    /** Philip's "mark all my notifications as read": no listener of its own, so it reads the ids first. */
    fun markAllNotificationsRead(userId: String): Task<Void> =
        firestore.collection(NOTIFICATIONS_COLLECTION).whereEqualTo("uid", userId).get()
            .continueWithTask { read -> markNotificationsRead(read.result.documents.map { it.id }) }

    /** "Clear all" (web: `clearAllNotifications`). Rules let a user delete their own (B38). */
    fun deleteNotifications(notificationIds: List<String>): Task<Void> =
        commitNotificationBatches(notificationIds) { batch, ref -> batch.delete(ref) }

    private fun commitNotificationBatches(
        notificationIds: List<String>,
        write: (WriteBatch, DocumentReference) -> Unit
    ): Task<Void> {
        val collection = firestore.collection(NOTIFICATIONS_COLLECTION)
        val commits = notificationBatches(notificationIds).map { chunk ->
            val batch = firestore.batch()
            chunk.forEach { id -> write(batch, collection.document(id)) }
            batch.commit()
        }
        return Tasks.whenAll(commits)
    }

    /**
     * Records this device's FCM token so the server can push to it.
     *
     * Stored as a SUBCOLLECTION, not a field on the user document, and that is a rules decision
     * rather than a style one: `selfProfileUpdateAllowed()` in `firestore.rules` is a strict
     * `hasOnly([...])` allowlist, so a client writing `fcmTokens` onto its own user doc is
     * PERMISSION_DENIED. Widening that list to admit a token would loosen the same rule that
     * fences off `balance`/`transactions`, which is a poor trade for a push token. This mirrors
     * `users/{uid}/propertyLayouts/{propertyId}` — self-access only, nothing else touched.
     *
     * The document id is a SHA-256 of the token rather than the token itself: FCM tokens are long
     * and opaque, a `/` in one would be an illegal document id, and hashing makes re-registering
     * the same token an overwrite instead of a duplicate — the same determinism `interiors` uses.
     *
     * Returns the `Task` so the caller can observe failure; a token nothing can write is a feature
     * that silently never works.
     */
    fun saveFcmToken(userId: String, token: String): Task<Void> =
        firestore.collection(USERS_COLLECTION)
            .document(userId)
            .collection(FCM_TOKENS_COLLECTION)
            .document(fcmTokenDocId(token))
            .set(
                mapOf(
                    "token" to token,
                    "platform" to "android",
                    // ISO string, not `serverTimestamp()` -- the cross-platform shape rule. Web's
                    // readers are type-explicit and a Timestamp reads back as `undefined` there.
                    "updatedAt" to Instant.now().toString()
                ),
                SetOptions.merge()
            )

    /**
     * The customer's saved properties, `users/{uid}/wishlist/{propertyId}` (C33).
     *
     * Self-access only and deliberately not readable by staff -- a wishlist is private
     * browsing interest, not a business record. Rules are authored and deployed from the
     * **web** repo; this listener is `PERMISSION_DENIED` without them.
     */
    fun listenWishlist(
        userId: String,
        onUpdate: (List<WishlistEntry>) -> Unit,
        onError: (Exception) -> Unit = {}
    ): ListenerRegistration {
        return firestore.collection(USERS_COLLECTION)
            .document(userId)
            .collection(WISHLIST_COLLECTION)
            .addSnapshotListener(EventListener { snapshot, error ->
                if (error != null) {
                    onError(error)
                    return@EventListener
                }
                val entries = snapshot?.documents?.map { doc ->
                    val data = doc.data.orEmpty()
                    WishlistEntry(
                        // The doc id IS the property id, so it is the authority; the field is
                        // written too so a web reader need not depend on that convention.
                        propertyId = doc.id,
                        savedAt = data["savedAt"] as? String ?: ""
                    )
                }.orEmpty()
                onUpdate(entries)
            })
    }

    /**
     * Saves a property. The doc id is the property id, so saving twice overwrites
     * rather than duplicating -- the same determinism `interiors` and `fcmTokens` use.
     *
     * Returns the `Task` so the caller can observe failure. A discarded write is the
     * client half of B38, and B48/B51/B55 each found another one.
     */
    fun saveToWishlist(userId: String, propertyId: String): Task<Void> =
        firestore.collection(USERS_COLLECTION)
            .document(userId)
            .collection(WISHLIST_COLLECTION)
            .document(propertyId)
            .set(
                mapOf(
                    "propertyId" to propertyId,
                    // ISO string, not `serverTimestamp()` -- the cross-platform shape rule.
                    // Web's readers are type-explicit and a Timestamp reads back as undefined.
                    "savedAt" to Instant.now().toString()
                )
            )

    fun removeFromWishlist(userId: String, propertyId: String): Task<Void> =
        firestore.collection(USERS_COLLECTION)
            .document(userId)
            .collection(WISHLIST_COLLECTION)
            .document(propertyId)
            .delete()

    /**
     * The customer's saved PARCELS, `users/{uid}/savedLots/{lotId}` (web Q87 L12).
     *
     * Its own collection, never `wishlist`: a wishlist id is a property id on both platforms, and
     * `selectWishlistProperties()` reports an id it cannot find as "a saved property is no longer
     * listed". A lot id written there would show every customer that sentence. Self-access only;
     * the rule is authored and deployed from the **web** repo (live since 2026-10-10).
     */
    fun listenSavedLots(
        userId: String,
        onUpdate: (Set<String>) -> Unit,
        onError: (Exception) -> Unit = {}
    ): ListenerRegistration {
        return firestore.collection(USERS_COLLECTION)
            .document(userId)
            .collection(SAVED_LOTS_COLLECTION)
            .addSnapshotListener(EventListener { snapshot, error ->
                if (error != null) {
                    onError(error)
                    return@EventListener
                }
                // The doc id IS the lot id, as on web. Newest save first; the Set keeps that order.
                onUpdate(
                    snapshot?.documents.orEmpty()
                        .newestFirst { (it.get("savedAt") as? String)?.let(::parseTimestampString) }
                        .map { it.id }.toSet()
                )
            })
    }

    /** Saving twice overwrites. Returns the `Task` so the caller can observe failure (B38). */
    fun saveLot(userId: String, lotId: String): Task<Void> =
        firestore.collection(USERS_COLLECTION)
            .document(userId)
            .collection(SAVED_LOTS_COLLECTION)
            .document(lotId)
            // Same shape web writes: the id plus an ISO string, never a Timestamp.
            .set(mapOf("lotId" to lotId, "savedAt" to Instant.now().toString()))

    fun removeSavedLot(userId: String, lotId: String): Task<Void> =
        firestore.collection(USERS_COLLECTION)
            .document(userId)
            .collection(SAVED_LOTS_COLLECTION)
            .document(lotId)
            .delete()

    private fun chatHistoryRef(userId: String) =
        firestore.collection(USERS_COLLECTION)
            .document(userId)
            .collection(CHAT_SESSIONS_COLLECTION)
            .document(CHAT_SESSION_DOCUMENT)

    /**
     * QA #21: the customer's saved Philip conversation, the same document the website reads. A read
     * failure gives an empty history rather than an error: the chat must open either way.
     */
    suspend fun loadChatHistory(userId: String): List<StoredChatMessage> =
        suspendCancellableCoroutine { continuation ->
            chatHistoryRef(userId).get()
                .addOnSuccessListener { snapshot ->
                    if (continuation.isActive) {
                        continuation.resume(
                            pruneChatMessages(parseStoredChatMessages(snapshot.get("messages")), System.currentTimeMillis())
                        )
                    }
                }
                .addOnFailureListener {
                    if (continuation.isActive) continuation.resume(emptyList())
                }
        }

    /** Saves the conversation pruned to 90 days / 100 messages, and pushes the TTL 90 days out. */
    fun saveChatHistory(userId: String, messages: List<StoredChatMessage>): Task<Void> =
        chatHistoryRef(userId).set(chatSessionFields(messages, System.currentTimeMillis()))

    private fun chatSessionsRef(userId: String) =
        firestore.collection(USERS_COLLECTION).document(userId).collection(CHAT_SESSIONS_COLLECTION)

    private fun chatSessionFields(messages: List<StoredChatMessage>, nowMs: Long, title: String? = null): Map<String, Any> =
        chatHistoryFields(messages, nowMs) +
            (if (title != null) mapOf("title" to title) else emptyMap()) +
            mapOf(
                "updatedAt" to FieldValue.serverTimestamp(),
                "expiresAt" to Timestamp(java.util.Date(chatExpiryMs(nowMs)))
            )

    private suspend fun <T> Task<T>.awaitResult(): T =
        suspendCancellableCoroutine<Result<T>> { continuation ->
            addOnSuccessListener { if (continuation.isActive) continuation.resume(Result.success(it)) }
            addOnFailureListener { if (continuation.isActive) continuation.resume(Result.failure(it)) }
        }.getOrThrow()

    /** Past conversations, newest first; empty ones (nothing left after the 90-day pruning) are skipped. */
    suspend fun listPastConversations(userId: String): List<PastConversation> {
        val snapshot = chatSessionsRef(userId).get().awaitResult()
        val now = System.currentTimeMillis()
        return snapshot.documents
            .filter { it.id != CURRENT_CHAT_SESSION_ID }
            .mapNotNull { doc ->
                val messages = pruneChatMessages(parseStoredChatMessages(doc.get("messages")), now)
                if (!hasCustomerMessages(messages)) return@mapNotNull null
                val title = (doc.get("title") as? String)?.takeIf { it.isNotBlank() } ?: conversationTitle(messages)
                val updatedAtMs = doc.getTimestamp("updatedAt")?.toDate()?.time
                    ?: parseIsoMillis(messages.last().timestamp) ?: 0L
                PastConversation(id = doc.id, title = title, updatedAtMs = updatedAtMs)
            }
            .sortedByDescending { it.updatedAtMs }
            .take(PAST_CONVERSATIONS_MAX)
    }

    /**
     * "New conversation": keeps the active one as a past conversation (when the customer said
     * anything) and empties `current`, in one batch. The screen then shows a fresh greeting.
     */
    suspend fun startNewConversation(userId: String, currentMessages: List<StoredChatMessage>) {
        val now = System.currentTimeMillis()
        val batch = firestore.batch()
        if (hasCustomerMessages(currentMessages)) {
            batch.set(chatSessionsRef(userId).document(), chatSessionFields(currentMessages, now, conversationTitle(currentMessages)))
        }
        batch.delete(chatHistoryRef(userId))
        batch.commit().awaitResult()
    }

    /**
     * Sign-out (team QA 2026-11-01, QG-15): the active conversation becomes a past one, so the next
     * sign-in opens on a fresh greeting. Must run BEFORE `signOut()`: the rules allow only the owner.
     * Mirrors web's `archiveCurrentConversation()`.
     */
    suspend fun archiveCurrentConversation(userId: String) {
        val stored = loadChatHistory(userId)
        if (stored.isNotEmpty()) startNewConversation(userId, stored)
    }

    /**
     * Continues a past conversation: it becomes the active one on both platforms and the one it
     * replaces is kept as a past conversation, in one batch. Returns the reopened messages.
     */
    suspend fun openPastConversation(
        userId: String,
        conversationId: String,
        currentMessages: List<StoredChatMessage>
    ): List<StoredChatMessage> {
        require(conversationId != CURRENT_CHAT_SESSION_ID) { "That conversation is already open." }
        val pastRef = chatSessionsRef(userId).document(conversationId)
        val snapshot = pastRef.get().awaitResult()
        check(snapshot.exists()) { "That conversation is no longer saved." }
        val now = System.currentTimeMillis()
        val reopened = pruneChatMessages(parseStoredChatMessages(snapshot.get("messages")), now)

        val batch = firestore.batch()
        if (hasCustomerMessages(currentMessages)) {
            batch.set(chatSessionsRef(userId).document(), chatSessionFields(currentMessages, now, conversationTitle(currentMessages)))
        }
        batch.set(chatHistoryRef(userId), chatSessionFields(reopened, now))
        batch.delete(pastRef)
        batch.commit().awaitResult()
        return reopened
    }

    /** Deletes one past conversation on every platform. The active one is never deleted this way. */
    suspend fun deletePastConversation(userId: String, conversationId: String) {
        if (conversationId == CURRENT_CHAT_SESSION_ID) return
        chatSessionsRef(userId).document(conversationId).delete().awaitResult()
    }

    /** Drops this device's token, so a signed-out phone stops receiving another account's pushes. */
    fun deleteFcmToken(userId: String, token: String): Task<Void> =
        firestore.collection(USERS_COLLECTION)
            .document(userId)
            .collection(FCM_TOKENS_COLLECTION)
            .document(fcmTokenDocId(token))
            .delete()

    private fun fcmTokenDocId(token: String): String =
        MessageDigest.getInstance("SHA-256")
            .digest(token.toByteArray())
            .joinToString("") { "%02x".format(it) }

    fun listenFaqEntries(
        onUpdate: (List<FaqEntry>) -> Unit,
        onError: (Exception) -> Unit = {}
    ): ListenerRegistration {
        return firestore.collection(FAQS_COLLECTION)
            .addSnapshotListener(EventListener { snapshot, error ->
                if (error != null) {
                    onError(error)
                    return@EventListener
                }
                val entries = snapshot?.documents?.mapNotNull { doc ->
                    val data = doc.data.orEmpty()
                    val question = data["question"] as? String ?: return@mapNotNull null
                    val answer = data["answer"] as? String ?: return@mapNotNull null
                    FaqEntry(
                        id = doc.id,
                        category = data["category"] as? String ?: "General",
                        question = question,
                        answer = answer
                    )
                }.orEmpty()
                onUpdate(entries)
            })
    }

    /**
     * Terms / Privacy Policy, seeded from the web repo (`npm run seed:legal`). Public read, so this
     * works signed out — the sign-up screen opens it before an account exists. Emits null when the
     * document does not exist (e.g. not seeded yet), which the screen reports as "not available".
     */
    fun listenLegalDocument(
        documentId: String,
        onUpdate: (LegalDocument?) -> Unit,
        onError: (Exception) -> Unit = {}
    ): ListenerRegistration {
        return firestore.collection(LEGAL_DOCUMENTS_COLLECTION)
            .document(documentId)
            .addSnapshotListener(EventListener { snapshot, error ->
                if (error != null) {
                    onError(error)
                    return@EventListener
                }
                onUpdate(parseLegalDocument(documentId, snapshot?.data))
            })
    }

    /**
     * QA #20: the update gate's config, `appConfig/android`. Read the way [listenLegalDocument] is --
     * before sign-in, from a public-read document the web repo writes -- so a blocked build is stopped
     * at the door rather than after it has signed in.
     *
     * A listener rather than a one-shot `get()` so raising the minimum reaches an app that is already
     * open. `MetadataChanges.INCLUDE` is load-bearing: the first snapshot is usually the local cache,
     * and when the server then agrees with it only the metadata changes -- without INCLUDE that
     * server confirmation is never delivered. Each snapshot says whether only the cache answered;
     * `gateConfigAfter` (`util/AppVersionGate.kt`) lets the server alone move the gate. A missing
     * document reads as no config, and [onError] -- the rule not deployed yet, say -- is the caller's
     * cue to let the customer in.
     */
    fun listenAndroidAppConfig(
        onUpdate: (AndroidAppConfigRead) -> Unit,
        onError: (Exception) -> Unit = {}
    ): ListenerRegistration {
        return firestore.collection(APP_CONFIG_COLLECTION)
            .document(ANDROID_APP_CONFIG_DOCUMENT)
            .addSnapshotListener(MetadataChanges.INCLUDE, EventListener { snapshot, error ->
                if (error != null) {
                    onError(error)
                    return@EventListener
                }
                onUpdate(
                    AndroidAppConfigRead(
                        config = parseAndroidAppConfig(snapshot?.data),
                        // No metadata at all is treated as cached: it can then neither start nor
                        // lift a block.
                        isFromCache = snapshot?.metadata?.isFromCache ?: true
                    )
                )
            })
    }

    /**
     * The furniture catalog, live.
     *
     * ## This used to read TWO collections, and the second one is gone (Q60, 2026-09-15)
     *
     * B27 (2026-07-27) split the catalog across `furnitures` and a legacy singular `furniture`,
     * and everything downstream — this listener, [FurnitureCatalogReader], `mergeFurnitureCatalog`
     * — existed to paper over that split until the older documents were migrated.
     *
     * **The migration is finished, and it was confirmed by measurement rather than assumed:**
     * web's audit #14 (2026-09-14) listed the production database's top-level collections, which
     * only reports collections holding **at least one document**, and `furniture` was absent. So
     * the legacy read had been returning an empty list on every launch for some time.
     *
     * **Ordering still matters even though the collection is empty**, and this is the part to
     * remember if any of it is ever revived: web's `firestore.rules` still grants read on
     * `furniture/`, and it must stay there until installed builds carrying the old two-collection
     * read have rolled over. [FurnitureCatalogReader] tolerates one source failing — it keeps the
     * other's items — but it still **reports the error**, so pulling the rule first would show
     * every existing install a catalog warning for a collection that has nothing in it.
     * Remove the rule after an APK with this change has shipped, never before.
     */
    fun listenFurnitureItems(
        onUpdate: (List<FurnitureItem>) -> Unit,
        onError: (Exception) -> Unit = {}
    ): ListenerRegistration {
        return firestore.collection(FURNITURES_COLLECTION)
            .addSnapshotListener(EventListener { snapshot, error ->
                if (error != null) {
                    onError(error)
                    return@EventListener
                }
                onUpdate(
                    orderFurnitureCatalog(
                        snapshot?.documents?.mapNotNull { doc -> mapFurniture(doc) }.orEmpty()
                    )
                )
            })
    }

    /** The `furnitures` collection, read **once**. Consumed through [FurnitureCatalogReader]. */
    val primaryFurnitureCatalogSource: FurnitureCatalogSource =
        OneShotFurnitureCatalogSource(FURNITURES_COLLECTION)

    /**
     * A single one-shot collection read for the furniture catalog (B62).
     *
     * `get()` defaults to [com.google.firebase.firestore.Source.DEFAULT], which tries the **server**
     * and falls back to the local cache only when the server cannot be reached. That is the exact
     * opposite of `addSnapshotListener`, which serves the cache first and reaches the server after —
     * and it is why a caller that only ever reads one value must use this rather than taking the
     * first emission of the live listener. The offline fallback is deliberate: a customer with no
     * connection still gets whatever catalog the device already holds.
     *
     * Throws on failure, as [FurnitureCatalogSource] requires.
     */
    private class OneShotFurnitureCatalogSource(
        private val collection: String
    ) : FurnitureCatalogSource {
        override suspend fun fetch(): List<FurnitureItem> =
            suspendCancellableCoroutine { continuation ->
                firestore.collection(collection).get()
                    .addOnSuccessListener { snapshot ->
                        if (continuation.isActive) {
                            continuation.resume(
                                snapshot.documents.mapNotNull { doc -> mapFurniture(doc) }
                            )
                        }
                    }
                    .addOnFailureListener { error ->
                        if (continuation.isActive) continuation.resumeWithException(error)
                    }
            }
    }

    private fun listenInquiryQuery(
        query: Query,
        onUpdate: (List<Inquiry>) -> Unit,
        onError: (Exception) -> Unit
    ): ListenerRegistration {
        return query.addSnapshotListener(EventListener { snapshot, error ->
            if (error != null) {
                onError(error)
                return@EventListener
            }
            val inquiries = snapshot?.documents.orEmpty().newestFirstByRecord().mapNotNull { mapInquiry(it) }
            onUpdate(inquiries)
        })
    }

    private fun mapUserAccountProfile(snapshot: DocumentSnapshot): UserAccountProfile {
        val data = snapshot.data.orEmpty()
        val transactions = parseTransactions(data)
        val creditsStored = parseNumber(data["credits"])
        val debitsStored = parseNumber(data["debits"])
        val balance = parseNumber(data["balance"]) ?: 0.0
        val credits = creditsStored ?: transactions.filter { it.amount > 0 }.sumOf { it.amount }
        val debits = debitsStored ?: transactions.filter { it.amount < 0 }.sumOf { it.amount }
        val available = parseNumber(data["available"]) ?: (balance + credits + debits)
        return UserAccountProfile(
            balance = balance,
            credits = credits,
            debits = debits,
            available = available,
            transactions = transactions
        )
    }

    private fun mapProperty(doc: DocumentSnapshot): Property? {
        val data = doc.getData(ESTIMATE) ?: return null
        val coordinatesValue = data["coordinates"]
        val geoPoint = coordinatesValue as? GeoPoint
        val coordinates = coordinatesValue as? Map<*, *>
        val latitude = geoPoint?.latitude
            ?: parseNumber(coordinates?.get("lat"))
            ?: parseNumber(coordinates?.get("latitude"))
            ?: parseNumber(data["lat"])
            ?: parseNumber(data["latitude"])
            ?: 0.0
        val longitude = geoPoint?.longitude
            ?: parseNumber(coordinates?.get("lng"))
            ?: parseNumber(coordinates?.get("longitude"))
            ?: parseNumber(data["lng"])
            ?: parseNumber(data["longitude"])
            ?: 0.0
        val modelUrl = data["modelUrl"] as? String
        val glbUrl = data["glbUrl"] as? String
        val editorSpecUrl =
            (data["editorSpecUrl"] as? String)
                ?: (data["customizationSpecUrl"] as? String)
                ?: (data["interiorSpecUrl"] as? String)
                ?: (data["editorLayoutUrl"] as? String)
                ?: ""
        val glbValue = data["glb"]
        val modelValue = data["model"]
        val glbFallback = when (glbValue) {
            is String -> glbValue
            is Map<*, *> -> glbValue["url"] as? String ?: glbValue["downloadUrl"] as? String
            else -> null
        }
        val modelFallback = when (modelValue) {
            is String -> modelValue
            is Map<*, *> -> modelValue["url"] as? String ?: modelValue["downloadUrl"] as? String
            else -> null
        }

        val stories = (parseNumber(data["stories"])?.toInt() ?: 1).coerceAtLeast(1)
        val arModels = (data["arModels"] as? Map<*, *>)?.mapNotNull { (rawKey, rawValue) ->
            val key = rawKey as? String ?: return@mapNotNull null
            val model = when (rawValue) {
                is String -> PropertyArModel(url = rawValue)
                is Map<*, *> -> {
                    val url = rawValue["url"] as? String
                        ?: rawValue["downloadUrl"] as? String
                        ?: rawValue["link"] as? String
                    val label = rawValue["label"] as? String ?: ""
                    val scaleProfile =
                        parseArScaleProfile(rawValue["scaleProfile"])
                            ?: parseArScaleProfile(rawValue)
                    if (url.isNullOrBlank()) null
                    else PropertyArModel(
                        url = url,
                        label = label,
                        scaleProfile = scaleProfile,
                        // B82: optional; only for a floor file AR's whole view cannot align by
                        // its bounds. Absent on every property today.
                        wholeFrameOffset = parseWholeFrameOffset(rawValue["wholeFrameOffset"])
                    )
                }
                else -> null
            }
            model?.let { key to it }
        }?.toMap().orEmpty()

        val legacyArUrl =
            data["arModelUrl"] as? String
                ?: glbUrl
                ?: modelUrl
                ?: glbFallback
                ?: modelFallback
                ?: ""
        val resolvedWholeUrl = arModels["whole"]?.url?.takeIf { it.isNotBlank() }
        val resolvedArUrl = resolvedWholeUrl ?: legacyArUrl

        val embeddingList = (data["imageEmbedding"] as? List<*>)?.mapNotNull { item ->
            when (item) {
                is Number -> item.toDouble()
                is String -> item.toDoubleOrNull()
                else -> null
            }
        }.orEmpty()

        val propertyType = data["type"] as? String ?: ""
        val gallery = com.example.philview_mobile.util.propertyGalleryImages(
            propertyType, (data["images"] as? List<*>)?.mapNotNull { it as? String }.orEmpty())
        return Property(
            id = doc.id,
            name = data["name"] as? String ?: "Untitled",
            location = data["location"] as? String ?: "",
            latitude = latitude,
            longitude = longitude,
            price = parseNumber(data["price"]) ?: 0.0,
            type = propertyType,
            status = data["status"] as? String ?: "Available",
            imageUrl = com.example.philview_mobile.util.resolvePropertyImage(
                propertyType, data["image"] as? String ?: "", gallery),
            arModelUrl = resolvedArUrl,
            editorSpecUrl = editorSpecUrl,
            stories = stories,
            arModels = arModels,
            description = data["description"] as? String ?: "",
            features = (data["features"] as? List<*>)?.mapNotNull { it as? String }.orEmpty(),
            images = gallery,
            // Left null when absent rather than defaulted, so the detail screen can omit a row
            // it has no value for instead of asserting "0 bedrooms". `parseNumber` is reused
            // because these arrive as Long, Double *or* String depending on who wrote the doc --
            // the same mixed-type reality `parseTimestampString` exists for.
            bedrooms = parseNumber(data["bedrooms"])?.toInt(),
            bathrooms = parseNumber(data["bathrooms"])?.toInt(),
            floorArea = parseNumber(data["floorArea"]),
            lotArea = parseNumber(data["lotArea"]),
            priceBasis = data["priceBasis"] as? String,
            parkingSlots = parseNumber(data["parkingSlots"])?.toInt(),
            paymentScheme = data["paymentScheme"] as? String ?: "",
            // Web keeps only entries carrying a string `name` and drops the rest; matching that
            // exactly, so a malformed row cannot render as a blank line on one platform and
            // vanish on the other.
            nearbyPlaces = (data["nearbyPlaces"] as? List<*>)?.mapNotNull { item ->
                val place = item as? Map<*, *> ?: return@mapNotNull null
                val name = place["name"] as? String ?: return@mapNotNull null
                NearbyPlace(
                    name = name,
                    type = place["type"] as? String ?: "",
                    distance = place["distance"] as? String ?: ""
                )
            }.orEmpty(),
            imageEmbedding = embeddingList,
            imageEmbeddingModel = data["imageEmbeddingModel"] as? String ?: ""
        )
    }

    private fun mapAppointment(doc: DocumentSnapshot): Appointment? {
        val data = doc.getData(ESTIMATE) ?: return null
        val createdAt = parseTimestamp(data["createdAt"])
        val requestedAt = parseTimestamp(data["requestedAt"]) ?: createdAt
        return Appointment(
            id = doc.id,
            userId = data["userId"] as? String ?: "",
            clientName = data["clientName"] as? String ?: "",
            clientEmail = data["clientEmail"] as? String ?: "",
            propertyId = data["propertyId"] as? String ?: "",
            propertyName = data["propertyName"] as? String ?: "Consultation",
            date = data["date"] as? String ?: "",
            time = data["time"] as? String ?: "",
            status = data["status"] as? String ?: "Pending",
            type = data["type"] as? String ?: "Viewing",
            department = data["department"] as? String ?: "broker",
            notes = data["notes"] as? String,
            contact = data["contact"] as? String,
            responseNote = data["responseNote"] as? String,
            requestedAt = requestedAt,
            approvedAt = parseTimestamp(data["approvedAt"]),
            cancelledAt = parseTimestamp(data["cancelledAt"]),
            completedAt = parseTimestamp(data["completedAt"]),
            createdAt = createdAt,
            updatedAt = parseTimestamp(data["updatedAt"])
        )
    }

    private fun mapInquiry(doc: DocumentSnapshot): Inquiry? {
        val data = doc.getData(ESTIMATE) ?: return null
        return Inquiry(
            id = doc.id,
            userId = data["userId"] as? String,
            clientName = data["clientName"] as? String ?: "",
            clientEmail = data["clientEmail"] as? String ?: "",
            propertyId = data["propertyId"] as? String ?: "",
            propertyName = data["propertyName"] as? String ?: "General Inquiry",
            message = data["message"] as? String ?: "",
            status = data["status"] as? String ?: "New",
            date = data["date"] as? String ?: "",
            response = data["response"] as? String,
            department = data["department"] as? String,
            createdAt = parseTimestamp(data["createdAt"]),
            respondedAt = parseTimestamp(data["respondedAt"]),
            resolvedAt = parseTimestamp(data["resolvedAt"])
        )
    }

    private fun mapDocumentRequest(doc: DocumentSnapshot): DocumentRequest? {
        val data = doc.getData(ESTIMATE) ?: return null
        val customerId = data["customerId"] as? String ?: return null
        return DocumentRequest(
            id = doc.id,
            customerId = customerId,
            customerName = data["customerName"] as? String ?: "",
            customerEmail = data["customerEmail"] as? String ?: "",
            documentType = data["documentType"] as? String ?: "",
            notes = data["notes"] as? String,
            status = data["status"] as? String ?: "requested",
            staffNote = data["staffNote"] as? String,
            respondedBy = data["respondedBy"] as? String,
            respondedByName = data["respondedByName"] as? String,
            createdAt = parseTimestamp(data["createdAt"]),
            respondedAt = parseTimestamp(data["respondedAt"])
        )
    }

    private fun mapInteriorRequest(doc: DocumentSnapshot): InteriorRequest? {
        val data = doc.getData(ESTIMATE) ?: return null
        val userId = data["userId"] as? String ?: return null
        return InteriorRequest(
            id = doc.id,
            userId = userId,
            propertyId = data["propertyId"] as? String ?: "",
            clientName = data["clientName"] as? String ?: "",
            propertyName = data["propertyName"] as? String ?: "",
            details = data["details"] as? String ?: "",
            status = data["status"] as? String ?: "Pending",
            staffNote = data["staffNote"] as? String,
            respondedBy = data["respondedBy"] as? String,
            respondedByName = data["respondedByName"] as? String,
            createdAt = parseTimestamp(data["createdAt"]),
            updatedAt = parseTimestamp(data["updatedAt"]),
            respondedAt = parseTimestamp(data["respondedAt"])
        )
    }

    private fun mapFurniture(doc: DocumentSnapshot): FurnitureItem? {
        val data = doc.getData(ESTIMATE) ?: return null
        val category = (data["category"] as? String)?.trim().orEmpty().ifBlank { "general" }
        val explicitName = (data["name"] as? String)?.trim().orEmpty()
        val fallbackName = category.replaceFirstChar { it.uppercaseChar() }
        val modelUrl = parseModelUrl(data)
        val imageUrl = (data["imageUrl"] as? String)
            ?: (data["image"] as? String)
            ?: (data["thumbnail"] as? String)
            ?: ""
        val status = (data["status"] as? String)?.trim().orEmpty().ifBlank { "Available" }
        val createdAtRaw = data["createdAt"]
        val updatedAtRaw = data["updatedAt"]

        return FurnitureItem(
            id = doc.id,
            category = category,
            // Fall back to the category alone. This used to append `doc.id.take(4)`, which
            // rendered a raw Firestore document-ID fragment straight into the customer-facing
            // catalog (e.g. "Desk dZJ0" in the Unity editor). Two unnamed items in the same
            // category now read identically, which is the better trade: the real fix is to
            // give the `furnitures` docs a `name` field.
            name = explicitName.ifBlank { fallbackName },
            price = parseNumber(data["price"]) ?: 0.0,
            status = status,
            modelUrl = modelUrl,
            glbUrl = (data["glbUrl"] as? String) ?: modelUrl,
            imageUrl = imageUrl,
            scaleProfile = parseArScaleProfile(data["scaleProfile"]) ?: parseArScaleProfile(data["arScaleProfile"]),
            updatedAt = stringifyDateLike(updatedAtRaw),
            createdAt = stringifyDateLike(createdAtRaw)
        )
    }

    private fun parseModelUrl(data: Map<String, Any>): String {
        val modelUrl = data["modelUrl"] as? String
        val glbUrl = data["glbUrl"] as? String
        val modelRaw = data["model"]
        val glbRaw = data["glb"]

        val modelFallback = when (modelRaw) {
            is String -> modelRaw
            is Map<*, *> -> modelRaw["url"] as? String ?: modelRaw["downloadUrl"] as? String
            else -> null
        }
        val glbFallback = when (glbRaw) {
            is String -> glbRaw
            is Map<*, *> -> glbRaw["url"] as? String ?: glbRaw["downloadUrl"] as? String
            else -> null
        }

        return modelUrl
            ?: glbUrl
            ?: modelFallback
            ?: glbFallback
            ?: ""
    }

    private fun stringifyDateLike(value: Any?): String {
        return when (value) {
            null -> ""
            is String -> value
            is Timestamp -> value.toDate().toInstant().toString()
            is java.util.Date -> value.toInstant().toString()
            is Number -> value.toLong().toString()
            else -> value.toString()
        }
    }

    private fun parseArScaleProfile(raw: Any?): ArScaleProfile? {
        val map = raw as? Map<*, *> ?: return null
        val targetMeters = parseNumber(map["targetMeters"])?.toFloat() ?: return null
        val minMeters = parseNumber(map["minMeters"])?.toFloat() ?: return null
        val maxMeters = parseNumber(map["maxMeters"])?.toFloat() ?: return null
        return ArScaleProfile(
            targetMeters = targetMeters,
            minMeters = minMeters,
            maxMeters = maxMeters
        )
    }

    private fun buildAppointmentPayload(appointment: Appointment): Map<String, Any> {
        val payload = mutableMapOf<String, Any>(
            "userId" to appointment.userId,
            "clientName" to appointment.clientName,
            "clientEmail" to appointment.clientEmail,
            "propertyId" to appointment.propertyId,
            "propertyName" to appointment.propertyName,
            "date" to appointment.date,
            "time" to appointment.time,
            "status" to appointment.status,
            "type" to appointment.type,
            "department" to appointment.department,
            "requestedAt" to FieldValue.serverTimestamp(),
            "createdAt" to FieldValue.serverTimestamp(),
            "updatedAt" to FieldValue.serverTimestamp()
        )
        appointment.notes?.let { payload["notes"] = it }
        appointment.contact?.let { payload["contact"] = it }
        appointment.responseNote?.let { payload["responseNote"] = it }
        appointment.eventCategory?.let { payload["eventCategory"] = it }
        appointment.lotId?.let { payload["lotId"] = it }
        appointment.lotLabel?.let { payload["lotLabel"] = it }
        return payload
    }

    private fun buildInquiryPayload(inquiry: Inquiry): Map<String, Any> {
        val payload = mutableMapOf<String, Any>(
            "clientName" to inquiry.clientName,
            "clientEmail" to inquiry.clientEmail,
            "propertyId" to inquiry.propertyId,
            "propertyName" to inquiry.propertyName,
            "message" to inquiry.message,
            "date" to inquiry.date,
            "status" to inquiry.status,
            "createdAt" to FieldValue.serverTimestamp(),
            "updatedAt" to FieldValue.serverTimestamp()
        )
        inquiry.userId?.let { payload["userId"] = it }
        inquiry.response?.let { payload["response"] = it }
        inquiry.department?.let { payload["department"] = it }
        return payload
    }

    private fun buildDocumentRequestPayload(request: DocumentRequest): Map<String, Any> {
        val payload = mutableMapOf<String, Any>(
            "customerId" to request.customerId,
            "customerName" to request.customerName,
            "customerEmail" to request.customerEmail,
            "documentType" to request.documentType,
            "status" to "requested",
            "createdAt" to FieldValue.serverTimestamp(),
            "updatedAt" to FieldValue.serverTimestamp()
        )
        request.notes?.takeIf { it.isNotBlank() }?.let { payload["notes"] = it }
        return payload
    }

    private fun mapAccountBalance(snapshot: DocumentSnapshot): AccountBalance {
        val data = snapshot.data.orEmpty()
        return AccountBalance(
            customerId = data["customerId"] as? String ?: snapshot.id,
            propertyId = data["propertyId"] as? String ?: "",
            propertyName = data["propertyName"] as? String ?: "",
            totalContractPrice = parseNumber(data["totalContractPrice"]) ?: parseNumber(data["contractPrice"]) ?: 0.0,
            reservedAmount = parseNumber(data["reservedAmount"]) ?: parseNumber(data["reservation"]) ?: 0.0,
            totalPaid = parseNumber(data["totalPaid"]) ?: parseNumber(data["amountPaid"]) ?: 0.0,
            totalDue = parseNumber(data["totalDue"]) ?: parseNumber(data["balance"]) ?: 0.0,
            monthlyDue = parseNumber(data["monthlyDue"]) ?: parseNumber(data["monthlyAmortization"]) ?: 0.0,
            // Both writers (the website and its approval route) store a Timestamp. Read only as a
            // String, the date was always blank: "No upcoming payments" beside a real amount due.
            nextPaymentDate = when (val next = data["nextPaymentDate"] ?: data["nextDueDate"]) {
                is Timestamp -> formatDisplayDateMillis(next.toDate().time)
                is String -> next
                else -> ""
            },
            paymentScheduleId = data["paymentScheduleId"] as? String ?: "",
            status = data["status"] as? String ?: "active"
        )
    }

    private fun mapQuotation(doc: DocumentSnapshot): Quotation? {
        val data = doc.getData(ESTIMATE) ?: return null
        val customerId = data["customerId"] as? String ?: return null
        val propertyId = data["propertyId"] as? String ?: return null
        return Quotation(
            id = doc.id,
            customerId = customerId,
            customerName = data["customerName"] as? String ?: "",
            customerEmail = data["customerEmail"] as? String ?: "",
            propertyId = propertyId,
            propertyName = data["propertyName"] as? String ?: "",
            propertyType = data["propertyType"] as? String ?: "",
            totalPrice = parseNumber(data["totalPrice"]) ?: 0.0,
            downPaymentPercentage = parseNumber(data["downPaymentPercentage"]) ?: 0.0,
            downPayment = parseNumber(data["downPayment"]) ?: 0.0,
            loanAmount = parseNumber(data["loanAmount"]) ?: 0.0,
            interestRate = parseNumber(data["interestRate"]) ?: 0.0,
            termMonths = (parseNumber(data["termMonths"]) ?: 0.0).toInt(),
            estimatedMonthlyAmortization = parseNumber(data["estimatedMonthlyAmortization"]) ?: 0.0,
            estimatedTotalInterest = parseNumber(data["estimatedTotalInterest"]) ?: 0.0,
            estimatedTotalPayable = parseNumber(data["estimatedTotalPayable"]) ?: 0.0,
            notes = data["notes"] as? String ?: "",
            status = data["status"] as? String ?: "sent",
            validUntil = parseTimestamp(data["validUntil"]) ?: System.currentTimeMillis(),
            convertedToScheduleId = data["convertedToScheduleId"] as? String,
            createdBy = data["createdBy"] as? String ?: "",
            createdByName = data["createdByName"] as? String ?: "",
            respondedAt = parseTimestamp(data["respondedAt"])
        )
    }

    private fun mapTransaction(doc: DocumentSnapshot): UserTransaction? {
        val data = doc.getData(ESTIMATE) ?: return null
        val amount = parseNumber(data["amount"]) ?: return null
        val type = data["type"] as? String ?: if (amount >= 0) "credit" else "debit"
        val label = data["description"] as? String
            ?: data["label"] as? String
            ?: type.replaceFirstChar { it.uppercaseChar() }
        // B54: `recordedDate` first. It is the customer-facing payment date the accountant types
        // on the web form (`AccountantDashboard.tsx`), written as a "YYYY-MM-DD" string, and web
        // reads it with the same precedence (`financial.ts:345-348`). `createdAt` is when the row
        // was *entered*, which drifts from when the payment was actually made — reading it first
        // showed the customer the wrong date for every back-dated payment.
        val date = when (val raw = data["recordedDate"] ?: data["createdAt"] ?: data["date"]) {
            is com.google.firebase.Timestamp -> raw.toDate().let {
                java.time.format.DateTimeFormatter.ISO_LOCAL_DATE
                    .format(it.toInstant().atZone(java.time.ZoneId.systemDefault()).toLocalDate())
            }
            is String -> raw
            else -> ""
        }
        return UserTransaction(
            id = doc.id,
            label = label,
            amount = amount,
            date = date,
            type = type,
            referenceNumber = data["referenceNumber"] as? String ?: "",
            paymentMethod = data["paymentMethod"] as? String ?: "",
            status = data["status"] as? String ?: "completed",
            released = data["releasedAt"] != null,
            // Optional on the document by design -- a reservation taken before a schedule existed
            // has none. MyProperties surfaces those rather than dropping them.
            propertyId = data["propertyId"] as? String ?: "",
            propertyName = data["propertyName"] as? String ?: "",
            description = data["description"] as? String ?: "",
            enteredAtMs = parseTimestamp(data["createdAt"]) ?: parseTimestamp(data["processedAt"]) ?: 0L
        )
    }

    private fun parseTransactions(data: Map<String, Any?>): List<UserTransaction> {
        val raw = data["transactions"] as? List<*> ?: return emptyList()
        return raw.mapNotNull { item ->
            val map = item as? Map<*, *> ?: return@mapNotNull null
            val label = map["label"] as? String ?: return@mapNotNull null
            val amount = parseNumber(map["amount"]) ?: 0.0
            val date = map["date"] as? String ?: ""
            val type = map["type"] as? String
            UserTransaction(label = label, amount = amount, date = date, type = type ?: if (amount >= 0) "credit" else "debit")
        }
    }

    /** Reads a just-written `serverTimestamp()` as the local estimate rather than null, so a new row sorts on top. */
    private val ESTIMATE = DocumentSnapshot.ServerTimestampBehavior.ESTIMATE

    /** Newest created first, by web's `recordTime()` field order (util/NewestFirst.kt). */
    private fun List<DocumentSnapshot>.newestFirstByRecord() = newestFirst { recordTime(it.getData(ESTIMATE)) }

    private fun parseTimestamp(value: Any?): Long? {
        return when (value) {
            is Timestamp -> value.toDate().time
            is java.util.Date -> value.time
            is Long -> value
            is Double -> value.toLong()
            // One answer to "what does this timestamp string mean", shared with the catalog merge.
            is String -> parseTimestampString(value)
            else -> null
        }
    }

    private fun parseNumber(value: Any?): Double? {
        return when (value) {
            is Number -> value.toDouble()
            is String -> value.toDoubleOrNull()
            else -> null
        }
    }

    private fun buildDisplayName(user: UserProfile): String {
        val middle = user.middleInitial.trim().takeIf { it.isNotBlank() }?.let { "${it}." } ?: ""
        return listOf(user.firstName, middle, user.lastName).filter { it.isNotBlank() }.joinToString(" ")
    }
}
