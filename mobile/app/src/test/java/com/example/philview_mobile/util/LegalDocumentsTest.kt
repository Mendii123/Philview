package com.example.philview_mobile.util

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class LegalDocumentsTest {

    private fun section(
        id: Any? = "about",
        heading: Any? = "About these Terms",
        paragraphs: Any? = listOf("First paragraph."),
        items: Any? = listOf<String>()
    ): Map<String, Any?> = mapOf("id" to id, "heading" to heading, "paragraphs" to paragraphs, "items" to items)

    private fun doc(
        title: Any? = "Terms and Conditions",
        status: Any? = "draft",
        sections: Any? = listOf(section())
    ): Map<String, Any?> = mapOf(
        "title" to title,
        "version" to "0.1.0",
        "lastUpdated" to "2026-09-11",
        "status" to status,
        "sections" to sections
    )

    @Test
    fun parsesTheSeededShape() {
        val parsed = parseLegalDocument(LegalDocumentIds.TERMS, doc())
        assertNotNull(parsed)
        parsed!!
        assertEquals("terms", parsed.id)
        assertEquals("Terms and Conditions", parsed.title)
        assertEquals("0.1.0", parsed.version)
        assertEquals("2026-09-11", parsed.lastUpdated)
        assertTrue(parsed.isDraft)
        assertEquals(listOf("First paragraph."), parsed.sections.single().paragraphs)
    }

    @Test
    fun aMissingDocumentIsNull() {
        assertNull(parseLegalDocument(LegalDocumentIds.TERMS, null))
    }

    @Test
    fun aDocumentWithoutATitleIsNull() {
        assertNull(parseLegalDocument(LegalDocumentIds.TERMS, doc(title = "  ")))
    }

    @Test
    fun aDocumentWithNoUsableSectionIsNull() {
        assertNull(parseLegalDocument(LegalDocumentIds.TERMS, doc(sections = listOf(section(heading = null)))))
        assertNull(parseLegalDocument(LegalDocumentIds.TERMS, doc(sections = "not a list")))
    }

    @Test
    fun skipsMalformedSectionsAndKeepsTheRest() {
        val parsed = parseLegalDocument(
            LegalDocumentIds.PRIVACY,
            doc(sections = listOf("junk", section(heading = ""), section(id = "rights", heading = "Your rights")))
        )
        assertEquals(listOf("rights"), parsed!!.sections.map { it.id })
    }

    @Test
    fun dropsBlankAndNonTextLines() {
        val parsed = parseLegalDocument(
            LegalDocumentIds.TERMS,
            doc(sections = listOf(section(paragraphs = listOf("Kept.", " ", 42), items = listOf("Item.", null))))
        )
        val only = parsed!!.sections.single()
        assertEquals(listOf("Kept."), only.paragraphs)
        assertEquals(listOf("Item."), only.items)
    }

    @Test
    fun aMissingStatusIsTreatedAsDraft() {
        // Safer failure: show the review banner rather than present unreviewed text as final.
        assertTrue(parseLegalDocument(LegalDocumentIds.TERMS, doc(status = null))!!.isDraft)
        assertFalse(parseLegalDocument(LegalDocumentIds.TERMS, doc(status = "final"))!!.isDraft)
    }

    @Test
    fun aSectionWithoutAnIdFallsBackToItsHeading() {
        val parsed = parseLegalDocument(LegalDocumentIds.TERMS, doc(sections = listOf(section(id = null))))
        assertEquals("About these Terms", parsed!!.sections.single().id)
    }

    @Test
    fun fallbackTitlesNameEachDocument() {
        assertEquals("Terms and Conditions", legalFallbackTitle(LegalDocumentIds.TERMS))
        assertEquals("Privacy Policy", legalFallbackTitle(LegalDocumentIds.PRIVACY))
        assertEquals("Legal", legalFallbackTitle("something-else"))
    }

    @Test
    fun draftNoticeMatchesWebVerbatim() {
        // Mirrors web src/lib/legal.ts LEGAL_DRAFT_NOTICE; there is no build-time link.
        assertEquals("Draft — pending review by Philstar Marketing & Development Inc.", LEGAL_DRAFT_NOTICE)
    }
}
