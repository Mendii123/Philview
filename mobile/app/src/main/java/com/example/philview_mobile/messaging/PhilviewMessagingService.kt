package com.example.philview_mobile.messaging

import android.Manifest
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.util.Log
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import com.example.philview_mobile.MainActivity
import com.example.philview_mobile.R
import com.example.philview_mobile.data.FirebaseProvider
import com.example.philview_mobile.data.FirestoreRepository
import com.google.firebase.messaging.FirebaseMessagingService
import com.google.firebase.messaging.RemoteMessage
import java.util.concurrent.atomic.AtomicBoolean

internal const val PUSH_LOG_TAG = "PhilviewPush"

/** One channel for everything the customer receives. */
internal const val PHILVIEW_NOTIFICATION_CHANNEL_ID = "philview_updates"

/**
 * Receives pushes from `POST /api/notify-role`, which sends to the tokens recorded under
 * `users/{uid}/fcmTokens` at the same moment it writes the in-app `notifications` document.
 *
 * The two halves are deliberately independent: the Firestore document is the record the
 * Notifications screen and the Dashboard badge read, and the push is only the interruption. If the
 * push fails the customer still sees the notification in the app, which is why the server treats a
 * send failure as non-fatal.
 */
class PhilviewMessagingService : FirebaseMessagingService() {

    /**
     * Fires when FCM issues or rotates this device's token — including on a fresh install, so this
     * is not merely a refresh path.
     *
     * A token is only useful attached to an account, so an unauthenticated device records nothing;
     * `registerFcmToken()` runs again once someone signs in.
     */
    override fun onNewToken(token: String) {
        val userId = FirebaseProvider.auth.currentUser?.uid
        if (userId.isNullOrBlank()) {
            Log.i(PUSH_LOG_TAG, "new token before sign-in; recorded on next sign-in")
            return
        }
        FirestoreRepository.saveFcmToken(userId, token)
            // Observed, not discarded (B48/B51/B55). A token that silently fails to save is a
            // feature that never works and never says why -- and the rules allowlist makes that a
            // real possibility, not a theoretical one.
            .addOnSuccessListener { Log.i(PUSH_LOG_TAG, "token rotated and recorded") }
            .addOnFailureListener { ex ->
                Log.w(PUSH_LOG_TAG, "could not record rotated token: ${ex.javaClass.simpleName}")
            }
    }

    override fun onMessageReceived(message: RemoteMessage) {
        // The server sends a DATA-ONLY message on purpose. A `notification` payload is drawn by the
        // system only while the app is backgrounded, and is swallowed in the foreground -- so a
        // data-only message plus this handler is the one shape that behaves the same either way.
        val title = message.data["title"] ?: message.notification?.title ?: "Philview"
        val body = message.data["body"] ?: message.notification?.body.orEmpty()
        if (body.isBlank()) {
            Log.w(PUSH_LOG_TAG, "push with no body; nothing to show")
            return
        }
        showNotification(this, title, body)
    }
}

/**
 * Posts the notification, creating the channel first.
 *
 * Checks POST_NOTIFICATIONS before posting: from Android 13 the permission is real and a customer
 * who declined it would otherwise crash us with a SecurityException on `notify`.
 */
internal fun showNotification(context: Context, title: String, body: String) {
    ensureNotificationChannel(context)

    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU &&
        ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS) !=
        PackageManager.PERMISSION_GRANTED
    ) {
        Log.i(PUSH_LOG_TAG, "push arrived but notifications are not permitted; dropped")
        return
    }

    val intent = Intent(context, MainActivity::class.java).apply {
        flags = Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP
    }
    val pendingIntent = PendingIntent.getActivity(
        context,
        0,
        intent,
        PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
    )

    val notification = NotificationCompat.Builder(context, PHILVIEW_NOTIFICATION_CHANNEL_ID)
        .setSmallIcon(R.drawable.ic_stat_philview)
        .setContentTitle(title)
        .setContentText(body)
        // Long bodies ("Your appointment has been confirmed. Note: ...") are cut off in the collapsed
        // form; BigTextStyle lets the customer read the whole thing without opening the app.
        .setStyle(NotificationCompat.BigTextStyle().bigText(body))
        .setContentIntent(pendingIntent)
        .setAutoCancel(true)
        .setPriority(NotificationCompat.PRIORITY_DEFAULT)
        .build()

    // A distinct id per notification, so a second update does not overwrite the first unread one.
    val id = (System.currentTimeMillis() % Int.MAX_VALUE).toInt()
    runCatching { NotificationManagerCompat.from(context).notify(id, notification) }
        .onFailure { Log.w(PUSH_LOG_TAG, "notify failed: ${it.javaClass.simpleName}") }
}

internal fun ensureNotificationChannel(context: Context) {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
    val manager = context.getSystemService(NotificationManager::class.java) ?: return
    if (manager.getNotificationChannel(PHILVIEW_NOTIFICATION_CHANNEL_ID) != null) return
    manager.createNotificationChannel(
        NotificationChannel(
            PHILVIEW_NOTIFICATION_CHANNEL_ID,
            context.getString(R.string.philview_notification_channel_name),
            NotificationManager.IMPORTANCE_DEFAULT
        ).apply {
            description = context.getString(R.string.philview_notification_channel_description)
        }
    )
}

/**
 * How long sign-out waits for the token cleanup before going ahead without it.
 *
 * The bound is required, not defensive. Firestore's `delete()` Task completes when the write
 * reaches the **server**, so on a device with no connectivity it simply never completes — and
 * gating sign-out on it would mean a customer with no signal could not log out at all. Logging
 * out is the primary action and must always succeed; dropping the token is best-effort.
 */
private const val TOKEN_CLEANUP_TIMEOUT_MS = 3_000L

/**
 * Drops this device's token from [userId]'s `fcmTokens` before the caller signs out, then invokes
 * [onComplete] exactly once — on success, on failure, or on timeout.
 *
 * **The ordering is the whole point (B66).** `users/{uid}/fcmTokens` is self-access only, so the
 * delete has to be issued while that account is still signed in; `signOut()` first, or even
 * alongside, and the write is rejected. So the sign-out is handed in as a callback rather than
 * left to the caller to sequence.
 *
 * **And [onComplete] must run even when the cleanup fails**, or a failure to tidy up a push token
 * becomes a failure to log out — a far worse outcome than the leak it is fixing. Everything here
 * is best-effort and logged; nothing here can block the customer.
 *
 * Left undone deliberately: `FirebaseMessaging.deleteToken()` would invalidate the token at
 * Google's end as a second line of defence, but it fails in exactly the same offline case as the
 * delete above, so it buys nothing where this is weakest and costs a fresh token on every sign-in.
 */
internal fun unregisterFcmToken(userId: String?, onComplete: () -> Unit) {
    if (userId.isNullOrBlank()) {
        onComplete()
        return
    }

    val finished = AtomicBoolean(false)
    fun finish(reason: String) {
        if (finished.compareAndSet(false, true)) {
            Log.i(PUSH_LOG_TAG, reason)
            onComplete()
        }
    }

    Handler(Looper.getMainLooper()).postDelayed(
        { finish("token cleanup timed out; signing out anyway") },
        TOKEN_CLEANUP_TIMEOUT_MS
    )

    FirebaseProvider.messaging.token
        .addOnSuccessListener { token ->
            if (token.isNullOrBlank()) {
                finish("no token to clear on sign-out")
                return@addOnSuccessListener
            }
            FirestoreRepository.deleteFcmToken(userId, token)
                .addOnSuccessListener { finish("token cleared on sign-out") }
                .addOnFailureListener { ex ->
                    finish("could not clear token on sign-out: ${ex.javaClass.simpleName}")
                }
        }
        .addOnFailureListener { ex ->
            finish("could not obtain a token to clear: ${ex.javaClass.simpleName}")
        }
}

/**
 * Records the current device token against the signed-in account.
 *
 * Called on every sign-in rather than only from [PhilviewMessagingService.onNewToken], because that
 * callback fires when the *token* changes, not when the *account* does — without this, signing in
 * on a device whose token was issued long ago would never be reachable by push.
 */
internal fun registerFcmToken(userId: String) {
    if (userId.isBlank()) return
    FirebaseProvider.messaging.token
        .addOnSuccessListener { token ->
            if (token.isNullOrBlank()) {
                Log.w(PUSH_LOG_TAG, "FCM returned a blank token")
                return@addOnSuccessListener
            }
            FirestoreRepository.saveFcmToken(userId, token)
                .addOnSuccessListener { Log.i(PUSH_LOG_TAG, "token recorded for this account") }
                .addOnFailureListener { ex ->
                    // The likeliest cause is a rules gap on `users/{uid}/fcmTokens`, which fails
                    // exactly here and nowhere visible to the customer. Named so logcat answers it.
                    Log.w(PUSH_LOG_TAG, "could not record token: ${ex.javaClass.simpleName}: ${ex.message}")
                }
        }
        .addOnFailureListener { ex ->
            Log.w(PUSH_LOG_TAG, "could not obtain an FCM token: ${ex.javaClass.simpleName}")
        }
}
