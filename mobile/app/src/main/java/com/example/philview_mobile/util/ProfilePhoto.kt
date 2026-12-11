package com.example.philview_mobile.util

import kotlin.math.max
import kotlin.math.roundToInt

/**
 * The rules for what may be uploaded as a profile photo.
 *
 * **This is the client half of a control that really lives in `storage.rules`.** Anyone holding a
 * valid ID token can call the Storage SDK directly and skip everything here, exactly as Android
 * signup could once skip the web password policy (D2). The server-side cap is the control; this
 * exists so the customer gets a sentence instead of a rules rejection, and so a phone photo is not
 * pushed over a mobile connection at full size.
 *
 * `MAX_PROFILE_PHOTO_BYTES` is duplicated in web's `src/lib/uploadLimits.ts` and in `storage.rules`.
 * There is **no build-time link** between the three — the tests on each side are the link, the same
 * arrangement `PasswordPolicy.kt` already lives with. Change one, change all three in one pass.
 */
const val MAX_PROFILE_PHOTO_BYTES: Long = 10L * 1024L * 1024L

/**
 * The longest edge kept after downscaling.
 *
 * An avatar is rendered at well under 200dp here, so anything beyond this is bytes the customer
 * pays for and nobody sees. Generous rather than tight because the same URL is the source for any
 * future larger rendering.
 */
const val PROFILE_PHOTO_MAX_EDGE_PX: Int = 1024

/** JPEG quality for the re-encode. 85 is the usual visual break-even for photographs. */
const val PROFILE_PHOTO_JPEG_QUALITY: Int = 85

const val PROFILE_PHOTO_TOO_LARGE_MESSAGE: String =
    "That image is too large. Please choose one up to 10MB."

const val PROFILE_PHOTO_NOT_AN_IMAGE_MESSAGE: String =
    "That file could not be read as an image. Please choose a photo."

/**
 * Returns `null` when a file of this size may be uploaded, otherwise the reason to show.
 *
 * Checked **before** the bytes are decoded, because decoding is where a hostile or simply enormous
 * file costs real memory — rejecting on the declared size first is the cheap gate.
 */
fun validateProfilePhotoSize(sizeBytes: Long): String? =
    if (sizeBytes > MAX_PROFILE_PHOTO_BYTES) PROFILE_PHOTO_TOO_LARGE_MESSAGE else null

/**
 * The dimensions to scale an image to so its longest edge is at most [maxEdgePx].
 *
 * Returns the input unchanged when it already fits — upscaling a small avatar would add bytes and
 * no detail. Both axes are floored at 1, because a very wide, very short image rounds its short
 * edge to zero and `Bitmap.createScaledBitmap` throws on a zero dimension.
 */
fun profilePhotoTargetSize(width: Int, height: Int, maxEdgePx: Int = PROFILE_PHOTO_MAX_EDGE_PX): Pair<Int, Int> {
    if (width <= 0 || height <= 0) return width to height
    val longestEdge = max(width, height)
    if (longestEdge <= maxEdgePx) return width to height
    val scale = maxEdgePx.toFloat() / longestEdge.toFloat()
    return (width * scale).roundToInt().coerceAtLeast(1) to (height * scale).roundToInt().coerceAtLeast(1)
}
