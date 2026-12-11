package com.example.philview_mobile.util

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Test

/** Scope audit 2026-10-18: archived accounts and staff accounts are refused; customers are not. */
class AccountAccessTest {

    @Test
    fun `a customer is let in`() {
        assertEquals(AccountAccess.ALLOWED, decideAccountAccess(role = "client", archived = false))
        assertNull(AccountAccess.ALLOWED.blockedMessage())
    }

    @Test
    fun `a missing or blank role still reads as a customer`() {
        // A brand-new account's users/{uid} may not exist yet when its role is first read.
        assertEquals(AccountAccess.ALLOWED, decideAccountAccess(role = null, archived = false))
        assertEquals(AccountAccess.ALLOWED, decideAccountAccess(role = "  ", archived = false))
        assertEquals(AccountAccess.ALLOWED, decideAccountAccess(role = " Client ", archived = false))
    }

    @Test
    fun `every staff role is sent to the website`() {
        listOf("owner", "director", "broker", "accountant", "marketing").forEach { role ->
            assertEquals(role, AccountAccess.STAFF, decideAccountAccess(role = role, archived = false))
        }
        assertEquals(STAFF_ACCOUNT_MESSAGE, AccountAccess.STAFF.blockedMessage())
    }

    @Test
    fun `an archived account is refused whatever its role`() {
        listOf(null, "client", "broker").forEach { role ->
            assertEquals(AccountAccess.ARCHIVED, decideAccountAccess(role = role, archived = true))
        }
    }

    @Test
    fun `the archived message is the website's, word for word`() {
        assertEquals(
            "This account is archived and cannot sign in. Contact the director or owner to restore access.",
            AccountAccess.ARCHIVED.blockedMessage()
        )
    }

    @Test
    fun `a sign-in error that is not Firebase's disabled code keeps its own words`() {
        // FirebaseAuthException cannot be built in a JVM test (its constructor calls android.text.TextUtils),
        // so the disabled branch -- one errorCode comparison -- is covered by assembleDebug, not here.
        assertFalse(isDisabledAccountError(RuntimeException(AUTH_ERROR_USER_DISABLED)))
        assertFalse(isDisabledAccountError(null))
        assertEquals("Offline.", signInErrorMessage(RuntimeException("Offline."), "Sign in failed."))
        assertEquals("Sign in failed.", signInErrorMessage(RuntimeException(), "Sign in failed."))
    }
}
