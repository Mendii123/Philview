package com.example.philview_mobile.util

import com.example.philview_mobile.model.LegalDocument
import com.example.philview_mobile.model.LegalSection

/**
 * The interior customization policy the furniture editor asks a customer to agree to first. It is a
 * section of the Terms (web `src/lib/legal/legalDocuments.json`, id below, seeded by `seed:legal`), so
 * both platforms show one text; web's legal.test.ts pins that the section exists.
 */
const val INTERIOR_POLICY_SECTION_ID = "interior-editor"

fun interiorPolicySection(terms: LegalDocument?): LegalSection? =
    terms?.sections?.firstOrNull { it.id == INTERIOR_POLICY_SECTION_ID && (it.items.isNotEmpty() || it.paragraphs.isNotEmpty()) }

/** Changes whenever the policy's wording does, so an edited policy is agreed to again. */
fun interiorPolicyFingerprint(section: LegalSection): String =
    (listOf(section.heading) + section.paragraphs + section.items).joinToString("\n").hashCode().toString(16)
