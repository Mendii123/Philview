package com.example.philview_mobile.util

/**
 * Why the Unity furniture editor can or cannot be opened on *this install*, on *this device*.
 *
 * The two failures are kept apart on purpose, because their remedies are opposites and a merged
 * message sends the reader the wrong way (the same rule B64 established for placement exits):
 * [MODULE_MISSING] is fixed by re-exporting Unity and rebuilding, while [UNSUPPORTED_ABI] cannot be
 * fixed by rebuilding at all — the build is fine and the *device* is the thing that cannot run it.
 */
enum class UnityAvailability {
    /** The player Activity and its native library are both present. */
    AVAILABLE,

    /** The Unity player Activity class is not in this build at all — `unityLibrary` was not included. */
    MODULE_MISSING,

    /**
     * The Activity class is present but its native library is not, which is what a non-ARM device
     * looks like: `:unityLibrary`'s `abiFilters` are `armeabi-v7a`/`arm64-v8a`, and **only the `.so`
     * is filtered** — the Kotlin/Java classes ship on every ABI regardless.
     */
    UNSUPPORTED_ABI;

    val canOpenEditor: Boolean get() = this == AVAILABLE
}

/**
 * A4. The old gate asked only whether the player Activity class could be loaded, which on x86_64 is
 * **always true** — so the check passed, the Activity launched, and Unity then failed to load
 * `libmain.so`.
 *
 * The consequence worth remembering: this app already had a written, deliberate fallback for
 * "Unity is unavailable" — a message plus `canOpenFallback = true` — and **the gate could not see
 * the one failure that actually happens**, so that recovery path was unreachable in the exact case
 * it was written for. Widening the gate is what makes the existing defence work; no new UI was
 * needed.
 *
 * Kept as a pure function of two booleans so the decision is unit-testable without a `Context`,
 * an APK, or a non-ARM device to run it on.
 */
fun resolveUnityAvailability(
    isPlayerActivityPresent: Boolean,
    hasUnityNativeLibrary: Boolean
): UnityAvailability = when {
    !isPlayerActivityPresent -> UnityAvailability.MODULE_MISSING
    !hasUnityNativeLibrary -> UnityAvailability.UNSUPPORTED_ABI
    else -> UnityAvailability.AVAILABLE
}

/**
 * The library Unity's player loads first, and the one named in the crash this gate exists to
 * prevent (`UnsatisfiedLinkError: libmain.so not found`). Checking for the file that actually goes
 * missing beats inferring it from an ABI name: an emulator or device with ARM translation can
 * report a non-ARM primary ABI and still run the library perfectly well, and the file either
 * extracted or it did not.
 */
const val UNITY_PLAYER_NATIVE_LIBRARY = "libmain.so"
