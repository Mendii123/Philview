package com.example.philview_mobile.util

import java.io.File
import java.io.FileInputStream
import java.nio.ByteBuffer
import java.nio.ByteOrder

/**
 * Structural validation of a downloaded GLB (binary glTF) before anything tries to render it.
 *
 * **Why this is not a boolean.** Both callers report failures differently -- `ArViewerScreen` logs
 * on `PhilviewAr`, `ModelBinaryCache` on `PhilviewEditor` -- and a silent rejection is exactly the
 * kind of failure this project has repeatedly had to diagnose from the field. The reason travels
 * with the verdict so each caller can name it in its own voice, and so the reasons are assertable
 * in tests rather than only observable on a device.
 *
 * These rules were previously a private `looksLikeGlb()` inside `ArViewerScreen`. They were correct
 * but untestable there -- the no-ViewModel architecture leaves no seam inside a screen -- and, being
 * private, they protected only the AR path while `ModelBinaryCache` (the Unity and Filament editors)
 * cached whatever bytes arrived. Lifting them here follows `ArReplay.kt`, extracted from the same
 * screen for the same reason.
 *
 * This is a *cheap structural* check, not a parse: it reads the 12-byte header only. It catches the
 * failures that actually happen -- an HTML error page served with HTTP 200, a truncated transfer,
 * a wrong-version asset -- and deliberately does not attempt to validate chunk contents or geometry.
 */
sealed interface GlbCheck {
    data object Valid : GlbCheck
    data class Rejected(val reason: String) : GlbCheck
}

/** 100 MB, matching the cap the AR download path has always enforced. */
const val GLB_MAX_BYTES: Long = 100L * 1024L * 1024L

/** magic + version + total length, 4 bytes each, little-endian. */
private const val GLB_HEADER_BYTES = 12

/** "glTF" as a little-endian uint32. */
private const val GLB_MAGIC = 0x46546C67

/**
 * The rules, with no I/O so they can be tested directly.
 *
 * [header] is the leading bytes of the file (may be short, which is itself a rejection) and
 * [fileLength] the size on disk. Checks run in a fixed order and the tests pin it: a file that is
 * not a GLB at all must be rejected for its *magic*, not for a version parsed out of unrelated bytes.
 */
fun checkGlbHeader(
    header: ByteArray,
    fileLength: Long,
    maxBytes: Long = GLB_MAX_BYTES
): GlbCheck {
    if (fileLength < GLB_HEADER_BYTES) {
        return GlbCheck.Rejected("shorter than a GLB header ($fileLength bytes)")
    }
    if (fileLength > maxBytes) {
        return GlbCheck.Rejected("larger than the $maxBytes byte cap ($fileLength bytes)")
    }
    if (header.size < GLB_HEADER_BYTES) {
        return GlbCheck.Rejected("could only read ${header.size} header bytes")
    }

    val buffer = ByteBuffer.wrap(header, 0, GLB_HEADER_BYTES).order(ByteOrder.LITTLE_ENDIAN)
    val magic = buffer.int
    val version = buffer.int
    // The declared length is a uint32. Widening through the mask keeps a >2 GB claim positive;
    // read as a signed Int it would become negative and be rejected for the wrong reason.
    val declaredLength = buffer.int.toLong() and 0xFFFF_FFFFL

    if (magic != GLB_MAGIC) {
        return GlbCheck.Rejected(
            "bad magic 0x${magic.toUInt().toString(16)}, expected 0x${GLB_MAGIC.toUInt().toString(16)}"
        )
    }
    if (version < 2) {
        return GlbCheck.Rejected("glTF version $version, expected >= 2")
    }
    if (declaredLength <= 0L || declaredLength > fileLength) {
        return GlbCheck.Rejected("header declares $declaredLength bytes but file is $fileLength")
    }
    return GlbCheck.Valid
}

/**
 * Applies [checkGlbHeader] to a file on disk, reading at most the header.
 *
 * A missing or unreadable file is a rejection rather than a throw -- every caller is deciding
 * whether to keep a cache entry, and a thrown exception there would be indistinguishable from the
 * download failures they already handle.
 */
fun readGlbCheck(file: File, maxBytes: Long = GLB_MAX_BYTES): GlbCheck {
    val fileLength = file.length()
    val buffer = ByteArray(GLB_HEADER_BYTES)
    val read = runCatching {
        FileInputStream(file).use { stream -> stream.read(buffer) }
    }.getOrElse {
        return GlbCheck.Rejected("could not be read (${it.javaClass.simpleName})")
    }
    val header = if (read <= 0) ByteArray(0) else buffer.copyOf(read)
    return checkGlbHeader(header, fileLength, maxBytes)
}
