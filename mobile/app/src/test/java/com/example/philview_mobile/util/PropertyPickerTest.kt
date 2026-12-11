package com.example.philview_mobile.util

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class PropertyPickerTest {

    private val name = "Villa Hasen"
    private val location = "Block 8, Lot 9, Malolos Heights Estate, Malolos, Bulacan"

    @Test
    fun `a blank query shows every option`() {
        assertTrue(propertyOptionMatches(name, location, ""))
        assertTrue(propertyOptionMatches(name, location, "   "))
        assertTrue(propertyOptionMatches("No specific property (Consultation)", null, ""))
    }

    @Test
    fun `the name matches, ignoring case`() {
        assertTrue(propertyOptionMatches(name, location, "villa"))
        assertTrue(propertyOptionMatches(name, location, "HASEN"))
    }

    @Test
    fun `the location still matches after it moved to its own line`() {
        // QA #16 split "name - location" into two lines; typing a block or lot must still find it.
        assertTrue(propertyOptionMatches(name, location, "Lot 9"))
        assertTrue(propertyOptionMatches(name, location, "block 8"))
        assertTrue(propertyOptionMatches(name, location, "malolos"))
    }

    @Test
    fun `the old joined label still matches across the split`() {
        assertTrue(propertyOptionMatches(name, location, "Hasen - Block"))
    }

    @Test
    fun `a query in neither line does not match`() {
        assertFalse(propertyOptionMatches(name, location, "Lot 10"))
        assertFalse(propertyOptionMatches("No specific property (Consultation)", null, "Villa"))
    }

    @Test
    fun `an option with no second line matches on its label alone`() {
        assertTrue(propertyOptionMatches("No specific property (Consultation)", null, "consult"))
        assertTrue(propertyOptionMatches("No specific property (Consultation)", "", "consult"))
    }

    @Test
    fun `the property type is searchable, as on web (2026-11-05)`() {
        assertTrue(propertyOptionMatches(name, "House and Lot - $location", "house and lot"))
        assertTrue(propertyOptionMatches("Block 5, Lot 2", "Lot Only - 365 sqm, Malolos Heights Estate", "Lot Only"))
        assertFalse(propertyOptionMatches(name, "House and Lot - $location", "lot only"))
    }

    @Test
    fun `a lot option id round-trips and never reads as a property id`() {
        assertEquals("blk5-lot2", lotIdFromOption(lotOptionId("blk5-lot2")))
        assertNull(lotIdFromOption("faquGAMpwTg9C8LnfQCE"))
        assertNull(lotIdFromOption("none"))
        assertNull(lotIdFromOption(LOT_OPTION_PREFIX))
    }
}
