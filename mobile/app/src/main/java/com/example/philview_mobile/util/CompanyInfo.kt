package com.example.philview_mobile.util

/**
 * PMDI's real contact details, for Philip's local fallback reply (QA #19).
 *
 * That reply used to invent them -- "123 Ayala Avenue, Makati City", "+63 2 8123 4567",
 * "info@philstardevelopment.com" -- none of which is PMDI's, and it was shown exactly when Philip was
 * offline, which on every APK up to v1.10.2 was always (QA #20). Philip never fabricates.
 *
 * Mirrored from web's `src/lib/companyInfo.ts` (`COMPANY_OFFICES`, `COMPANY_NAME`, `COMPANY_EMAIL`),
 * the single source for the Contact page, the FAQ page and Philip's web fallbacks, with no build-time
 * link: `CompanyInfoTest` pins the same literals, so a change of address or number is an edit there
 * and here in one pass. [buildCompanyChatSummary] renders them the way web's function of the same name
 * does, so both platforms give the same answer.
 */
data class CompanyOffice(
    val label: String,
    val addressLines: List<String>,
    val hotline: String? = null
)

const val COMPANY_NAME = "Philstar Marketing & Development Inc."
const val COMPANY_EMAIL = "inquiries@philstarmarketing.com.ph"

val COMPANY_OFFICES: List<CompanyOffice> = listOf(
    CompanyOffice(
        label = "Ortigas Office",
        addressLines = listOf(
            "11th Floor, Raffles Corporate Center",
            "F. Ortigas Jr. Road, Ortigas Center, Pasig City, Metro Manila"
        ),
        hotline = "Cellphone: 0917-890-1726 | Landline: (02) 8706-1092"
    ),
    CompanyOffice(
        label = "Bulacan Office",
        addressLines = listOf("MacArthur Highway, Malolos, Bulacan"),
        hotline = "Cellphone: 0917-770-1291 | Landline: (044) 816-0059"
    ),
    CompanyOffice(
        label = "Caloocan Office",
        addressLines = listOf("2F HGL Building, 554 EDSA corner Biglang Awa Sts, Caloocan City")
    )
)

/** One line per office, then the email -- web's `buildCompanyChatSummary()`, line for line. */
fun buildCompanyChatSummary(): String {
    val officeLines = COMPANY_OFFICES.map { office ->
        val address = office.addressLines.joinToString(", ")
        if (office.hotline != null) "${office.label}: $address — ${office.hotline}" else "${office.label}: $address"
    }
    return (listOf(COMPANY_NAME) + officeLines + "Email: $COMPANY_EMAIL").joinToString("\n")
}
