package com.example.philview_mobile.util

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File

class AccountFieldLimitsTest {

    @Test
    fun `the cap is 128 -- web pins the same literal, so a change here is a change there`() {
        assertEquals(128, ACCOUNT_TEXT_MAX_LENGTH)
    }

    @Test
    fun `a value within the cap is taken as is`() {
        val atCap = "a".repeat(128)
        assertEquals("Juan", capAccountText("Jua", "Juan"))
        assertEquals(atCap, capAccountText(atCap.dropLast(1), atCap))
    }

    @Test
    fun `typing past the cap keeps the first 128 characters`() {
        val atCap = "a".repeat(128)
        assertEquals(atCap, capAccountText(atCap, atCap + "b"))
    }

    @Test
    fun `an overflowing paste is truncated, not dropped`() {
        assertEquals("x".repeat(128), capAccountText("", "x".repeat(300)))
    }

    @Test
    fun `a value saved before the cap is never cut down by an edit`() {
        val legacy = "L".repeat(150)
        // Growing it is refused...
        assertEquals(legacy, capAccountText(legacy, legacy + "x"))
        // ...but editing it without growing it is allowed, and shortening it always is.
        val edited = "M" + legacy.drop(1)
        assertEquals(edited, capAccountText(legacy, edited))
        assertEquals(legacy.dropLast(10), capAccountText(legacy, legacy.dropLast(10)))
    }

    @Test
    fun `the middle initial keeps one letter`() {
        assertEquals(1, MIDDLE_INITIAL_MAX_LENGTH)
        assertEquals("D", capMiddleInitial("d."))
        assertEquals("A", capMiddleInitial("a"))
        assertEquals("D", capMiddleInitial("DE"))
        assertEquals("", capMiddleInitial(". "))
        assertEquals("", capMiddleInitial(""))
    }

    // ---- Source tripwires: the screens have no seam, so the wiring is pinned as text. ----

    private val moduleDir = File(System.getProperty("user.dir") ?: ".")

    private fun screen(name: String): String {
        val f = File(moduleDir, "src/main/java/com/example/philview_mobile/ui/screens/$name")
        assertTrue("$name not found at ${f.absolutePath}", f.exists())
        return f.readText()
    }

    // A name field may format before capping (mock defense 2026-10-21): capAccountText(x, typePersonName(it)).
    private fun capped(source: String, field: String): Boolean =
        Regex("\\b$field = capAccountText\\($field, (?:typePersonName\\()?it\\)?\\)").containsMatchIn(source)

    @Test
    fun `control - the wiring check tells a capped field from an uncapped one`() {
        assertTrue(capped("onValueChange = { firstName = capAccountText(firstName, it) }", "firstName"))
        assertTrue(capped("onValueChange = { firstName = capAccountText(firstName, typePersonName(it)) }", "firstName"))
        assertFalse(capped("onValueChange = { firstName = it }", "firstName"))
        assertFalse(capped("onValueChange = { firstName = typePersonName(it) }", "firstName"))
    }

    @Test
    fun `sign-up caps the name fields and the email`() {
        val auth = screen("AuthScreen.kt")
        assertTrue(capped(auth, "firstName"))
        assertTrue(capped(auth, "lastName"))
        // Sign-up only: the field is shared with sign-in, which must never lock out an older account.
        assertTrue(auth.contains("email = if (isLogin) it else capAccountText(email, it)"))
        assertTrue(auth.contains("displayName.length > ACCOUNT_TEXT_MAX_LENGTH"))
    }

    @Test
    fun `sign-up's middle initial takes one letter on its own full-width row`() {
        // QA #18: squeezed beside First Name at weight(0.4f), "M.I. (Optional)" wrapped to three lines.
        val auth = screen("AuthScreen.kt")
        assertTrue(auth.contains("middleInitial = capMiddleInitial(it)"))
        assertFalse(auth.contains("Text(\"M.I. (Optional)\")"))
        assertFalse(auth.contains(".weight(0.4f)"))
        assertTrue(auth.contains(".testTag(\"auth_middle_initial\")"))
        // Team QA 2026-10-27: the keyboard opens in capitals, and capMiddleInitial upper-cases anyway.
        assertTrue(auth.contains("KeyboardOptions(capitalization = KeyboardCapitalization.Characters)"))
    }

    @Test
    fun `sign-up shows the password rules from the start and an eye on Confirm Password`() {
        // Team QA 2026-10-27: the rules appeared only after a failed submit, and Confirm had no eye.
        val auth = screen("AuthScreen.kt")
        assertTrue(auth.contains("PasswordRequirements(password = password)"))
        val confirm = auth.substringAfter(".testTag(\"auth_confirm_password\")").substringBefore("}\n                        )")
        assertTrue(confirm.contains("if (showPassword) VisualTransformation.None else PasswordVisualTransformation()"))
        assertTrue(confirm.contains("trailingIcon"))
    }

    @Test
    fun `the profile editor caps every text field`() {
        val profile = screen("ProfileScreen.kt")
        listOf("firstName", "lastName", "email").forEach { field ->
            assertTrue("ProfileScreen's $field is not capped", capped(profile, field))
        }
        assertTrue(profile.contains("middleInitial = capMiddleInitial(it)"))
        // Team QA 2026-10-25: the phone is digits only, at most 11 (PhoneNumberTest), not the 128 of a name.
        assertTrue(profile.contains("phone = typePhoneNumber(it)"))
        assertFalse(capped(profile, "phone"))
    }

    @Test
    fun `passwords are deliberately not capped`() {
        // A cap truncates a pasted password at sign-up, and sign-in would then never match it.
        listOf("AuthScreen.kt", "ProfileScreen.kt").forEach { name ->
            val source = screen(name)
            listOf("password", "confirmPassword", "currentPassword", "newPassword").forEach { field ->
                assertFalse("$name caps $field", capped(source, field))
            }
        }
    }
}
