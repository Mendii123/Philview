package com.example.philview_mobile.util

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File

/**
 * Pins PMDI's contact details to web's `src/lib/companyInfo.ts` literal for literal (no build-time
 * link; the tests on each side are the link), and pins that Philip's local fallback can no longer
 * show the invented details it did before QA #19.
 */
class CompanyInfoTest {

    @Test
    fun `company name and email match web`() {
        assertEquals("Philstar Marketing & Development Inc.", COMPANY_NAME)
        assertEquals("inquiries@philstarmarketing.com.ph", COMPANY_EMAIL)
    }

    @Test
    fun `offices match web in order`() {
        assertEquals(
            listOf("Ortigas Office", "Bulacan Office", "Caloocan Office"),
            COMPANY_OFFICES.map { it.label }
        )
        assertEquals(
            listOf("11th Floor, Raffles Corporate Center", "F. Ortigas Jr. Road, Ortigas Center, Pasig City, Metro Manila"),
            COMPANY_OFFICES[0].addressLines
        )
        assertEquals("Cellphone: 0917-890-1726 | Landline: (02) 8706-1092", COMPANY_OFFICES[0].hotline)
        assertEquals(listOf("MacArthur Highway, Malolos, Bulacan"), COMPANY_OFFICES[1].addressLines)
        assertEquals("Cellphone: 0917-770-1291 | Landline: (044) 816-0059", COMPANY_OFFICES[1].hotline)
        assertEquals(
            listOf("2F HGL Building, 554 EDSA corner Biglang Awa Sts, Caloocan City"),
            COMPANY_OFFICES[2].addressLines
        )
        assertEquals(null, COMPANY_OFFICES[2].hotline)
    }

    @Test
    fun `the chat summary is web's buildCompanyChatSummary output`() {
        val expected = listOf(
            "Philstar Marketing & Development Inc.",
            "Ortigas Office: 11th Floor, Raffles Corporate Center, F. Ortigas Jr. Road, Ortigas Center, " +
                "Pasig City, Metro Manila — Cellphone: 0917-890-1726 | Landline: (02) 8706-1092",
            "Bulacan Office: MacArthur Highway, Malolos, Bulacan — Cellphone: 0917-770-1291 | Landline: (044) 816-0059",
            "Caloocan Office: 2F HGL Building, 554 EDSA corner Biglang Awa Sts, Caloocan City",
            "Email: inquiries@philstarmarketing.com.ph"
        ).joinToString("\n")
        assertEquals(expected, buildCompanyChatSummary())
    }

    private val moduleDir = File(System.getProperty("user.dir") ?: ".")

    private fun chatbotSource(): String {
        val f = File(moduleDir, "src/main/java/com/example/philview_mobile/ui/screens/ChatbotScreen.kt")
        assertTrue("ChatbotScreen.kt not found at ${f.absolutePath}", f.exists())
        return f.readText()
    }

    @Test
    fun `the local fallback no longer carries the invented details`() {
        val source = chatbotSource()
        listOf("Ayala Avenue", "8123 4567", "917 123 4567", "philstardevelopment.com").forEach { invented ->
            assertFalse("ChatbotScreen still contains invented '$invented'", source.contains(invented))
        }
    }

    @Test
    fun `the local fallback reads the mirrored details`() {
        assertTrue(chatbotSource().contains("buildCompanyChatSummary()"))
    }
}
