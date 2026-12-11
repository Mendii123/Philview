package com.example.philview_mobile.util

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class ProfilePhotoTest {

    @Test
    fun `a photo at the cap is accepted`() {
        assertNull(validateProfilePhotoSize(MAX_PROFILE_PHOTO_BYTES))
    }

    @Test
    fun `one byte over the cap is rejected`() {
        assertEquals(PROFILE_PHOTO_TOO_LARGE_MESSAGE, validateProfilePhotoSize(MAX_PROFILE_PHOTO_BYTES + 1))
    }

    /**
     * Pins the number itself, not just the comparison. The same 10MB is written into web's
     * `src/lib/uploadLimits.ts` and into `storage.rules`, with no build-time link between them --
     * this assertion is one end of that link, exactly as `PasswordPolicyTest` is for the two
     * password strings.
     */
    @Test
    fun `the cap is ten megabytes and the message says so`() {
        assertEquals(10L * 1024L * 1024L, MAX_PROFILE_PHOTO_BYTES)
        assertEquals(true, PROFILE_PHOTO_TOO_LARGE_MESSAGE.contains("10MB"))
    }

    @Test
    fun `an image already within the limit is left alone`() {
        assertEquals(800 to 600, profilePhotoTargetSize(800, 600))
        assertEquals(1024 to 1024, profilePhotoTargetSize(1024, 1024))
    }

    @Test
    fun `a large landscape photo is scaled by its longest edge`() {
        assertEquals(1024 to 768, profilePhotoTargetSize(4032, 3024))
    }

    @Test
    fun `a large portrait photo is scaled by its longest edge`() {
        assertEquals(768 to 1024, profilePhotoTargetSize(3024, 4032))
    }

    /**
     * The failure this floor exists to prevent: a panorama's short edge rounds to zero, and
     * `Bitmap.createScaledBitmap` throws on a zero dimension -- so the upload would crash rather
     * than shrink.
     */
    @Test
    fun `an extreme aspect ratio never produces a zero dimension`() {
        val (width, height) = profilePhotoTargetSize(20000, 5)
        assertEquals(1024, width)
        assertEquals(1, height)
    }

    @Test
    fun `a degenerate size is returned unchanged rather than guessed at`() {
        assertEquals(0 to 0, profilePhotoTargetSize(0, 0))
        assertEquals(-1 to 10, profilePhotoTargetSize(-1, 10))
    }
}
