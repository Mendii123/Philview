package com.example.philview_mobile.util

import com.example.philview_mobile.model.Property
import org.junit.Assert.assertEquals
import org.junit.Test

class PropertyDetailsTest {

    private fun baseProperty(
        features: List<String> = emptyList(),
        bedrooms: Int? = null,
        imageUrl: String = "https://example.com/img.jpg",
        images: List<String> = emptyList()
    ) = Property(
        id = "p1",
        name = "Test Property",
        location = "Test Location",
        price = 123.0,
        type = "House",
        status = "available",
        imageUrl = imageUrl,
        features = features,
        bedrooms = bedrooms,
        images = images
    )

    // B71: `features` is a free-text CSV an accountant types with no link to the structured spec
    // fields, so a stored entry can restate — or outright disagree with — the number the specs row
    // already shows. The structured field is always the source of truth, so a spec-shaped entry is
    // dropped regardless of whether it agrees, not just when it visibly conflicts — otherwise a
    // future edit to `bedrooms` alone would silently reintroduce the conflict.

    @Test
    fun `drops a bedroom count that agrees with the structured field`() {
        val property = baseProperty(features = listOf("3 Bedrooms", "Balcony"), bedrooms = 3)
        assertEquals(listOf("Balcony"), sanitizePropertyFeatures(property))
    }

    @Test
    fun `drops a bedroom count that DISAGREES with the structured field -- this is the reported bug`() {
        // The specs row (bedrooms = 3) and this stale/mistyped feature string ("2 Bedrooms") are
        // exactly what showed two different numbers on the same screen.
        val property = baseProperty(features = listOf("2 Bedrooms", "Balcony"), bedrooms = 3)
        assertEquals(listOf("Balcony"), sanitizePropertyFeatures(property))
    }

    @Test
    fun `drops a bathroom count regardless of separator or casing`() {
        val property = baseProperty(features = listOf("2.5 T&B", "2 BATHROOMS", "Garden"))
        assertEquals(listOf("Garden"), sanitizePropertyFeatures(property))
    }

    @Test
    fun `drops a parking or carport count`() {
        val property = baseProperty(features = listOf("2 Car Garage", "1 Carport", "Pool"))
        assertEquals(listOf("Pool"), sanitizePropertyFeatures(property))
    }

    @Test
    fun `drops a floor or lot area restated in sqm`() {
        val property = baseProperty(features = listOf("120 sqm", "150 sq. m. lot", "CCTV"))
        assertEquals(listOf("CCTV"), sanitizePropertyFeatures(property))
    }

    @Test
    fun `leaves genuine amenities untouched`() {
        val features = listOf("Swimming Pool", "Clubhouse", "24/7 Security", "Pet-friendly")
        val property = baseProperty(features = features)
        assertEquals(features, sanitizePropertyFeatures(property))
    }

    @Test
    fun `a number that is not spec-shaped is not stripped`() {
        // "24/7 Security" and "2-storey" must survive -- only the specific bed/bath/parking/area
        // shapes are spec restatements.
        val property = baseProperty(features = listOf("2-storey", "24/7 Security"))
        assertEquals(listOf("2-storey", "24/7 Security"), sanitizePropertyFeatures(property))
    }

    @Test
    fun `empty features list stays empty`() {
        assertEquals(emptyList<String>(), sanitizePropertyFeatures(baseProperty()))
    }

    // B72: `resolveGalleryImages` -- the primary photo plus the gallery, in the order the slider
    // pages through them. Mirrored on web as `allImages` in `PropertyDetailPage.tsx`.

    @Test
    fun `resolveGalleryImages returns just the primary photo when there is no gallery`() {
        val property = baseProperty(imageUrl = "https://example.com/main.jpg")
        assertEquals(listOf("https://example.com/main.jpg"), resolveGalleryImages(property))
    }

    @Test
    fun `resolveGalleryImages puts the primary photo first, then the gallery in order`() {
        val property = baseProperty(
            imageUrl = "https://example.com/main.jpg",
            images = listOf("https://example.com/a.jpg", "https://example.com/b.jpg")
        )
        assertEquals(
            listOf("https://example.com/main.jpg", "https://example.com/a.jpg", "https://example.com/b.jpg"),
            resolveGalleryImages(property)
        )
    }

    @Test
    fun `resolveGalleryImages drops a gallery entry that duplicates the primary photo`() {
        val property = baseProperty(
            imageUrl = "https://example.com/main.jpg",
            images = listOf("https://example.com/main.jpg", "https://example.com/b.jpg")
        )
        assertEquals(
            listOf("https://example.com/main.jpg", "https://example.com/b.jpg"),
            resolveGalleryImages(property)
        )
    }

    @Test
    fun `resolveGalleryImages drops blank entries`() {
        val property = baseProperty(
            imageUrl = "https://example.com/main.jpg",
            images = listOf("", "   ", "https://example.com/b.jpg")
        )
        assertEquals(
            listOf("https://example.com/main.jpg", "https://example.com/b.jpg"),
            resolveGalleryImages(property)
        )
    }

    @Test
    fun `resolveGalleryImages returns empty when even the primary photo is blank`() {
        val property = baseProperty(imageUrl = "")
        assertEquals(emptyList<String>(), resolveGalleryImages(property))
    }
}
