package com.example.philview_mobile.util

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

/** QA #22. The same keys and statuses are pinned in the web repo's `purchaseProgress.test.ts`. */
class PurchaseProgressTest {
    @Test
    fun hasSevenStepsInWebsOrder() {
        assertEquals(
            listOf("reservation", "contract", "down-payment", "financing", "construction", "turnover", "title"),
            PURCHASE_STEPS.map { it.key }
        )
        assertEquals(listOf("pending", "in-progress", "done", "not-applicable"), PURCHASE_STEP_STATUSES)
    }

    @Test
    fun unreadableDataIsNotStartedNeverDone() {
        val progress = parsePurchaseProgress(
            "c_p",
            mapOf(
                "customerId" to "c",
                "propertyId" to "p",
                "propertyName" to "Le Top House",
                "steps" to mapOf(
                    "reservation" to mapOf("status" to "done", "updatedAt" to "2026-10-01T00:00:00.000Z", "note" to "  Paid  "),
                    "contract" to mapOf("status" to "DONE"),
                    "title" to "nonsense"
                )
            )
        )
        assertEquals(PURCHASE_STEPS.map { it.key }, progress.steps.keys.toList())
        assertEquals("done", progress.steps.getValue("reservation").status)
        assertEquals("Paid", progress.steps.getValue("reservation").note)
        assertEquals("pending", progress.steps.getValue("contract").status)
        assertEquals("pending", progress.steps.getValue("title").status)
        assertEquals("", parsePurchaseProgress("x", null).customerId)
    }

    @Test
    fun summaryCountsOnlyStepsThatApply() {
        val progress = parsePurchaseProgress(
            "c_p",
            mapOf(
                "steps" to mapOf(
                    "reservation" to mapOf("status" to "done"),
                    "contract" to mapOf("status" to "done"),
                    "financing" to mapOf("status" to "not-applicable"),
                    "down-payment" to mapOf("status" to "in-progress")
                )
            )
        )
        val summary = summarizePurchaseProgress(progress)
        assertEquals(2, summary.done)
        assertEquals(6, summary.applicable)
        assertEquals("down-payment", summary.current?.key)
    }

    @Test
    fun noCurrentStepWhenEverythingIsDone() {
        val all = parsePurchaseProgress("x", mapOf("steps" to PURCHASE_STEPS.associate { it.key to mapOf("status" to "done") }))
        assertNull(summarizePurchaseProgress(all).current)
    }

    @Test
    fun labelsMatchWeb() {
        assertEquals("Not started", purchaseStepStatusLabel("pending"))
        assertEquals("In progress", purchaseStepStatusLabel("in-progress"))
        assertEquals("Done", purchaseStepStatusLabel("done"))
        assertEquals("Not needed", purchaseStepStatusLabel("not-applicable"))
    }
}
