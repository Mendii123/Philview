package com.example.philview_mobile.util

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import java.time.Instant

/** Mirrors web's `src/__tests__/emailVerification.test.ts` case for case (B92). */
class EmailVerificationTest {

    private val afterCutoff = EmailVerification.REQUIRED_SINCE_EPOCH_MS + 3_600_000L

    private fun requires(
        role: String? = "client",
        verified: Boolean = false,
        providers: List<String> = listOf("password"),
        created: Long? = afterCutoff
    ) = EmailVerification.requires(role, verified, providers, created)

    @Test
    fun `the cutoff constant is the same instant web uses`() {
        assertEquals(
            Instant.parse(EmailVerification.REQUIRED_SINCE_ISO).toEpochMilli(),
            EmailVerification.REQUIRED_SINCE_EPOCH_MS
        )
        assertEquals("2026-09-30T00:00:00Z", EmailVerification.REQUIRED_SINCE_ISO)
    }

    @Test
    fun `gates a new unverified password customer`() {
        assertTrue(requires())
    }

    @Test
    fun `a missing role reads as client, as on web`() {
        assertTrue(requires(role = null))
    }

    @Test
    fun `lets them through once verified`() {
        assertFalse(requires(verified = true))
    }

    @Test
    fun `never gates staff`() {
        listOf("owner", "director", "broker", "accountant", "marketing").forEach {
            assertFalse(it, requires(role = it))
        }
    }

    @Test
    fun `never gates a Google sign-in`() {
        assertFalse(requires(providers = listOf("google.com")))
    }

    @Test
    fun `never gates an account created before the cutoff, and gates from the cutoff itself`() {
        assertFalse(requires(created = EmailVerification.REQUIRED_SINCE_EPOCH_MS - 1))
        assertTrue(requires(created = EmailVerification.REQUIRED_SINCE_EPOCH_MS))
    }

    @Test
    fun `an unknown creation time fails open rather than locking anyone out`() {
        assertFalse(requires(created = null))
        assertFalse(requires(created = 0L))
    }
}
