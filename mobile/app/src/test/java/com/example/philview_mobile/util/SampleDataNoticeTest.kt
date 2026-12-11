package com.example.philview_mobile.util

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File

class SampleDataNoticeTest {

    @Test
    fun `the label is the sentence web shows, word for word`() {
        assertEquals(
            "Prices and specifications on this site are sample figures for demonstration. " +
                "They are not offers from Philstar Marketing & Development Inc.",
            SAMPLE_DATA_NOTICE
        )
    }

    @Test
    fun `the listing screen shows it -- a sample price with no label reads as an offer`() {
        val screen = listOf(
            "src/main/java/com/example/philview_mobile/ui/screens/PropertyDetailScreen.kt",
            "app/src/main/java/com/example/philview_mobile/ui/screens/PropertyDetailScreen.kt"
        ).map(::File).first { it.exists() }.readText()
        assertTrue(screen.contains("SAMPLE_DATA_NOTICE"))
    }
}
