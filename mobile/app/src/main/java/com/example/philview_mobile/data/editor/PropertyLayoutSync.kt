package com.example.philview_mobile.data.editor

import com.example.philview_mobile.domain.editor.model.PropertyLayoutDocument
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.withTimeoutOrNull

/**
 * A single place a [PropertyLayoutDocument] can be read from or written to.
 *
 * Implementations MUST throw on failure. Returning `null` means "there is no saved layout here",
 * which is a completely different thing from "the read failed" — collapsing the two is B34.
 */
interface LayoutStore {
    suspend fun load(userId: String, propertyId: String): PropertyLayoutDocument?

    suspend fun save(userId: String, document: PropertyLayoutDocument)
}

/**
 * Thrown when the layout was written to the device but could not be synced to the customer's
 * account. The message is customer-facing: callers surface `localizedMessage` directly, so it
 * must never carry raw Firestore text (see the B28 note in DEVELOPER_GUIDE.md).
 */
class LayoutCloudSaveException(
    override val cause: Throwable
) : Exception("Your layout is saved on this device, but syncing it to your account failed.")

/** What a layout save achieved. The customer is told which, never a success that did not happen. */
enum class LayoutSaveOutcome {
    /** On the device, and acknowledged by the server. */
    SYNCED,

    /**
     * On the device; the server had not acknowledged within the wait. Firestore holds the write in
     * its persistent cache and sends it itself when the network allows -- across an app restart too.
     */
    QUEUED,

    /** On the device only: no signed-in user, so there is no account to sync to. */
    DEVICE_ONLY
}

/**
 * How long a save waits for the server before it reports [LayoutSaveOutcome.QUEUED]. Bench,
 * 2026-09-28: "takes long to save". Firestore's write completes only on the server's
 * acknowledgement, so the Save spinner waited on the mobile network -- offline, for ever.
 */
const val CLOUD_ACK_TIMEOUT_MS = 5_000L

/**
 * Composes the local (device) and cloud (Firestore) layout stores.
 *
 * Local-first on read, write-both on save.
 */
class PropertyLayoutSync(
    private val local: LayoutStore,
    private val cloud: LayoutStore,
    private val cloudAckTimeoutMs: Long = CLOUD_ACK_TIMEOUT_MS
) {
    /**
     * Local-first. A `null` [EditorLoadResult.data] with a `null` [EditorLoadResult.error] is the
     * only thing that means "this customer has no saved layout"; any failure comes back as an
     * error so callers can refuse to open an empty editor over real work.
     */
    suspend fun load(
        userId: String,
        propertyId: String
    ): EditorLoadResult<PropertyLayoutDocument> {
        if (userId.isBlank() || propertyId.isBlank()) return EditorLoadResult()

        // The device copy is only a cache. If it is unreadable, treat it as a miss and let the
        // cloud answer — a bad cache must never hide a layout that really exists.
        val localLayout = try {
            local.load(userId, propertyId)
        } catch (cancellation: CancellationException) {
            throw cancellation
        } catch (_: Exception) {
            null
        }
        if (localLayout != null) return EditorLoadResult(data = localLayout)

        return try {
            EditorLoadResult(data = cloud.load(userId, propertyId))
        } catch (cancellation: CancellationException) {
            throw cancellation
        } catch (error: Exception) {
            EditorLoadResult(error = error)
        }
    }

    /**
     * Writes the device copy first so the customer's work survives a failed sync, then reports a
     * cloud failure by throwing [LayoutCloudSaveException] -- if it arrives within
     * [cloudAckTimeoutMs]. After that the write is left to Firestore's queue, and a later rejection
     * is logged by the cloud store rather than reported (the device copy still holds the layout).
     */
    suspend fun save(userId: String, document: PropertyLayoutDocument): LayoutSaveOutcome {
        local.save(userId, document)
        if (userId.isBlank() || document.propertyId.isBlank()) return LayoutSaveOutcome.DEVICE_ONLY

        val acknowledged = try {
            // Timing out cancels only the WAIT: Firestore's own write carries on in the background.
            withTimeoutOrNull(cloudAckTimeoutMs) { cloud.save(userId, document) }
        } catch (cancellation: CancellationException) {
            throw cancellation
        } catch (error: Exception) {
            throw LayoutCloudSaveException(error)
        }
        return if (acknowledged == null) LayoutSaveOutcome.QUEUED else LayoutSaveOutcome.SYNCED
    }
}
