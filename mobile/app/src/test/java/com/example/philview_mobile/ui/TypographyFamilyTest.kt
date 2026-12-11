package com.example.philview_mobile.ui

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File

/**
 * Pins that every Material 3 text style names a font family, and that the bundled Plex files
 * the scale asks for actually exist.
 *
 * ## Why a test for a typeface
 *
 * `Type.kt` already carries the scar this guards. An earlier version defined **eight** of the
 * fifteen M3 styles, so the other seven fell through to Material's stock scale and the app
 * rendered two type systems at once — sloppy without being obviously broken, which is why it
 * lasted. Bundling IBM Plex reopens exactly that failure one level down: a style with no
 * `fontFamily` silently falls back to Roboto, so a single missed entry means the app quietly
 * ships a mix of Plex and Roboto with nothing failing.
 *
 * The same shape bit the web side twice in one day — a font token that resolved to nothing while
 * vitest, tsc and eslint all stayed green — so this is the Android end of a lesson already paid
 * for once.
 *
 * ## Why it reads the source rather than the `Typography` object
 *
 * Constructing `Typography` here would drag the Compose Material3 runtime into a plain JVM unit
 * test for no benefit: the thing at risk is a **missing assignment in the source**, which text
 * inspection detects directly. It is the same reasoning as the web suite's rules tests, which
 * parse `firestore.rules` rather than importing the modules that depend on it.
 *
 * **Comments are stripped first, and a control test proves the stripper works** — `Type.kt`'s own
 * documentation quotes `FontFamily.Default` twice while explaining why none is left, so a naive
 * search would fail on the prose written by the very change it is guarding.
 */
class TypographyFamilyTest {

    private val moduleDir = File(System.getProperty("user.dir") ?: ".")

    /**
     * Just the `Typography(...)` scale, with everything after its closing paren dropped.
     *
     * Type.kt also declares `figure()`, which legitimately names the mono family OUTSIDE the
     * scale. Counting `fontFamily = ` across the whole file counted that too and asserted 16 of
     * 15 -- the shortcut had only ever agreed because nothing else in the file named a family.
     */
    private fun typographyBlock(): String =
        stripComments(typeSource)
            .replace("\r\n", "\n")
            .substringAfter("val Typography = Typography(")
            .substringBefore("\n)")

    private val typeSource: String by lazy {
        val f = File(moduleDir, "src/main/java/com/example/philview_mobile/ui/theme/Type.kt")
        assertTrue("Type.kt not found at ${f.absolutePath}", f.exists())
        f.readText()
    }

    private fun stripComments(source: String): String =
        source
            .replace(Regex("/\\*[\\s\\S]*?\\*/"), " ")
            .replace(Regex("//[^\\n]*"), " ")

    @Test
    fun `control - the stripper really removes a family named only in prose`() {
        // Without this, a broken stripper and a clean file look identical from the outside.
        assertEquals(0, stripComments("/* uses FontFamily.Default */").countOf("FontFamily.Default"))
        assertEquals(0, stripComments("// FontFamily.Default was here").countOf("FontFamily.Default"))
        assertEquals(1, stripComments("val x = FontFamily.Default").countOf("FontFamily.Default"))
    }

    private fun String.countOf(needle: String) = split(needle).size - 1

    @Test
    fun `no text style falls back to the platform default family`() {
        val code = stripComments(typeSource)
        assertEquals(
            "A style with no fontFamily silently renders in Roboto while the rest render in Plex.",
            0,
            code.countOf("FontFamily.Default"),
        )
    }

    @Test
    fun `every one of the fifteen styles assigns a family explicitly`() {
        // SCOPED TO THE SCALE, not the file. This counted `fontFamily = ` across all of Type.kt
        // until 2026-09-15, when the `figure()` helper added a sixteenth -- a legitimate one that
        // is not a style definition -- and turned this red. The invariant was always about the
        // Typography block; the whole-file count was a shortcut that happened to agree while
        // nothing else in the file named a family.
        val code = typographyBlock()
        val styles = code.countOf(" = TextStyle(")
        val families = code.countOf("fontFamily = ")
        assertEquals("Expected all fifteen M3 styles to still be defined", 15, styles)
        assertEquals(
            "Every TextStyle must name its family; $families of $styles do.",
            styles,
            families,
        )
    }

    @Test
    fun `display and headline take the condensed cut, matching web's font-display`() {
        // Scoped for the same reason as above: `figure()` names the mono family outside the scale.
        val code = typographyBlock()
        // Six styles: displayLarge/Medium/Small and headlineLarge/Medium/Small. Web puts
        // `font-display` (Plex Sans Condensed) on page and section headings and nothing else.
        assertEquals(6, code.countOf("fontFamily = PlexCondensed"))
        assertEquals(9, code.countOf("fontFamily = PlexSans"))
    }

    @Test
    fun `every font file the scale references is actually bundled`() {
        // The failure this catches is loud at runtime but invisible at compile time on the
        // other side of the wire: a renamed or dropped .ttf leaves an unresolved resource.
        val fontDir = File(moduleDir, "src/main/res/font")
        assertTrue("res/font is missing at ${fontDir.absolutePath}", fontDir.isDirectory)

        val referenced = Regex("R\\.font\\.(\\w+)")
            .findAll(stripComments(typeSource))
            .map { it.groupValues[1] }
            .toSortedSet()

        assertTrue("Type.kt references no bundled fonts at all", referenced.isNotEmpty())
        for (name in referenced) {
            val file = File(fontDir, "$name.ttf")
            assertTrue("R.font.$name is referenced but $name.ttf is not bundled", file.isFile)
            assertTrue("$name.ttf is empty", file.length() > 0)
        }
    }

    @Test
    fun `bundled fonts are real TrueType files, not HTML error pages`() {
        // They were downloaded rather than authored here. A redirect or a 404 body saved to
        // disk is still a file of plausible size -- the magic bytes are what make it a font.
        // Same check discipline as `GlbValidation`'s header test.
        val fontDir = File(moduleDir, "src/main/res/font")
        val fonts = fontDir.listFiles { f -> f.name.endsWith(".ttf") }.orEmpty()
        assertTrue("no .ttf files found in res/font", fonts.isNotEmpty())
        for (f in fonts) {
            val magic = f.inputStream().use { s -> ByteArray(4).also { s.read(it) } }
            assertEquals(
                "${f.name} does not start with the TrueType magic 00 01 00 00",
                "00010000",
                magic.joinToString("") { b -> "%02x".format(b) },
            )
        }
    }

    @Test
    fun `the OFL licence ships with the fonts`() {
        // IBM Plex is SIL OFL 1.1; redistributing the binaries carries the licence with them.
        // It sits outside res/font because that directory accepts only font resources and XML.
        val licence = File(moduleDir.parentFile, "licenses/LICENSE-IBM-Plex.txt")
        assertTrue("licenses/LICENSE-IBM-Plex.txt is missing", licence.isFile)
        assertTrue(
            "licence file does not look like the SIL Open Font License",
            licence.readText().contains("SIL Open Font License"),
        )
    }

    @Test
    fun `the figure helper exists, uses the mono cut, and sets tabular digits`() {
        // The Android counterpart of web's `figure` utility. Both halves matter: the mono FAMILY,
        // and `tnum`, which is the part that actually aligns a column by forcing one advance width
        // per digit. Plex Mono is monospaced anyway, so tnum is belt-and-braces there -- it is in
        // the helper because it also does real work wherever a proportional face is inherited.
        val src = File("src/main/java/com/example/philview_mobile/ui/theme/Type.kt").readText()
        assertTrue("figure() should exist in Type.kt", src.contains("fun TextStyle.figure()"))
        assertTrue("figure() should use the mono family", src.contains("fontFamily = PhilviewMonoFamily"))
        assertTrue("figure() should set tabular digits", src.contains("fontFeatureSettings = \"tnum\""))
    }

    @Test
    fun `figure has real callers, on the surfaces that show money`() {
        // The failure this guards is web's, exactly: `--font-mono` was defined and had ZERO
        // authored callers for a day while every figure rendered in the proportional face, with
        // every static check green throughout. A token nothing calls renders nowhere.
        //
        // Asserts presence rather than a count, deliberately -- pinning "these five files" would
        // make every ordinary UI edit a test edit, and the invariant is "this is wired to
        // something real", not a particular set.
        val ui = File("src/main/java/com/example/philview_mobile/ui")
        val callers = ui.walkTopDown()
            .filter { it.isFile && it.extension == "kt" && it.name != "Type.kt" }
            .filter { it.readText().contains(".figure()") }
            .map { it.name }
            .toList()
        assertTrue("figure() has no callers outside Type.kt", callers.isNotEmpty())
        // The balance is the surface the whole idea was chosen for, and a price is what a customer
        // most often compares against another price.
        assertTrue("BalanceScreen should draw its amounts as figures",
            callers.any { it == "BalanceScreen.kt" })
        assertTrue("a property price should be a figure",
            callers.any { it == "PropertyCard.kt" || it == "PropertiesScreen.kt" })
    }

    @Test
    fun `control - the caller scan can actually come back empty`() {
        // Without this, a broken walk and a healthy codebase look identical from the outside.
        val ui = File("src/main/java/com/example/philview_mobile/ui")
        val nonsense = ui.walkTopDown()
            .filter { it.isFile && it.extension == "kt" }
            .filter { it.readText().contains(".thisIsNotARealHelper()") }
            .toList()
        assertTrue("the scan should find nothing for a string that does not exist", nonsense.isEmpty())
    }
}
