package com.example.philview_mobile.util

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * These pin the rules to the web app's `passwordPolicy.ts`, including the order the checks run
 * in — a password rejected on one platform must be rejected on the other, with the same reason.
 * If one of these fails after a web change, align both, don't relax the test.
 *
 * **The symbol rule is the point of this file since 2026-08-20.** Before then Android mirrored
 * web's *password-change* rules, which were a laxer second copy without a symbol, so the strict
 * signup rule could be walked around by changing password — or, worse, by signing up on Android,
 * which enforced nothing at all. Both platforms now run one rule in every flow.
 */
class PasswordPolicyTest {

    // ---- validatePasswordChange: blank / match / strength, in that order -------------------

    @Test
    fun `accepts a password meeting every rule`() {
        assertNull(validatePasswordChange("Password1!", "Password1!"))
    }

    @Test
    fun `rejects a blank new password`() {
        assertEquals(
            "Please fill in all password fields.",
            validatePasswordChange("", "Password1!")
        )
    }

    @Test
    fun `rejects a blank confirmation`() {
        assertEquals(
            "Please fill in all password fields.",
            validatePasswordChange("Password1!", "")
        )
    }

    @Test
    fun `rejects a whitespace-only password as blank rather than as too short`() {
        assertEquals(
            "Please fill in all password fields.",
            validatePasswordChange("   ", "   ")
        )
    }

    @Test
    fun `rejects a mismatched confirmation`() {
        assertEquals(
            "New password and confirmation do not match.",
            validatePasswordChange("Password1!", "Password2!")
        )
    }

    @Test
    fun `reports the mismatch before the length rule when both are wrong`() {
        assertEquals(
            "New password and confirmation do not match.",
            validatePasswordChange("Ab1", "Cd2")
        )
    }

    @Test
    fun `rejects a password shorter than eight characters`() {
        assertEquals(
            "Password must be at least 8 characters.",
            validatePasswordChange("Pas1!", "Pas1!")
        )
    }

    @Test
    fun `accepts exactly eight characters`() {
        assertNull(validatePasswordChange("Passwo1!", "Passwo1!"))
    }

    @Test
    fun `rejects a password with no uppercase`() {
        assertEquals(
            "Password must include uppercase, lowercase, a number, and a symbol.",
            validatePasswordChange("password1!", "password1!")
        )
    }

    @Test
    fun `rejects a password with no lowercase`() {
        assertEquals(
            "Password must include uppercase, lowercase, a number, and a symbol.",
            validatePasswordChange("PASSWORD1!", "PASSWORD1!")
        )
    }

    @Test
    fun `rejects a password with no digit`() {
        assertEquals(
            "Password must include uppercase, lowercase, a number, and a symbol.",
            validatePasswordChange("PasswordOnly!", "PasswordOnly!")
        )
    }

    @Test
    fun `rejects a password with no symbol`() {
        // The whole reason this file changed. "Password1" was accepted here for months while web
        // signup rejected it, so a customer could hold a password their own signup screen forbade.
        assertEquals(
            "Password must include uppercase, lowercase, a number, and a symbol.",
            validatePasswordChange("Password1", "Password1")
        )
    }

    // ---- validatePasswordStrength: the shared rule, used by signup as well -----------------

    @Test
    fun `strength accepts a password meeting every rule`() {
        assertNull(validatePasswordStrength("Password1!"))
    }

    @Test
    fun `strength rejects a password shorter than eight characters`() {
        assertEquals("Password must be at least 8 characters.", validatePasswordStrength("Pas1!"))
    }

    @Test
    fun `strength rejects a password with no symbol`() {
        assertEquals(
            "Password must include uppercase, lowercase, a number, and a symbol.",
            validatePasswordStrength("Password1")
        )
    }

    @Test
    fun `strength rejects a password with no digit`() {
        assertEquals(
            "Password must include uppercase, lowercase, a number, and a symbol.",
            validatePasswordStrength("Password!")
        )
    }

    @Test
    fun `strength reports length before the character rules`() {
        // "Ab1" fails both. Length is the more actionable message, so it must win.
        assertEquals("Password must be at least 8 characters.", validatePasswordStrength("Ab1"))
    }

    @Test
    fun `strength accepts a space as a symbol`() {
        // Anything outside A-Za-z0-9 counts, matching web's /[^A-Za-z0-9]/ exactly. Pinned so
        // nobody "tidies" this into a fixed punctuation list and silently diverges from web.
        assertNull(validatePasswordStrength("Password 1"))
    }

    @Test
    fun `strength accepts a non-ascii symbol`() {
        assertNull(validatePasswordStrength("Password1£"))
    }

    @Test
    fun `the checklist mirrors web's PASSWORD_RULES labels and order`() {
        // Web: src/lib/passwordPolicy.ts PASSWORD_RULES. No build-time link; this list is it.
        assertEquals(
            listOf(
                "At least 8 characters",
                "One uppercase letter",
                "One lowercase letter",
                "One number",
                "One symbol (e.g. ! @ # \$ %)",
            ),
            PASSWORD_RULES.map { it.label }
        )
    }

    @Test
    fun `a fully ticked checklist is exactly a password the strength rule accepts`() {
        listOf("", "Ab1", "password", "Password", "Password1", "Password!", "Password1!", "Password 1", "Password1£", "PASSWORD1!", "pass word1A")
            .forEach { p ->
                assertEquals(p, validatePasswordStrength(p) == null, PASSWORD_RULES.all { it.test(p) })
            }
        assertTrue(PASSWORD_RULES.none { it.test("") })
    }

    // Q66: the classes are ASCII-only, exactly web's regexes; before this, Android counted "ä" as a
    // letter (no symbol) and "Ñ" as an uppercase letter, so the two platforms disagreed.
    @Test
    fun `non-ASCII letters are judged exactly as web judges them`() {
        assertNull(validatePasswordStrength("Pässw0rd"))
        assertEquals("Password must include uppercase, lowercase, a number, and a symbol.", validatePasswordStrength("Ñandu2024!"))
    }
}
