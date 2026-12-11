package com.example.philview_mobile.util

import com.example.philview_mobile.model.LegalDocument
import com.example.philview_mobile.model.LegalSection
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertNull
import org.junit.Test

class InteriorPolicyTest {

    private val policy = LegalSection(
        id = INTERIOR_POLICY_SECTION_ID,
        heading = "Interior customization policy",
        paragraphs = listOf("Read and agree."),
        items = listOf("Interior furniture only.")
    )

    private fun terms(vararg sections: LegalSection) = LegalDocument(
        id = "terms", title = "Terms and Conditions", version = "0.2.0", lastUpdated = "2026-10-22",
        status = "draft", sections = sections.toList()
    )

    @Test
    fun findsThePolicySectionByItsId() {
        val other = policy.copy(id = "ar-3d")
        assertEquals(policy, interiorPolicySection(terms(other, policy)))
    }

    @Test
    fun noPolicyWhenTermsAreMissingOrTheSectionIsEmpty() {
        assertNull(interiorPolicySection(null))
        assertNull(interiorPolicySection(terms(policy.copy(id = "ar-3d"))))
        assertNull(interiorPolicySection(terms(policy.copy(paragraphs = emptyList(), items = emptyList()))))
    }

    @Test
    fun fingerprintIsStableAndChangesWithTheWording() {
        assertEquals(interiorPolicyFingerprint(policy), interiorPolicyFingerprint(policy.copy()))
        assertNotEquals(interiorPolicyFingerprint(policy), interiorPolicyFingerprint(policy.copy(items = listOf("Changed rule."))))
    }
}
