package com.example.philview_mobile.util

import kotlinx.coroutines.runBlocking
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertTrue
import org.junit.Test

class CaptchaCheckTest {
    @Test
    fun `the tick is required while the widget is up, in web's words`() {
        assertEquals("Please complete the security check.", turnstileBlock(TurnstileStatus.READY, ""))
        assertEquals(
            "The security check is still loading. Please try again in a moment.",
            turnstileBlock(TurnstileStatus.LOADING, ""),
        )
    }

    @Test
    fun `only a ready widget with a nonblank token can continue`() {
        assertNull(turnstileBlock(TurnstileStatus.READY, "token"))
        assertNotNull(turnstileBlock(TurnstileStatus.LOADING, "token"))
        assertNotNull(turnstileBlock(TurnstileStatus.FAILED, ""))
        assertNotNull(turnstileBlock(TurnstileStatus.FAILED, "old-token"))
        assertNotNull(turnstileBlock(TurnstileStatus.READY, "  "))
    }

    @Test
    fun `a pass from the server lets the sign-in go on`() {
        assertTrue(captchaPasses("""{"success":true}"""))
    }

    @Test
    fun `an HTTP error cannot claim a successful verification`() {
        assertFalse(captchaPasses("""{"success":true}""", 500))
        assertFalse(captchaPasses("""{"success":true}""", 302))
    }

    @Test
    fun `a refused token stops the sign-in`() {
        assertFalse(captchaPasses("""{"success":false,"error":["timeout-or-duplicate"]}"""))
    }

    @Test
    fun `an answer without success stops the sign-in, as web treats it`() {
        assertFalse(captchaPasses("{}"))
    }

    @Test
    fun `no answer or an unreadable verification blocks authentication`() {
        assertFalse(captchaPasses(null))
        assertFalse(captchaPasses("<html>Bad gateway</html>"))
        assertFalse(captchaPasses("""{"success":"true"}"""))
    }

    @Test
    fun `no token never calls the server`() {
        assertFalse(runBlocking { captchaAllowsSignIn("https://invalid.invalid", "  ", "signin") })
    }
}
