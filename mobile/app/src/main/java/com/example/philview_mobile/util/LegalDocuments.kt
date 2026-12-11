package com.example.philview_mobile.util

import com.example.philview_mobile.model.LegalDocument
import com.example.philview_mobile.model.LegalSection

/**
 * Terms and Privacy Policy, read from Firestore `legalDocuments/{id}`.
 *
 * The content is owned by the WEB repo (`src/lib/legal/legalDocuments.json`) and copied here by
 * `npm run seed:legal`; this app never writes it (the rule is `allow write: if false`). Parsing
 * lives outside the screen so it is testable on the JVM.
 */
object LegalDocumentIds {
    const val TERMS = "terms"
    const val PRIVACY = "privacy"
}

/** Mirrors web `src/lib/legal.ts` LEGAL_DRAFT_NOTICE verbatim — no build-time link; the tests on each side are the link. */
const val LEGAL_DRAFT_NOTICE = "Draft — pending review by Philstar Marketing & Development Inc."

/** Title for the top bar while the document loads, or if it cannot be read. */
fun legalFallbackTitle(documentId: String): String = when (documentId) {
    LegalDocumentIds.TERMS -> "Terms and Conditions"
    LegalDocumentIds.PRIVACY -> "Privacy Policy"
    else -> "Legal"
}

/**
 * Returns null when the document does not exist, has no title, or has no usable section.
 * A missing status counts as draft, so unreviewed text is never presented as final.
 */
fun parseLegalDocument(id: String, data: Map<String, Any?>?): LegalDocument? {
    if (data == null) return null
    val title = (data["title"] as? String)?.takeIf { it.isNotBlank() } ?: return null
    val sections = (data["sections"] as? List<*>).orEmpty().mapNotNull(::parseSection)
    if (sections.isEmpty()) return null
    return LegalDocument(
        id = id,
        title = title,
        version = data["version"] as? String ?: "",
        lastUpdated = data["lastUpdated"] as? String ?: "",
        status = data["status"] as? String ?: "draft",
        sections = sections
    )
}

private fun parseSection(raw: Any?): LegalSection? {
    val map = raw as? Map<*, *> ?: return null
    val heading = (map["heading"] as? String)?.takeIf { it.isNotBlank() } ?: return null
    return LegalSection(
        id = (map["id"] as? String)?.takeIf { it.isNotBlank() } ?: heading,
        heading = heading,
        paragraphs = textLines(map["paragraphs"]),
        items = textLines(map["items"])
    )
}

private fun textLines(raw: Any?): List<String> =
    (raw as? List<*>).orEmpty().mapNotNull { (it as? String)?.takeIf { line -> line.isNotBlank() } }

private val EMAIL_ADDRESS = Regex("[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:[.][A-Za-z0-9-]+)*[.][A-Za-z]{2,}")

/**
 * The text cut around each email address, `true` marking an address (team QA 2026-10-26: the legal
 * screens make them `mailto:` links). Mirror of web `withEmailLinks` in `LegalDocumentPage.tsx`.
 */
fun emailLinkParts(text: String): List<Pair<String, Boolean>> {
    val parts = mutableListOf<Pair<String, Boolean>>()
    var last = 0
    EMAIL_ADDRESS.findAll(text).forEach { match ->
        if (match.range.first > last) parts += text.substring(last, match.range.first) to false
        parts += match.value to true
        last = match.range.last + 1
    }
    if (last < text.length || parts.isEmpty()) parts += text.substring(last) to false
    return parts
}
