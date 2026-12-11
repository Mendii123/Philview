package com.example.philview_mobile.ui.unityeditor

import android.content.Context
import android.content.Intent
import com.example.philview_mobile.util.UNITY_PLAYER_NATIVE_LIBRARY
import com.example.philview_mobile.util.UnityAvailability
import com.example.philview_mobile.util.resolveUnityAvailability
import java.io.File

internal object UnityFurnitureEditorAvailability {

    /**
     * A4. Answers "can this device actually open the Unity editor?" rather than the weaker
     * "is the class on the classpath?", which passes on every ABI and let the launch proceed into
     * an `UnsatisfiedLinkError`. The decision itself lives in `util/` and is unit-tested; this
     * function only gathers the two facts it needs.
     */
    fun resolve(context: Context): UnityAvailability = resolveUnityAvailability(
        isPlayerActivityPresent = isPlayerActivityPresent(),
        hasUnityNativeLibrary = hasUnityNativeLibrary(context)
    )

    private fun isPlayerActivityPresent(): Boolean = runCatching {
        Class.forName(UnityFurnitureEditorContract.UNITY_PLAYER_ACTIVITY_CLASS)
    }.isSuccess

    /**
     * `nativeLibraryDir` is the directory the installer actually extracted this device's ABI into,
     * so this is a direct check of the file whose absence produces the crash — not an inference
     * from `Build.SUPPORTED_ABIS`.
     *
     * Any failure to inspect it is treated as **present**: this gate exists to turn a crash into a
     * message on non-ARM hardware, and it must never become a new way to refuse the editor to an
     * ARM device that would have run it fine. A false "available" costs the pre-existing behaviour;
     * a false "unavailable" would be a regression for every real customer.
     */
    private fun hasUnityNativeLibrary(context: Context): Boolean = runCatching {
        val dir = context.applicationInfo.nativeLibraryDir ?: return@runCatching true
        File(dir, UNITY_PLAYER_NATIVE_LIBRARY).exists()
    }.getOrDefault(true)

    fun buildUnityLaunchIntent(
        context: Context,
        sessionPayloadJson: String
    ): Intent? {
        if (!resolve(context).canOpenEditor) return null
        return Intent().apply {
            setClassName(context.packageName, UnityFurnitureEditorContract.UNITY_PLAYER_ACTIVITY_CLASS)
            putExtra(UnityFurnitureEditorContract.EXTRA_SESSION_PAYLOAD, sessionPayloadJson)
        }
    }
}
