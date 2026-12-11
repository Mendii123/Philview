package com.example.philview_mobile.util

import org.junit.Assert.*
import org.junit.Test

class PropertyImagesTest {
    private val bedroom = "https://images.unsplash.com/photo-1505693416388-ac5ce068fe85?auto=format&w=1200"
    private val photo = "https://example.com/real-lot.jpg"

    @Test fun lotTypesExcludeHouseAndLot() {
        listOf("Lot Only", "LOT_ONLY", "Residential Lot", "commercial-lot", "Industrial Lot", "Vacant Lot").forEach { assertTrue(isLotOnly(it)) }
        assertFalse(isLotOnly("House and Lot"))
    }
    @Test fun missingOrLegacyBedroomUsesBundledParcel() {
        listOf("", bedroom, bedroom.substringBefore('?') + "?w=400", "https://philview.org/images/lot-placeholder.png").forEach {
            assertEquals(LOT_PLACEHOLDER_IMAGE, resolvePropertyImage("Lot Only", it))
        }
    }
    @Test fun genuineLotPhotosTakePrecedence() {
        assertEquals(photo, resolvePropertyImage("Lot Only", photo))
        assertEquals(photo, resolvePropertyImage("Lot Only", bedroom, listOf(photo)))
        assertEquals(listOf(photo), propertyGalleryImages("Lot Only", listOf(bedroom, LOT_PLACEHOLDER_IMAGE, " ", photo)))
    }
    @Test fun housePhotosAndExistingMissingImageBehaviorArePreserved() {
        assertEquals(bedroom, resolvePropertyImage("House and Lot", bedroom))
        assertEquals("", resolvePropertyImage("House and Lot", ""))
        assertEquals(listOf(bedroom), propertyGalleryImages("House and Lot", listOf(bedroom)))
    }
}
