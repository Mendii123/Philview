package com.example.philview_mobile.util

import android.graphics.Bitmap
import android.graphics.Matrix
import androidx.exifinterface.media.ExifInterface
import java.io.InputStream

/**
 * Photo search v2 (2026-11-10). A phone stores a portrait photo as landscape pixels plus an EXIF
 * Orientation tag. `BitmapFactory` ignores the tag and `Bitmap.compress` drops it, so before this the
 * uploaded JPEG was sideways for good: the vision model saw the house lying on its side (project notes, Vision
 * Eval 2026-11-09: EXIF alone moved the old model's identified rate 0.22 -> 0.35).
 *
 * How to make the stored pixels upright: rotate clockwise by [rotateDegrees], THEN mirror left-right.
 */
data class ExifUpright(val rotateDegrees: Int, val mirror: Boolean)

/**
 * EXIF Orientation (1-8) -> [ExifUpright]; the same table as Pillow's `ImageOps.exif_transpose`.
 * A missing, normal or unknown value leaves the pixels as stored.
 */
fun exifUpright(orientation: Int): ExifUpright = when (orientation) {
    2 -> ExifUpright(0, true) // FLIP_HORIZONTAL
    3 -> ExifUpright(180, false) // ROTATE_180
    4 -> ExifUpright(180, true) // FLIP_VERTICAL
    5 -> ExifUpright(90, true) // TRANSPOSE
    6 -> ExifUpright(90, false) // ROTATE_90 (the usual portrait phone shot)
    7 -> ExifUpright(270, true) // TRANSVERSE
    8 -> ExifUpright(270, false) // ROTATE_270
    else -> ExifUpright(0, false)
}

/** The stream's EXIF Orientation, or NORMAL when it has none or cannot be read. */
fun readExifOrientation(input: InputStream): Int =
    runCatching { ExifInterface(input).getAttributeInt(ExifInterface.TAG_ORIENTATION, ExifInterface.ORIENTATION_NORMAL) }
        .getOrDefault(ExifInterface.ORIENTATION_NORMAL)

/** [bitmap] turned upright for [orientation]; the input is recycled when a new bitmap was made. */
fun uprightBitmap(bitmap: Bitmap, orientation: Int): Bitmap {
    val upright = exifUpright(orientation)
    if (upright.rotateDegrees == 0 && !upright.mirror) return bitmap
    val matrix = Matrix().apply {
        postRotate(upright.rotateDegrees.toFloat())
        if (upright.mirror) postScale(-1f, 1f)
    }
    val turned = Bitmap.createBitmap(bitmap, 0, 0, bitmap.width, bitmap.height, matrix, true)
    if (turned !== bitmap) bitmap.recycle()
    return turned
}
