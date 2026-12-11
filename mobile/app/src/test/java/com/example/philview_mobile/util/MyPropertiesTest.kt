package com.example.philview_mobile.util

import com.example.philview_mobile.model.PaymentSchedule
import com.example.philview_mobile.model.PaymentSchedulePayment
import com.example.philview_mobile.model.UserTransaction
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * The Kotlin half of the My Properties mirror. Web's `src/__tests__/myProperties.test.ts` asserts
 * the same behaviours against `src/lib/myProperties.ts`; there is no build-time link between the
 * two, so these two suites ARE the link.
 *
 * What is pinned here is not layout -- it is that a customer's money is never misattributed or
 * silently dropped on the one screen whose purpose is transparency.
 */
class MyPropertiesTest {

    private fun payment(
        n: Int,
        status: String = "pending",
        paidAmount: Double? = null,
        due: String = "2026-0$n-01"
    ) = PaymentSchedulePayment(
        periodNumber = n,
        dueDate = due,
        totalPayment = 1000.0,
        status = status,
        paidAmount = paidAmount
    )

    private fun schedule(
        id: String = "s1",
        propertyId: String = "p1",
        propertyName: String = "Tierra Vista",
        downPayment: Double = 0.0,
        totalPrice: Double = 100000.0,
        totalAmountPayable: Double = 3000.0,
        payments: List<PaymentSchedulePayment> = listOf(payment(1), payment(2), payment(3)),
        createdAtMillis: Long = 1_000L
    ) = PaymentSchedule(
        id = id,
        customerId = "c1",
        propertyId = propertyId,
        propertyName = propertyName,
        propertyType = "House and Lot",
        totalPrice = totalPrice,
        downPayment = downPayment,
        monthlyAmortization = 1000.0,
        interestRate = 6.0,
        termMonths = 3,
        totalAmountPayable = totalAmountPayable,
        payments = payments,
        createdAtMillis = createdAtMillis
    )

    private fun tx(
        id: String = "t1",
        propertyId: String = "",
        amount: Double = 1000.0,
        date: String = "2026-01-01"
    ) = UserTransaction(
        id = id,
        label = "Monthly payment",
        amount = amount,
        date = date,
        propertyId = propertyId
    )

    @Test
    fun `ownership is derived from the payment schedule`() {
        val v = buildMyPropertiesView(listOf(schedule()))
        assertEquals(1, v.owned.size)
        assertEquals("p1", v.owned[0].propertyId)
        assertEquals("Tierra Vista", v.owned[0].propertyName)
    }

    @Test
    fun `each property keeps its own transactions`() {
        val v = buildMyPropertiesView(
            listOf(schedule(), schedule(id = "s2", propertyId = "p2", propertyName = "Aurora")),
            listOf(tx(id = "ta", propertyId = "p1"), tx(id = "tb", propertyId = "p2"))
        )
        assertEquals(2, v.owned.size)
        val byId = v.owned.associateBy { it.propertyId }
        assertEquals(listOf("ta"), byId.getValue("p1").transactions.map { it.id })
        assertEquals(listOf("tb"), byId.getValue("p2").transactions.map { it.id })
    }

    @Test
    fun `a transaction with no propertyId is surfaced, never dropped`() {
        val v = buildMyPropertiesView(listOf(schedule()), listOf(tx(id = "orphan")))
        assertTrue(v.owned[0].transactions.isEmpty())
        assertEquals(listOf("orphan"), v.unassignedTransactions.map { it.id })
    }

    @Test
    fun `a transaction pointing at no schedule is surfaced too`() {
        val v = buildMyPropertiesView(listOf(schedule()), listOf(tx(id = "stray", propertyId = "p-gone")))
        assertEquals(listOf("stray"), v.unassignedTransactions.map { it.id })
    }

    @Test
    fun `a down payment counts toward progress`() {
        // 1000 paid of (3000 payable + 1000 down) = 25%. Without this a 20%-down customer reads 0%.
        val v = buildMyPropertiesView(listOf(schedule(downPayment = 1000.0)))
        assertEquals(1000.0, v.owned[0].totalPaid, 0.0001)
        assertEquals(25.0, v.owned[0].percentPaid, 0.0001)
    }

    @Test
    fun `paidAmount wins over the scheduled figure`() {
        val v = buildMyPropertiesView(
            listOf(schedule(payments = listOf(payment(1, "paid", 1200.0), payment(2), payment(3))))
        )
        assertEquals(1200.0, v.owned[0].totalPaid, 0.0001)
        assertEquals(1, v.owned[0].paidPeriods)
    }

    @Test
    fun `a zero payable never yields NaN or Infinity`() {
        val v = buildMyPropertiesView(
            listOf(schedule(totalAmountPayable = 0.0, payments = emptyList()))
        )
        assertTrue(v.owned[0].percentPaid.isFinite())
        assertEquals(0.0, v.owned[0].percentPaid, 0.0001)
        assertEquals(0.0, v.owned[0].remainingBalance, 0.0001)
    }

    @Test
    fun `an overpayment clamps at one hundred percent`() {
        val v = buildMyPropertiesView(
            listOf(schedule(totalAmountPayable = 1000.0, payments = listOf(payment(1, "paid", 5000.0))))
        )
        assertEquals(100.0, v.owned[0].percentPaid, 0.0001)
        assertEquals(0.0, v.owned[0].remainingBalance, 0.0001)
    }

    @Test
    fun `next due is the earliest unpaid period`() {
        val v = buildMyPropertiesView(
            listOf(schedule(payments = listOf(payment(1, "paid"), payment(2), payment(3))))
        )
        assertEquals("2026-02-01", v.owned[0].nextDueDate)
    }

    @Test
    fun `a fully settled schedule has no next due and reads as paid`() {
        val v = buildMyPropertiesView(
            listOf(schedule(payments = (1..3).map { payment(it, "paid") }))
        )
        assertNull(v.owned[0].nextDueDate)
        assertEquals(OwnedPropertyStatus.PAID, v.owned[0].status)
    }

    @Test
    fun `any overdue period marks the property overdue`() {
        val v = buildMyPropertiesView(
            listOf(schedule(payments = listOf(payment(1, "overdue"), payment(2), payment(3))))
        )
        assertEquals(OwnedPropertyStatus.OVERDUE, v.owned[0].status)
        assertEquals(1, v.owned[0].overduePeriods)
    }

    @Test
    fun `overdue sorts first, then the newest schedule`() {
        val v = buildMyPropertiesView(
            listOf(
                schedule(id = "a", propertyId = "pa", propertyName = "Aurora", createdAtMillis = 1_000L),
                schedule(
                    id = "z", propertyId = "pz", propertyName = "Zenith",
                    payments = listOf(payment(1, "overdue"))
                ),
                schedule(id = "b", propertyId = "pb", propertyName = "Bayanihan", createdAtMillis = 2_000L)
            )
        )
        assertEquals(listOf("Zenith", "Bayanihan", "Aurora"), v.owned.map { it.propertyName })
    }

    @Test
    fun `the schedule name survives the listing being deleted`() {
        val v = buildMyPropertiesView(listOf(schedule()), emptyList(), emptyMap())
        assertEquals("Tierra Vista", v.owned[0].propertyName)
    }

    @Test
    fun `a live listing name wins over the frozen one`() {
        val v = buildMyPropertiesView(
            listOf(schedule()), emptyList(), mapOf("p1" to "Tierra Vista Phase 2")
        )
        assertEquals("Tierra Vista Phase 2", v.owned[0].propertyName)
    }

    @Test
    fun `two schedules for one property keep the newest rather than double-counting`() {
        val v = buildMyPropertiesView(
            listOf(
                schedule(id = "old", createdAtMillis = 1L, totalPrice = 1.0),
                schedule(id = "new", createdAtMillis = 99L, totalPrice = 999.0)
            )
        )
        assertEquals(1, v.owned.size)
        assertEquals("new", v.owned[0].schedule.id)
        assertEquals(999.0, v.owned[0].totalPrice, 0.0001)
    }

    @Test
    fun `portfolio totals reconcile with the rows`() {
        val v = buildMyPropertiesView(
            listOf(
                schedule(downPayment = 500.0),
                schedule(id = "s2", propertyId = "p2", propertyName = "Aurora", downPayment = 250.0)
            )
        )
        assertEquals(2, v.count)
        assertEquals(v.owned.sumOf { it.totalPaid }, v.portfolioTotalPaid, 0.0001)
        assertEquals(v.owned.sumOf { it.remainingBalance }, v.portfolioRemaining, 0.0001)
    }

    @Test
    fun `a customer who has bought nothing gets an empty view`() {
        val v = buildMyPropertiesView(emptyList(), listOf(tx()))
        assertTrue(v.owned.isEmpty())
        assertEquals(0, v.count)
        assertEquals(1, v.unassignedTransactions.size)
    }
}
