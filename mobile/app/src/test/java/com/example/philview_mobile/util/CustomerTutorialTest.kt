package com.example.philview_mobile.util

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File

/**
 * QA #1: the first-open tutorial -- who sees it, and that its copy stays inside the thesis scope's
 * §14 (no online payments, interior-only AR, Philip never approves), mirroring web's
 * `platformFeatures.ts`.
 */
class CustomerTutorialTest {

    // --- Who sees it ---

    @Test
    fun `a customer who has not seen it on this device gets it`() {
        assertTrue(shouldShowTutorial(role = "client", seen = false))
    }

    @Test
    fun `nobody sees it twice on one device`() {
        assertFalse(shouldShowTutorial(role = "client", seen = true))
    }

    @Test
    fun `staff never get it automatically`() {
        listOf("owner", "director", "broker", "accountant", "marketing").forEach { role ->
            assertFalse(role, shouldShowTutorial(role = role, seen = false))
            assertFalse(role, isCustomerRole(role))
        }
    }

    @Test
    fun `a missing role reads as a customer, as on web`() {
        // A brand-new account's users/{uid} may not exist yet when its role is first read.
        assertTrue(shouldShowTutorial(role = null, seen = false))
        assertTrue(shouldShowTutorial(role = "  ", seen = false))
    }

    @Test
    fun `the role is compared without case or padding`() {
        assertTrue(isCustomerRole(" Client "))
        assertFalse(isCustomerRole("Broker"))
    }

    // --- What it says ---

    private val cards = CUSTOMER_TUTORIAL_CARDS
    private fun card(id: String) = cards.first { it.id == id }
    private fun TutorialCard.allText() = listOfNotNull(title, body, scopeNote).joinToString(" ")

    @Test
    fun `it is a short swipe-through - four or five cards with unique ids`() {
        assertTrue(cards.size in 4..5)
        assertEquals(cards.size, cards.map { it.id }.toSet().size)
        cards.forEach { assertTrue(it.title.isNotBlank() && it.body.isNotBlank()) }
    }

    @Test
    fun `it covers the five customer features in order`() {
        assertEquals(
            listOf(
                TutorialCardIds.BROWSE,
                TutorialCardIds.BOOK,
                TutorialCardIds.BALANCE,
                TutorialCardIds.AR,
                TutorialCardIds.PHILIP
            ),
            cards.map { it.id }
        )
    }

    @Test
    fun `balance is view only and says there are no payments`() {
        val balance = card(TutorialCardIds.BALANCE)
        assertNotNull(balance.scopeNote)
        assertTrue(balance.scopeNote!!.contains("Viewing only"))
        assertTrue(balance.scopeNote!!.contains("no payments"))
    }

    @Test
    fun `AR is interior furnishing only`() {
        val ar = card(TutorialCardIds.AR)
        assertTrue(ar.allText().contains("furniture"))
        assertTrue(ar.scopeNote!!.contains("Interior furnishing only"))
        assertTrue(ar.scopeNote!!.contains("structural or exterior"))
    }

    @Test
    fun `Philip escalates to staff and never approves`() {
        val philip = card(TutorialCardIds.PHILIP)
        assertTrue(philip.scopeNote!!.contains("never approves"))
        assertTrue(philip.scopeNote!!.contains("PMDI staff"))
        assertTrue(philip.body.contains("confirm"))
    }

    @Test
    fun `no card offers to take a payment or a reservation online`() {
        // §14: no online payments or gateways. "pay" may appear only inside a denial.
        val offers = Regex(
            "\\b(pay (now|online|here|in the app|through)|make a payment|online payment|checkout|reserve (a|this|your))\\b",
            RegexOption.IGNORE_CASE
        )
        cards.forEach { c ->
            assertFalse("${c.id} offers a payment: ${c.allText()}", offers.containsMatchIn(c.allText()))
        }
        // Control: the pattern does catch an offer.
        assertTrue(offers.containsMatchIn("Pay online in seconds."))
    }

    @Test
    fun `no card says Philip approves or AR changes the structure`() {
        cards.forEach { c ->
            val text = c.allText()
            assertFalse(c.id, Regex("Philip (can )?approves?", RegexOption.IGNORE_CASE).containsMatchIn(text))
            assertFalse(c.id, Regex("\\b(renovat|remodel|extend the house|change the walls)", RegexOption.IGNORE_CASE).containsMatchIn(text))
        }
    }

    // --- Wiring, by source text (the screens have no seam) ---

    private fun sourceOf(relative: String): String {
        val f = File(
            System.getProperty("user.dir") ?: ".",
            "src/main/java/com/example/philview_mobile/$relative"
        )
        assertTrue("$relative not found at ${f.absolutePath}", f.exists())
        return f.readText()
    }

    @Test
    fun `the seen flag is per device, in AppPreferences, not Firestore`() {
        val prefs = sourceOf("data/AppPreferences.kt")
        assertTrue(prefs.contains("fun isCustomerTutorialSeen("))
        assertTrue(prefs.contains("fun setCustomerTutorialSeen("))
        val app = sourceOf("ui/navigation/PhilviewApp.kt")
        assertTrue(app.contains("shouldShowTutorial(userRole, AppPreferences.isCustomerTutorialSeen(context))"))
    }

    @Test
    fun `Profile offers a replay under Support`() {
        val profile = sourceOf("ui/screens/ProfileScreen.kt")
        val support = profile.indexOf("title = \"Support\"")
        val replay = profile.indexOf("\"Replay tutorial\"")
        assertTrue(support >= 0 && replay > support)
    }
}
