package com.example.philview_mobile.util

import org.junit.Assert.assertEquals
import org.junit.Test

/** Mirrors web `personName.test.ts`. */
class PersonNameTest {
    @Test
    fun capitalisesEachWordAsTyped() {
        assertEquals("Juan Dela Cruz", typePersonName("juan dela cruz"))
        assertEquals("Maria O'Neil-Santos", typePersonName("maria o'neil-santos"))
        assertEquals("Ma. Cristina", typePersonName("ma. cristina"))
        assertEquals("José Peña", typePersonName("josé peña"))
        assertEquals("McDonald", typePersonName("McDonald"))
    }

    @Test
    fun dropsUnderscoresDigitsSymbolsAndDoubleSpaces() {
        assertEquals("Juandela Cruz", typePersonName("juan_dela  cruz9!"))
        assertEquals("Ana", typePersonName("  ana"))
    }
}
