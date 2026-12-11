package com.example.philview_mobile.util

import com.example.philview_mobile.domain.editor.model.Transform3D
import com.example.philview_mobile.domain.editor.model.Vec3
import com.example.philview_mobile.model.ArScaleProfile
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertSame
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File

/**
 * Bench, 2026-09-28: "saved but sizes dont match in placement and in actual ar" -- the editor is
 * right. Both editors draw the floor file and the furniture at their native size (1:1), while AR
 * shrank every house to its scale profile's `targetMeters` (Le Top House: 47 m long drawn at
 * 8.6 m, 18 %), and the furniture, parented to the house, shrank with it. Life size puts the
 * house -- and so the furniture -- back at 1:1.
 */
class ArLifeSizeTest {

    private val profile = ArScaleProfile(targetMeters = 8.6f, minMeters = 5.16f, maxMeters = 13.33f)

    @Test
    fun `life size is the model's largest native dimension`() {
        // Le Top House whole.glb: 47.0 x 11.15 x 21.97 m, so the largest half extent is 23.5.
        assertEquals(47f, lifeSizeMeters(maxHalfExtent = 23.5f)!!, 1e-5f)
    }

    @Test
    fun `an empty or broken bounding box has no life size`() {
        assertNull(lifeSizeMeters(0f))
        assertNull(lifeSizeMeters(-1f))
        assertNull(lifeSizeMeters(Float.NaN))
        assertNull(lifeSizeMeters(Float.POSITIVE_INFINITY))
    }

    @Test
    fun `life size renders at the native size, outside the slider's range`() {
        // 47 m is far past maxMeters; the clamp must not apply, or life size is unreachable.
        assertEquals(47f, resolveArModelSizeMeters(8.6f, profile, lifeSizeMeters = 47f, lifeSize = true), 1e-5f)
    }

    @Test
    fun `a scale model still follows the slider, clamped to the profile`() {
        assertEquals(10f, resolveArModelSizeMeters(10f, profile, lifeSizeMeters = 47f, lifeSize = false), 1e-5f)
        assertEquals(13.33f, resolveArModelSizeMeters(99f, profile, lifeSizeMeters = 47f, lifeSize = false), 1e-5f)
        assertEquals(5.16f, resolveArModelSizeMeters(1f, profile, lifeSizeMeters = 47f, lifeSize = false), 1e-5f)
    }

    @Test
    fun `life size before the model has loaded falls back to the slider`() {
        assertEquals(8.6f, resolveArModelSizeMeters(8.6f, profile, lifeSizeMeters = null, lifeSize = true), 1e-5f)
    }

    @Test
    fun `floor views open at life size, the whole house opens as a scale model`() {
        assertTrue(defaultLifeSize("floor_1"))
        assertTrue(defaultLifeSize("floor_3"))
        assertFalse(defaultLifeSize("whole"))
        assertFalse(defaultLifeSize(""))
    }

    @Test
    fun `the scale reads 1 to 1 at life size`() {
        assertEquals("1:1", formatScaleRatio(renderedMeters = 47f, lifeSizeMeters = 47f))
    }

    @Test
    fun `a scale model reads as one to N`() {
        // 47 m drawn at 8.6 m is 1:5.5 -- the number that explains why the furniture looked small.
        assertEquals("1:5.5", formatScaleRatio(renderedMeters = 8.6f, lifeSizeMeters = 47f))
        assertEquals("1:2", formatScaleRatio(renderedMeters = 10f, lifeSizeMeters = 20f))
        assertEquals("1:12", formatScaleRatio(renderedMeters = 4f, lifeSizeMeters = 47f))
    }

    @Test
    fun `a model drawn larger than life reads as N to 1`() {
        assertEquals("1.5:1", formatScaleRatio(renderedMeters = 12f, lifeSizeMeters = 8f))
    }

    @Test
    fun `no ratio without a life size or a rendered size`() {
        assertNull(formatScaleRatio(renderedMeters = 8f, lifeSizeMeters = null))
        assertNull(formatScaleRatio(renderedMeters = 0f, lifeSizeMeters = 47f))
        assertNull(formatScaleRatio(renderedMeters = Float.NaN, lifeSizeMeters = 47f))
    }

    // --- At life size a storey is a storey tall: floor 3 of Le Top House is 7.08 m up. ---

    private fun at(x: Float, y: Float, z: Float) = Transform3D(position = Vec3(x, y, z))

    @Test
    fun `the focus is the middle of the furniture, on the floor it stands on`() {
        // Le Top House floor 3: three items saved at y 7.081 (the storey's floor surface).
        val focus = resolveLifeSizeFocus(listOf(at(-7.75f, 7.081f, 4.25f), at(-5.75f, 7.081f, 2.25f), at(-6.75f, 7.5f, 3.25f)))!!
        // X is un-mirrored, as AR draws the furniture (GLTFast negated it on import).
        assertEquals(6.75f, focus.x, 1e-5f)
        assertEquals(3.25f, focus.z, 1e-5f)
        // The LOWEST item is the floor: one on a table must not lift the room off the ground.
        assertEquals(7.081f, focus.y, 1e-5f)
    }

    @Test
    fun `no furniture, no focus`() {
        assertNull(resolveLifeSizeFocus(emptyList()))
    }

    @Test
    fun `a broken position is left out rather than dragging the room off to infinity`() {
        val focus = resolveLifeSizeFocus(listOf(at(Float.NaN, 0f, 0f), at(2f, 0.15f, 4f)))!!
        assertEquals(-2f, focus.x, 1e-5f)
        assertEquals(0.15f, focus.y, 1e-5f)
        assertEquals(4f, focus.z, 1e-5f)
        assertNull(resolveLifeSizeFocus(listOf(at(Float.NaN, Float.NaN, Float.NaN))))
    }

    // --- QA #15: switching View Mode must not change the model's size ---

    @Test
    fun `one profile per property - the whole view's, else the first view's`() {
        val whole = ArScaleProfile(targetMeters = 8.6f, minMeters = 5.16f, maxMeters = 13.33f)
        val floor = ArScaleProfile(targetMeters = 7.05f, minMeters = 4.23f, maxMeters = 10.93f)
        assertSame(whole, propertyArScaleProfile(linkedMapOf("floor_1" to floor, "whole" to whole)))
        assertSame(floor, propertyArScaleProfile(linkedMapOf("floor_1" to floor, "floor_2" to whole)))
        assertNull(propertyArScaleProfile(emptyMap()))
    }

    @Test
    fun `the range only widens to take in a carried size`() {
        assertSame(profile, widenScaleProfileToInclude(profile, 8.6f))
        assertSame(profile, widenScaleProfileToInclude(profile, profile.minMeters))
        assertEquals(4f, widenScaleProfileToInclude(profile, 4f).minMeters, 1e-5f)
        assertEquals(profile.maxMeters, widenScaleProfileToInclude(profile, 4f).maxMeters, 1e-5f)
        assertEquals(20f, widenScaleProfileToInclude(profile, 20f).maxMeters, 1e-5f)
        assertSame(profile, widenScaleProfileToInclude(profile, Float.NaN))
        assertSame(profile, widenScaleProfileToInclude(profile, 0f))
    }

    @Test
    fun `whole to a floor keeps the scale ratio`() {
        // The screenshot: Whole drawn at 8.6 m of 47 m (1:5.5). The floor must read 1:5.5 too,
        // not jump to its own 0.82x target (7.1 m, 1:6.7).
        val floor = carryScaleAcrossViewSwitch(8.6f, MeasuredLifeSize("le-top", 47f), "le-top", 44f)
        assertEquals(44f * 8.6f / 47f, floor, 1e-4f)
        assertEquals(formatScaleRatio(8.6f, 47f), formatScaleRatio(floor, 44f))
    }

    @Test
    fun `whole to floor to whole returns the same size`() {
        val floor = carryScaleAcrossViewSwitch(10f, MeasuredLifeSize("p", 47f), "p", 44f)
        val back = carryScaleAcrossViewSwitch(floor, MeasuredLifeSize("p", 44f), "p", 47f)
        assertEquals(10f, back, 1e-4f)
        assertEquals("1:4.7", formatScaleRatio(back, 47f))
    }

    @Test
    fun `a floor with the same footprint keeps the same size`() {
        assertEquals(8.6f, carryScaleAcrossViewSwitch(8.6f, MeasuredLifeSize("p", 47f), "p", 47f), 1e-5f)
    }

    @Test
    fun `carrying at life size stays 1 to 1`() {
        // Life size renders every view at its own native size, whatever the slider holds.
        val carried = carryScaleAcrossViewSwitch(8.6f, MeasuredLifeSize("p", 47f), "p", 44f)
        val rendered = resolveArModelSizeMeters(carried, profile, lifeSizeMeters = 44f, lifeSize = true)
        assertEquals(44f, rendered, 1e-5f)
        assertEquals("1:1", formatScaleRatio(rendered, 44f))
    }

    @Test
    fun `a carried size outside the range is drawn as carried, not clamped`() {
        // 47 m whole at the profile's minimum, then a much smaller model on the same property.
        val carried = carryScaleAcrossViewSwitch(profile.minMeters, MeasuredLifeSize("p", 47f), "p", 30f)
        assertTrue(carried < profile.minMeters)
        val rendered = resolveArModelSizeMeters(
            carried, widenScaleProfileToInclude(profile, carried), lifeSizeMeters = 30f, lifeSize = false
        )
        assertEquals(carried, rendered, 1e-5f)
        assertEquals(formatScaleRatio(profile.minMeters, 47f), formatScaleRatio(rendered, 30f))
    }

    @Test
    fun `the slider range is fixed by the carried size, not by the slider's own value`() {
        // Whole at the profile's minimum, then a smaller model: the carried size is below the range.
        val carried = carryScaleAcrossViewSwitch(profile.minMeters, MeasuredLifeSize("p", 47f), "p", 30f)
        val range = arSliderScaleProfile(profile, carried)
        assertEquals(carried, range.minMeters, 1e-5f)
        assertEquals(profile.maxMeters, range.maxMeters, 1e-5f)
        // Dragging up from it: each value is taken as is against that ONE range, whose lower end is
        // still the carried size -- so the thumb moves, and the carried size can be dragged back to.
        listOf(carried, 4f, profile.minMeters, 9f).forEach { dragged ->
            assertEquals(dragged, resolveArModelSizeMeters(dragged, range, lifeSizeMeters = 30f, lifeSize = false), 1e-5f)
        }
        // Nothing carried yet, or a carried size inside the range: the property's own range.
        assertSame(profile, arSliderScaleProfile(profile, null))
        assertSame(profile, arSliderScaleProfile(profile, 8.6f))
    }

    @Test
    fun `nothing is carried across properties, before a first load, or from an unusable size`() {
        assertEquals(8.6f, carryScaleAcrossViewSwitch(8.6f, MeasuredLifeSize("a", 47f), "b", 20f), 0f)
        assertEquals(8.6f, carryScaleAcrossViewSwitch(8.6f, null, "a", 20f), 0f)
        assertEquals(8.6f, carryScaleAcrossViewSwitch(8.6f, MeasuredLifeSize("a", 47f), "a", null), 0f)
        assertEquals(8.6f, carryScaleAcrossViewSwitch(8.6f, MeasuredLifeSize("a", 0f), "a", 20f), 0f)
        assertEquals(8.6f, carryScaleAcrossViewSwitch(8.6f, MeasuredLifeSize("a", Float.NaN), "a", 20f), 0f)
        assertEquals(8.6f, carryScaleAcrossViewSwitch(8.6f, MeasuredLifeSize("a", 47f), "a", Float.POSITIVE_INFINITY), 0f)
    }

    // ArViewerScreen has no seam (DEVELOPER_GUIDE.md, Screen & Data Pattern), so its wiring is pinned as text,
    // comments stripped (the ModelRevalidationSourceTest arrangement).
    private fun arViewerSource(): String {
        val f = File(
            System.getProperty("user.dir") ?: ".",
            "src/main/java/com/example/philview_mobile/ui/screens/ArViewerScreen.kt"
        )
        assertTrue("ArViewerScreen.kt not found at ${f.absolutePath}", f.exists())
        return f.readText()
            .replace(Regex("/\\*[\\s\\S]*?\\*/"), " ")
            .replace(Regex("//[^\\n]*"), " ")
    }

    private fun String.countOf(needle: String): Int = windowed(needle.length) { it == needle }.count { it }

    @Test
    fun `the opening mode is applied once per property, not on every view switch`() {
        val source = arViewerSource()
        assertEquals(1, source.countOf("defaultLifeSize("))
        assertTrue(source.contains("if (sizeInitializedForPropertyId == selectedPropertyId) return@LaunchedEffect"))
        assertTrue(source.contains("carryScaleAcrossViewSwitch("))
    }

    @Test
    fun `the slider range comes from the carried size, never from the live slider value`() {
        // Widened around `modelSizeMeters`, the range's end followed the thumb on every drag step.
        val source = arViewerSource()
        assertTrue(source.contains("arSliderScaleProfile(propertyScaleProfile, carriedSizeMeters)"))
        assertFalse(source.contains("(propertyScaleProfile, modelSizeMeters)"))
        assertFalse(source.contains("widenScaleProfileToInclude("))
        // Set where the carry lands, cleared with the size on a different property.
        assertTrue(source.contains("carriedSizeMeters = carriedMeters"))
        assertTrue(source.contains("carriedSizeMeters = null"))
    }

    @Test
    fun `the node is still rescaled in exactly one place`() {
        // C34: one effect owns node scale, so scale, rotation and the plane offset never race.
        assertEquals(1, arViewerSource().countOf("scaleToUnitCube("))
    }

    // Slab levels measured from the live GLBs on 2026-10-20 (top height in m to summed slab area).
    private fun slabs(vararg levels: Pair<Float, Float>) =
        levels.map { (top, area) -> FloorSlab(bottomY = top - 0.15f, topY = top, areaSqm = area) }

    private val villaHasenFloor2 = slabs(
        0.2f to 348f, 0.5f to 28f, 0.6f to 69f, 0.7f to 63f, 3.4f to 15f, 3.5f to 40f, 3.6f to 25f, 3.7f to 23f, 3.9f to 99f
    )

    @Test
    fun `life size without furniture stands on the shown storey, not on the ground under it`() {
        // Villa Hasen floor_2 starts at the ground; its room is 3.85 m up.
        assertEquals(3.9f, resolveLifeSizeFloorY(villaHasenFloor2, storey = 2)!!, 1e-4f)
        // Storey 1 is the raised interior floor, not the yard slab at 0.15 m.
        assertEquals(0.6f, resolveLifeSizeFloorY(villaHasenFloor2, storey = 1)!!, 1e-4f)
    }

    @Test
    fun `the whole house stands on its ground, not on parts buried below it`() {
        // Le Top House whole.glb reaches 1.2 m below ground; its biggest low level is the 0.2 m slab.
        val leTopWhole = slabs(0.0f to 1216f, 0.2f to 1352f, 0.3f to 614f, 0.4f to 583f, 4.0f to 443f, 7.2f to 306f, 10.0f to 184f)
        assertEquals(0.2f, resolveLifeSizeFloorY(leTopWhole, storey = null)!!, 1e-4f)
    }

    @Test
    fun `an upper storey is the biggest level near its expected height`() {
        // Le Top House floor_3: furniture there stands at 7.08 m.
        val leTopFloor3 = slabs(0.0f to 1216f, 0.2f to 1352f, 4.0f to 411f, 4.1f to 408f, 6.8f to 45f, 7.0f to 43f, 7.1f to 109f, 7.2f to 522f, 9.7f to 36f)
        assertEquals(7.2f, resolveLifeSizeFloorY(leTopFloor3, storey = 3)!!, 1e-4f)
        // Malolos Home II floor_2: a tall house whose small high slabs must not win.
        val malolosFloor2 = slabs(0.0f to 969f, 0.2f to 2355f, 0.4f to 149f, 2.4f to 145f, 3.3f to 183f, 3.5f to 161f, 4.4f to 27f, 6.3f to 37f)
        assertEquals(3.3f, resolveLifeSizeFloorY(malolosFloor2, storey = 2)!!, 1e-4f)
    }

    @Test
    fun `no usable slab keeps the old lowest-point seat`() {
        assertNull(resolveLifeSizeFloorY(emptyList(), storey = 1))
        // Thick boxes (walls) and tiny ones are not floors.
        assertNull(resolveLifeSizeFloorY(listOf(FloorSlab(0f, 3f, 40f), FloorSlab(0f, 0.1f, 2f)), storey = null))
        // Storey 2 with nothing near its height: null rather than a guess.
        assertNull(resolveLifeSizeFloorY(slabs(0.2f to 300f), storey = 2))
    }
}
