package com.example.philview_mobile.data

import android.content.Context

object AppPreferences {
    private const val PREFS_NAME = "philview_prefs"
    private const val KEY_DARK_MODE = "dark_mode"
    private const val KEY_CUSTOMER_TUTORIAL_SEEN = "customer_tutorial_seen"
    private const val KEY_AR_CHECK_VERSION = "ar_check_version"
    private const val KEY_INTERIOR_POLICY_PREFIX = "interior_policy_"

    /**
     * Light is the default.
     *
     * This used to follow the system setting, which meant a customer whose
     * phone was in dark mode met a dark navy app on first launch — and property
     * photography, the app's main content, looks worst against it.
     *
     * Only the *default* changed: the key is still read first, so anyone who has
     * actually chosen dark in Profile keeps it across launches and upgrades.
     */
    fun isDarkMode(context: Context): Boolean =
        context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            .getBoolean(KEY_DARK_MODE, false)

    fun setDarkMode(context: Context, enabled: Boolean) {
        context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            .edit()
            .putBoolean(KEY_DARK_MODE, enabled)
            .apply()
    }

    /**
     * QA #1: whether the customer tutorial has already been shown on THIS device (Bench: a per-device
     * flag, no Firestore change). Deliberately not per account, and not backed up -- the manifest's
     * `allowBackup="false"` means a reinstall shows it again, which suits a first-open tour.
     */
    fun isCustomerTutorialSeen(context: Context): Boolean =
        context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            .getBoolean(KEY_CUSTOMER_TUTORIAL_SEEN, false)

    fun setCustomerTutorialSeen(context: Context, seen: Boolean) {
        context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            .edit()
            .putBoolean(KEY_CUSTOMER_TUTORIAL_SEEN, seen)
            .apply()
    }

    /**
     * The interior policy wording (util/InteriorPolicy.kt fingerprint) this account last agreed to on this
     * device. shortcut: per device, not in Firestore; move it to users/{uid} if consent must follow the account.
     */
    fun agreedInteriorPolicy(context: Context, uid: String): String? =
        context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            .getString(KEY_INTERIOR_POLICY_PREFIX + uid, null)

    fun setAgreedInteriorPolicy(context: Context, uid: String, fingerprint: String) {
        context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            .edit()
            .putString(KEY_INTERIOR_POLICY_PREFIX + uid, fingerprint)
            .apply()
    }

    /** The versionCode the first-launch AR check last finished on; it runs again after each update. */
    fun arCheckVersion(context: Context): Long =
        context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            .getLong(KEY_AR_CHECK_VERSION, 0L)

    fun setArCheckVersion(context: Context, versionCode: Long) {
        context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            .edit()
            .putLong(KEY_AR_CHECK_VERSION, versionCode)
            .apply()
    }
}
