package com.example.philview_mobile.util

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File

class PasswordResetTest {

    @Test
    fun `an accepted request is reported as sent`() {
        assertEquals(PasswordReset.Step.Sent, PasswordReset.stepFor(200, null))
    }

    @Test
    fun `503 means the route has no mail key, so Firebase sends the email instead`() {
        assertEquals(PasswordReset.Step.UseFirebaseFallback, PasswordReset.stepFor(503, "Not configured"))
    }

    @Test
    fun `the route's own error text is shown when it sent one`() {
        assertEquals(
            PasswordReset.Step.Failed("Too many reset requests. Try again later."),
            PasswordReset.stepFor(429, "Too many reset requests. Try again later.")
        )
    }

    @Test
    fun `a failure without text still gets a message`() {
        assertEquals(PasswordReset.Step.Failed(PasswordReset.INVALID_EMAIL_MESSAGE), PasswordReset.stepFor(400, null))
        assertEquals(PasswordReset.Step.Failed(PasswordReset.FAILED_MESSAGE), PasswordReset.stepFor(502, "  "))
        assertEquals(PasswordReset.Step.Failed(PasswordReset.FAILED_MESSAGE), PasswordReset.stepFor(500, null))
    }

    @Test
    fun `an empty email asks for one before any request`() {
        assertEquals(PasswordReset.NEEDS_EMAIL_MESSAGE, PasswordReset.emailError("   "))
    }

    @Test
    fun `a malformed or oversized email is refused locally, as the route would`() {
        assertEquals(PasswordReset.INVALID_EMAIL_MESSAGE, PasswordReset.emailError("juan"))
        assertEquals(PasswordReset.INVALID_EMAIL_MESSAGE, PasswordReset.emailError("juan@example"))
        assertEquals(PasswordReset.INVALID_EMAIL_MESSAGE, PasswordReset.emailError("ju an@example.com"))
        assertEquals(PasswordReset.INVALID_EMAIL_MESSAGE, PasswordReset.emailError("a".repeat(250) + "@x.co"))
    }

    @Test
    fun `a normal email passes, and is sent trimmed and lower-cased like the route reads it`() {
        assertNull(PasswordReset.emailError("  Juan.Cruz@Example.com "))
        assertEquals("juan.cruz@example.com", PasswordReset.normalizeEmail("  Juan.Cruz@Example.com "))
    }

    @Test
    fun `the sent message never says whether the account exists`() {
        assertTrue(PasswordReset.SENT_MESSAGE.startsWith("If an account exists"))
    }

    @Test
    fun `the sign-in screen's Forgot Password button is wired (B94 -- it was an empty onClick)`() {
        val screen = listOf(
            "src/main/java/com/example/philview_mobile/ui/screens/AuthScreen.kt",
            "app/src/main/java/com/example/philview_mobile/ui/screens/AuthScreen.kt"
        ).map(::File).first { it.exists() }.readText()
        assertFalse(screen.contains("TextButton(onClick = { })"))
        assertTrue(screen.contains("/api/password-reset"))
        assertTrue(screen.contains("sendPasswordResetEmail"))
    }
}
