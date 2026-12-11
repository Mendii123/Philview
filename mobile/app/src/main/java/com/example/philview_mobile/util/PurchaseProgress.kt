package com.example.philview_mobile.util

/**
 * After-purchase progress steps (QA #22, Bench 2026-10-01), read-only on My Properties.
 *
 * The accountant maintains `purchaseProgress/{customerId}_{propertyId}` on the website; this app
 * only reads the customer's own. Mirrored from the web repo's `src/lib/purchaseProgress.ts` with no
 * build-time link: the step keys, their order and the status vocabulary are pinned in
 * `PurchaseProgressTest` and in web's `purchaseProgress.test.ts`, so change both in one pass.
 */
data class PurchaseStep(val key: String, val label: String, val detail: String)

val PURCHASE_STEPS: List<PurchaseStep> = listOf(
    PurchaseStep("reservation", "Reservation", "Reservation fee paid and the property reserved for you."),
    PurchaseStep("contract", "Contract to Sell signed", "Your Contract to Sell is signed."),
    PurchaseStep("down-payment", "Down payment complete", "Your down payment is fully paid."),
    PurchaseStep("financing", "Financing approved", "Your bank or Pag-IBIG loan is approved."),
    PurchaseStep("construction", "Construction", "Your house is being built."),
    PurchaseStep("turnover", "Turnover", "Your property and keys are handed over to you."),
    PurchaseStep("title", "Title transfer", "The Deed of Absolute Sale is signed and the title is in your name.")
)

val PURCHASE_STEP_STATUSES: List<String> = listOf("pending", "in-progress", "done", "not-applicable")

fun purchaseStepStatusLabel(status: String): String = when (status) {
    "in-progress" -> "In progress"
    "done" -> "Done"
    "not-applicable" -> "Not needed"
    else -> "Not started"
}

data class PurchaseStepState(val status: String, val updatedAt: String?, val note: String?)

data class PurchaseProgress(
    val id: String,
    val customerId: String,
    val propertyId: String,
    val propertyName: String,
    val steps: Map<String, PurchaseStepState>
)

/** Every step present; anything unreadable is "Not started", never "Done" -- as on web. */
fun parsePurchaseProgress(id: String, data: Map<String, Any?>?): PurchaseProgress {
    val rawSteps = data?.get("steps") as? Map<*, *> ?: emptyMap<Any, Any>()
    val steps = PURCHASE_STEPS.associate { step ->
        val entry = rawSteps[step.key] as? Map<*, *> ?: emptyMap<Any, Any>()
        val status = (entry["status"] as? String)?.takeIf { it in PURCHASE_STEP_STATUSES } ?: "pending"
        step.key to PurchaseStepState(
            status = status,
            updatedAt = entry["updatedAt"] as? String,
            note = (entry["note"] as? String)?.trim()?.takeIf { it.isNotEmpty() }
        )
    }
    return PurchaseProgress(
        id = id,
        customerId = data?.get("customerId") as? String ?: "",
        propertyId = data?.get("propertyId") as? String ?: "",
        propertyName = data?.get("propertyName") as? String ?: "",
        steps = steps
    )
}

data class PurchaseProgressSummary(val done: Int, val applicable: Int, val current: PurchaseStep?)

fun summarizePurchaseProgress(progress: PurchaseProgress): PurchaseProgressSummary {
    val applicable = PURCHASE_STEPS.filter { progress.steps[it.key]?.status != "not-applicable" }
    return PurchaseProgressSummary(
        done = applicable.count { progress.steps[it.key]?.status == "done" },
        applicable = applicable.size,
        current = applicable.firstOrNull { progress.steps[it.key]?.status != "done" }
    )
}
