package com.example.philview_mobile.model

import com.example.philview_mobile.domain.editor.model.Vec3
import kotlinx.serialization.Serializable

@Serializable
data class UserProfile(
    val id: String,
    val firstName: String,
    val middleInitial: String = "",
    val lastName: String,
    val email: String,
    val phone: String = "",
    val photoUrl: String = ""
)

@Serializable
data class UserTransaction(
    val id: String = "",
    val label: String,
    val amount: Double,
    val date: String,
    val type: String = if (amount >= 0) "credit" else "debit",
    val referenceNumber: String = "",
    val paymentMethod: String = "",
    val status: String = "completed",
    val description: String = "",
    /**
     * Which property this payment was made against. Optional on the Firestore document, so it can
     * legitimately be blank -- a reservation taken before a payment schedule existed, or an older
     * record. MyProperties surfaces those rather than dropping them.
     */
    val propertyId: String = "",
    val propertyName: String = "",
    /** When the row was entered (`createdAt`, else `processedAt`); the list's primary order, newest first. */
    val enteredAtMs: Long = 0L,
    /** The house was unlinked for non-payment (web `releasedAt`, team QA 2026-10-26): history, no longer a hold. */
    val released: Boolean = false
)

/** One amortised period inside a [PaymentSchedule]. Mirrors web's `PaymentSchedulePaymentRecord`. */
data class PaymentSchedulePayment(
    val periodNumber: Int = 0,
    val dueDate: String = "",
    val totalPayment: Double = 0.0,
    val status: String = "pending",
    val paidAmount: Double? = null
)

/**
 * A customer's payment schedule for ONE property (`paymentSchedules/`).
 *
 * **Android had no access to this collection at all before My Properties** -- the Balance screen
 * reads `accountBalances/{uid}` and `transactions/`, which together answer "what do I owe PMDI?"
 * and cannot answer "how does this house stand?". The schedule is also what makes ownership
 * derivable: an accountant creates one at purchase, so its existence IS the record of the sale.
 */
data class PaymentSchedule(
    val id: String = "",
    val customerId: String = "",
    val propertyId: String = "",
    val propertyName: String = "",
    val propertyType: String = "",
    val totalPrice: Double = 0.0,
    val downPayment: Double = 0.0,
    val monthlyAmortization: Double = 0.0,
    val interestRate: Double = 0.0,
    val termMonths: Int = 0,
    val totalAmountPayable: Double = 0.0,
    val payments: List<PaymentSchedulePayment> = emptyList(),
    val createdAtMillis: Long = 0L
)

@Serializable
data class UserAccountProfile(
    val balance: Double = 0.0,
    val credits: Double = 0.0,
    val debits: Double = 0.0,
    val available: Double = 0.0,
    val transactions: List<UserTransaction> = emptyList()
)

@Serializable
data class AccountBalance(
    val customerId: String = "",
    val propertyId: String = "",
    val propertyName: String = "",
    val totalContractPrice: Double = 0.0,
    val reservedAmount: Double = 0.0,
    val totalPaid: Double = 0.0,
    val totalDue: Double = 0.0,
    val monthlyDue: Double = 0.0,
    val nextPaymentDate: String = "",
    val paymentScheduleId: String = "",
    val status: String = "active"
)

@Serializable
data class Quotation(
    val id: String = "",
    val customerId: String = "",
    val customerName: String = "",
    val customerEmail: String = "",
    val propertyId: String = "",
    val propertyName: String = "",
    val propertyType: String = "",
    val totalPrice: Double = 0.0,
    val downPaymentPercentage: Double = 0.0,
    val downPayment: Double = 0.0,
    val loanAmount: Double = 0.0,
    val interestRate: Double = 0.0,
    val termMonths: Int = 0,
    val estimatedMonthlyAmortization: Double = 0.0,
    val estimatedTotalInterest: Double = 0.0,
    val estimatedTotalPayable: Double = 0.0,
    val notes: String = "",
    val status: String = "sent",
    val validUntil: Long = 0L,
    val convertedToScheduleId: String? = null,
    val createdBy: String = "",
    val createdByName: String = "",
    val respondedAt: Long? = null
)

@Serializable
data class DocumentRequest(
    val id: String = "",
    val customerId: String = "",
    val customerName: String = "",
    val customerEmail: String = "",
    val documentType: String = "",
    val notes: String? = null,
    val status: String = "requested",
    val staffNote: String? = null,
    val respondedBy: String? = null,
    val respondedByName: String? = null,
    val createdAt: Long? = null,
    val respondedAt: Long? = null
)

@Serializable
data class InteriorRequest(
    val id: String = "",
    val userId: String = "",
    val propertyId: String = "",
    val clientName: String = "",
    val propertyName: String = "",
    val details: String = "",
    val status: String = "Pending", // Pending | Approved | Rejected
    val staffNote: String? = null,
    val respondedBy: String? = null,
    val respondedByName: String? = null,
    val createdAt: Long? = null,
    val updatedAt: Long? = null,
    val respondedAt: Long? = null
)

val DOCUMENT_REQUEST_TYPES = listOf(
    "Contract to Sell",
    "Deed of Absolute Sale",
    "Statement of Account",
    "Official Receipt / Proof of Payment",
    "Certificate of Full Payment",
    "Other"
)

/**
 * One entry in a property's `nearbyPlaces` array.
 *
 * Mirrors web's shape verbatim -- `{ name, type, distance }` -- rather than flattening to a
 * display string. Web filters the array to objects carrying a string `name` and drops the rest,
 * so this reader does the same: a malformed entry is skipped, never rendered as a blank row.
 * `distance` is a string on purpose ("450 m", "1.2 km"); it is staff-authored copy, not a number
 * to compute with.
 */
@Serializable
data class NearbyPlace(
    val name: String,
    val type: String = "",
    val distance: String = ""
)

@Serializable
data class Property(
    val id: String,
    val name: String,
    val location: String,
    val latitude: Double = 0.0,
    val longitude: Double = 0.0,
    val price: Double,
    val type: String,
    val status: String,
    val imageUrl: String,
    val arModelUrl: String = "",
    val editorSpecUrl: String = "",
    val stories: Int = 1,
    val arModels: Map<String, PropertyArModel> = emptyMap(),
    val description: String = "",
    val features: List<String> = emptyList(),
    // Gallery photos beyond the primary `imageUrl` -- web's `images: string[]`. Almost always
    // empty today (B72): every real property in production has exactly one photo, because the
    // accountant's edit form never grew an upload field for this once the create form did.
    val images: List<String> = emptyList(),
    // The spec fields web's PropertyDetailPage renders. Nullable rather than defaulted to 0
    // on purpose: web renders each one only when it is present, and a defaulted 0 would
    // assert "this house has no bedrooms" for a record that simply never carried the field.
    // Same distinction the wishlist join draws between "none saved" and "we don't know".
    val bedrooms: Int? = null,
    val bathrooms: Int? = null,
    val floorArea: Double? = null,
    val lotArea: Double? = null,
    val priceBasis: String? = null,
    val parkingSlots: Int? = null,
    val paymentScheme: String = "",
    val nearbyPlaces: List<NearbyPlace> = emptyList(),
    val imageEmbedding: List<Double> = emptyList(),
    val imageEmbeddingModel: String = ""
)

/**
 * One saved property in `users/{uid}/wishlist/{propertyId}` (C33).
 *
 * The document id **is** the property id, so saving the same property twice is an
 * overwrite rather than a duplicate -- the determinism `interiors` and `fcmTokens`
 * already use here.
 *
 * It deliberately stores **no copy** of the property's name, price or photo. A
 * denormalised snapshot goes stale the moment staff edit the property, and serving
 * stale data that looks current is the failure this project has already paid for in
 * B69. The wishlist screen joins these ids against the live `properties` read instead.
 */
@Serializable
data class WishlistEntry(
    val propertyId: String,
    /** ISO-8601 string, per the cross-platform shape rule -- never `serverTimestamp()`. */
    val savedAt: String = ""
)

@Serializable
data class PropertyArModel(
    val url: String = "",
    val label: String = "",
    val scaleProfile: ArScaleProfile? = null,
    /**
     * B82: optional `arModels.floor_N.wholeFrameOffset {x,y,z}` -- the offset from this floor file's
     * frame to the whole-property file's, for a floor whose files the bounding-box rule cannot align
     * (Tierra Vista floor_1). Absent on every property today.
     */
    val wholeFrameOffset: Vec3? = null
)

@Serializable
data class ArScaleProfile(
    val targetMeters: Float = 1f,
    val minMeters: Float = 0.5f,
    val maxMeters: Float = 1.5f
)

@Serializable
data class Appointment(
    val id: String,
    val userId: String,
    val clientName: String,
    val clientEmail: String,
    val propertyId: String,
    val propertyName: String,
    val date: String,
    val time: String,
    val status: String,
    val type: String,
    val department: String = "broker",
    val notes: String? = null,
    val contact: String? = null,
    val responseNote: String? = null,
    /** QC-14: what a Venues & Events booking is for (`util/EventCategory.kt`); null otherwise. */
    val eventCategory: String? = null,
    val requestedAt: Long? = null,
    val approvedAt: Long? = null,
    val cancelledAt: Long? = null,
    val completedAt: Long? = null,
    val createdAt: Long? = null,
    val updatedAt: Long? = null,
    /** A bare estate parcel's booking (web writes the same pair; `propertyId` stays "n/a"). */
    val lotId: String? = null,
    val lotLabel: String? = null
)

@Serializable
data class Inquiry(
    val id: String,
    val userId: String? = null,
    val clientName: String,
    val clientEmail: String,
    val propertyId: String,
    val propertyName: String,
    val message: String,
    val status: String,
    val date: String,
    val response: String? = null,
    val department: String? = null,
    // Mock defense M10: when it was asked, last answered, and resolved (web stamps all three).
    val createdAt: Long? = null,
    val respondedAt: Long? = null,
    val resolvedAt: Long? = null
)

@Serializable
data class NotificationItem(
    val id: String,
    val type: String,
    val title: String,
    val message: String,
    val timestamp: String,
    val isRead: Boolean
)

@Serializable
data class FaqEntry(
    val id: String,
    val category: String,
    val question: String,
    val answer: String
)

/** One section of a legal document from Firestore `legalDocuments/{id}` (seeded from the web repo). */
@Serializable
data class LegalSection(
    val id: String,
    val heading: String,
    val paragraphs: List<String>,
    val items: List<String>
)

/** Terms and Conditions or Privacy Policy. Content is owned by the web repo's legalDocuments.json. */
@Serializable
data class LegalDocument(
    val id: String,
    val title: String,
    val version: String,
    val lastUpdated: String,
    val status: String,
    val sections: List<LegalSection>
) {
    val isDraft: Boolean get() = status == "draft"
}

@Serializable
data class FaqItem(
    val question: String,
    val answer: String
)

@Serializable
data class FaqCategory(
    val id: String,
    val name: String,
    val questions: List<FaqItem>
)

@Serializable
enum class ChatSender {
    User,
    Bot
}

@Serializable
data class ChatMessage(
    val id: Int,
    val sender: ChatSender,
    val text: String,
    val options: List<String> = emptyList(),
    /** QA #19: not from the language model (see `util/PhilipBasicMode.kt`); the bubble says so. */
    val degraded: Boolean = false,
    /** QA #21: when it was said, so the shared history can keep 90 days (see `util/ChatRetention.kt`). */
    val timestamp: Long = System.currentTimeMillis(),
    /**
     * Team QA 2026-10-28: image search in the chat (`util/ImageSearchChat.kt`). The photo the
     * customer attached, shown in their bubble; not saved to the shared history.
     */
    val imageUri: String? = null,
    /** An image-search match the bot offers with a "View ..." button. */
    val linkPropertyId: String? = null,
    val linkPropertyName: String? = null,
    /** An image search with no close match offers "Browse all properties". */
    val browseAll: Boolean = false,
    /** UI-only elapsed-time origin. Full replies are saved once; history never replays. */
    val revealStartedAt: Long? = null
)

@Serializable
data class FurnitureItem(
    val id: String,
    val category: String,
    val name: String,
    val price: Double = 0.0,
    val status: String = "Available",
    val modelUrl: String = "",
    val glbUrl: String = "",
    val imageUrl: String = "",
    val scaleProfile: ArScaleProfile? = null,
    val updatedAt: String = "",
    val createdAt: String = ""
)

@Serializable
data class AppointmentPrefill(
    val propertyId: String? = null,
    val propertyQuery: String? = null,
    val date: String? = null,
    val time: String? = null,
    val type: String? = null,
    val notes: String? = null,
    val contact: String? = null,
    val autoSubmit: Boolean = false,
    val openForm: Boolean = true,
    val reset: Boolean = false
)

@Serializable
data class PropertyIntent(
    val propertyId: String? = null,
    val query: String? = null,
    val openAr: Boolean = false,
    val openSchedule: Boolean = false,
    val reset: Boolean = false,
    /** Philip's "show me the site plan": open on the Map tab. */
    val openMap: Boolean = false,
    /** A named listing from Philip opens the same detail page as a card tap. */
    val openDetails: Boolean = false,
    val searchQuery: String? = null,
    val filterType: String? = null,
    val filterStatus: String? = null
)

/**
 * A parcel in Malolos Heights Estate, behind the Properties screen's Site Plan tab.
 *
 * **A lot is not a Property, and merging the two would be a real defect.** `properties/` holds 8
 * records -- *Villa Hasen*, *Zulueta*, *Tierra Vista* -- which are **house designs**, each with a
 * single point coordinate and its own status. The estate has 17 blocks containing hundreds of
 * parcels. One design can be built on many parcels, so selling a design must never mark a parcel
 * sold. Different cardinality, different lifecycle, separate collection.
 *
 * Amenity land -- the three parks, the clubhouse, the road lots -- is **not** modelled as
 * `NotAvailable`. It simply has no document, and the map treats anything without one as plain plan
 * artwork. Seeding hundreds of documents to express "not clickable" when absence already expresses
 * it for free would be the wrong trade.
 *
 * Mirrors web's `Lot` in `src/lib/lots.ts`; the Firestore documents are literally the same ones.
 */
data class Lot(
    val id: String,
    /** Circled block number on the plan, 5..21. All 16 seeded lots carry one as of 2026-09-13
     *  (blocks 8, 14, 15, 16, 19). Still nullable on purpose: only block 8's column was legible on
     *  the supplied plan, the other 11 came from PMDI by hand, and a lot added later may again
     *  arrive without one. Inventing a block is worse than null. */
    val block: Int? = null,
    /** String, not Int: the plan really does carry 12-A .. 12-K. */
    val number: String = "",
    val areaSqm: Double? = null,
    val status: LotStatus = LotStatus.NotAvailable,
    val pricePerSqm: Double? = null,
    /** Optional link to a `properties/` doc -- the house design offered on this parcel. */
    val propertyId: String? = null,
    val shape: LotShape = LotShape(emptyList())
) {
    /** Word form of the status, for the badge and for TalkBack. Colour is never the only signal. */
    val label: String get() = status.label

    /** A polygon needs three points; fewer is bad data the view counts and reports rather than
     *  dropping in silence (the rule `planArReplay()`/B35 already established for AR). */
    val isRenderable: Boolean get() = shape.points.size >= 3
}

/** A normalised point on the plan image: both components run 0..1, never pixels. Lives in `model`
 *  rather than beside the geometry functions so `util` depends on `model` and never the reverse. */
data class LotPoint(val x: Float, val y: Float)

/** The polygon, normalised 0..1 against the plan image. Stored flat in Firestore -- see
 *  `decodeLotShape()` in `util/LotGeometry.kt` for why. */
data class LotShape(val points: List<LotPoint>)

/**
 * Deliberately a different, lower-cased set from `Property.status` (`Available | Reserved | Sold`)
 * so the two are visibly distinct in code and cannot be passed to each other by accident.
 *
 * `NotAvailable` has no property equivalent: it covers a parcel that exists in this collection but
 * has been withdrawn from sale. It is also the safe landing place for an unrecognised status --
 * see `parseLotStatus()`.
 *
 * `wire` is the exact string stored in Firestore and shared with web. Do not rename it to match
 * the Kotlin constant.
 */
enum class LotStatus(val wire: String, val label: String) {
    Available("available", "Available"),
    Reserved("reserved", "Reserved"),
    Sold("sold", "Sold"),
    NotAvailable("not-available", "Not available")
}
