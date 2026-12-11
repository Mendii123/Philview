package com.example.philview_mobile.util

import org.junit.Assert.assertEquals
import org.junit.Test

class VerificationEmailTest {

    @Test
    fun `route status maps like web verificationEmail`() {
        assertEquals(VerificationRouteOutcome.SENT, verificationRouteOutcome(200))
        assertEquals(VerificationRouteOutcome.REFUSED, verificationRouteOutcome(429))
        assertEquals(VerificationRouteOutcome.REFUSED, verificationRouteOutcome(401))
        assertEquals(VerificationRouteOutcome.FALLBACK, verificationRouteOutcome(503))
        assertEquals(VerificationRouteOutcome.FALLBACK, verificationRouteOutcome(500))
        assertEquals(VerificationRouteOutcome.FALLBACK, verificationRouteOutcome(null))
    }
}
