package com.example.philview_mobile.data.editor

import android.util.Log
import com.example.philview_mobile.data.FirebaseProvider
import com.example.philview_mobile.domain.editor.model.PropertyLayoutDocument
import com.google.firebase.firestore.DocumentReference
import com.google.firebase.firestore.FirebaseFirestore
import kotlin.coroutines.resume
import kotlin.coroutines.resumeWithException
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlinx.serialization.json.Json

/**
 * The cloud half of layout persistence: `users/{userId}/propertyLayouts/{propertyId}`.
 *
 * Every failure is both logged and rethrown. Before B33/B34 this layer resumed normally on
 * failure, so a `PERMISSION_DENIED` was indistinguishable from a successful save and from an
 * empty read — which is exactly how B27 stayed invisible for months.
 */
class FirestoreLayoutStore(
    private val firestore: FirebaseFirestore = FirebaseProvider.firestore
) : LayoutStore {
    private val json = Json { encodeDefaults = true; ignoreUnknownKeys = true }

    override suspend fun load(
        userId: String,
        propertyId: String
    ): PropertyLayoutDocument? = suspendCancellableCoroutine { continuation ->
        documentRef(userId, propertyId)
            .get()
            .addOnSuccessListener { doc ->
                if (!continuation.isActive) return@addOnSuccessListener
                val raw = doc?.getString("layoutJson")
                if (raw.isNullOrBlank()) {
                    continuation.resume(null)
                    return@addOnSuccessListener
                }
                try {
                    continuation.resume(
                        json.decodeFromString(PropertyLayoutDocument.serializer(), raw)
                    )
                } catch (error: Exception) {
                    Log.e(TAG, "stored layout for property=$propertyId could not be parsed", error)
                    continuation.resumeWithException(error)
                }
            }
            .addOnFailureListener { error ->
                if (!continuation.isActive) return@addOnFailureListener
                Log.e(TAG, "layout read failed for property=$propertyId", error)
                continuation.resumeWithException(error)
            }
    }

    override suspend fun save(
        userId: String,
        document: PropertyLayoutDocument
    ): Unit = suspendCancellableCoroutine { continuation ->
        val serialized = json.encodeToString(PropertyLayoutDocument.serializer(), document)
        documentRef(userId, document.propertyId)
            .set(firestoreLayoutFields(document, serialized))
            .addOnSuccessListener { if (continuation.isActive) continuation.resume(Unit) }
            .addOnFailureListener { error ->
                // Logged BEFORE the isActive check: once the save has stopped waiting (see
                // CLOUD_ACK_TIMEOUT_MS) a late rejection has no caller left, and this line is the
                // only record of it.
                Log.e(TAG, "layout save failed for property=${document.propertyId}", error)
                if (!continuation.isActive) return@addOnFailureListener
                continuation.resumeWithException(error)
            }
    }

    private fun documentRef(userId: String, propertyId: String): DocumentReference {
        return firestore.collection("users")
            .document(userId)
            .collection(LAYOUTS_COLLECTION)
            .document(propertyId)
    }

    private companion object {
        const val TAG = "PhilviewEditor"
        const val LAYOUTS_COLLECTION = "propertyLayouts"
    }
}

/**
 * The fields of a `propertyLayouts` document. Top-level so `LayoutFrameBoundaryTest` can pin them.
 *
 * B82: `placementFrame` is repeated OUTSIDE `layoutJson` so a Firestore rule can refuse a write
 * that does not carry it -- i.e. one from an older build, whose placements may be in B75's frame.
 * The copy inside `layoutJson` is the one the app reads; this one exists only for the rules gate.
 */
internal fun firestoreLayoutFields(document: PropertyLayoutDocument, layoutJson: String): Map<String, Any> =
    mapOf(
        "layoutJson" to layoutJson,
        "propertyId" to document.propertyId,
        "updatedAtEpochMs" to document.updatedAtEpochMs,
        "placementFrame" to document.placementFrame
    )
