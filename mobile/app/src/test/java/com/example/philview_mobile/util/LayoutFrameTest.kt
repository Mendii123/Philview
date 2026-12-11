package com.example.philview_mobile.util

import com.example.philview_mobile.domain.editor.model.FloorFrameConvention
import com.example.philview_mobile.domain.editor.model.FloorLayoutDocument
import com.example.philview_mobile.domain.editor.model.FloorModel
import com.example.philview_mobile.domain.editor.model.FurniturePlacement
import com.example.philview_mobile.domain.editor.model.OrphanedPlacementDocument
import com.example.philview_mobile.domain.editor.model.PLACEMENT_FRAME_FLOOR_FILE
import com.example.philview_mobile.domain.editor.model.PLACEMENT_FRAME_LEGACY
import com.example.philview_mobile.domain.editor.model.PropertyLayoutDocument
import com.example.philview_mobile.domain.editor.model.Transform3D
import com.example.philview_mobile.domain.editor.model.Vec3
import java.nio.ByteBuffer
import java.nio.ByteOrder
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertSame
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * B82: saved placements live in the FLOOR FILE's own glTF frame (X mirrored as Unity does), and
 * layouts written by a B75 build are converted to it when they are READ.
 *
 * The fixtures are production values, not invented ones: the Le Top House trio is the only saved
 * data in production that B75 ever shifted, and the Villa Hasen pair is data on floors where B75
 * never fired. The web repo's `layoutFrame.test.ts` pins the same literals -- there is no build-time
 * link between the two copies, so the tests on each side are the link.
 */
class LayoutFrameTest {

    // ---- the frozen constants ------------------------------------------------------------------

    @Test
    fun `the B75 cutover is a301f40's commit time, pinned by value`() {
        // 2026-09-09T15:12:10Z. A different number silently re-classifies saved furniture.
        assertEquals(1_788_966_730_000L, LEGACY_B75_CUTOVER_EPOCH_MS)
    }

    @Test
    fun `the legacy shift table is frozen to the one property B75 ever moved`() {
        assertEquals(setOf(LE_TOP_HOUSE), LEGACY_B75_SHIFT_BY_FLOOR.keys)
        assertEquals(
            mapOf("floor_1" to 1.200333f, "floor_2" to 1.200333f, "floor_3" to 1.200333f),
            LEGACY_B75_SHIFT_BY_FLOOR.getValue(LE_TOP_HOUSE)
        )
    }

    @Test
    fun `a pair missing from the table has no shift, whatever its live asset says`() {
        // The critic's amendment: the shift is NEVER re-derived from a GLB, because a re-upload can
        // change a live asset long after the placement was saved against the old one.
        assertEquals(0f, legacyB75ShiftFor(VILLA_HASEN, "floor_1")!!, 0f)
        assertEquals(0f, legacyB75ShiftFor(LE_TOP_HOUSE, "whole")!!, 0f)
        assertEquals(1.200333f, legacyB75ShiftFor(LE_TOP_HOUSE, "floor_3")!!, 0f)
    }

    @Test
    fun `a blank floor on a shifted property cannot be resolved`() {
        assertNull(legacyB75ShiftFor(LE_TOP_HOUSE, ""))
    }

    // ---- normalizeLayoutToFloorFileFrame -------------------------------------------------------

    @Test
    fun `converts the production Le Top House layout and stamps it`() {
        val result = normalizeLayoutToFloorFileFrame(leTopHouseLayout())

        val ys = result.document.floors.single().placements.associate {
            it.placementId to it.localTransform.position.y
        }
        // The chair predates B75 and is already in the file frame; stool and desk were saved 67
        // minutes after the merge, 1.200333 above the deck they were placed on.
        assertEquals(7.081001f, ys.getValue(CHAIR), 1e-5f)
        assertEquals(7.080999f, ys.getValue(STOOL), 1e-5f)
        assertEquals(7.081001f, ys.getValue(DESK), 1e-5f)
        assertEquals(setOf(STOOL, DESK), result.convertedPlacementIds)
        assertTrue(result.unresolved.isEmpty())
        assertEquals(PLACEMENT_FRAME_FLOOR_FILE, result.document.placementFrame)
        assertEquals(2, result.document.schemaVersion)
    }

    @Test
    fun `conversion moves only y`() {
        val stool = normalizeLayoutToFloorFileFrame(leTopHouseLayout())
            .document.floors.single().placements.single { it.placementId == STOOL }

        assertEquals(-6.0f, stool.localTransform.position.x, 0f)
        assertEquals(3.25f, stool.localTransform.position.z, 0f)
    }

    @Test
    fun `normalizing twice equals normalizing once`() {
        val once = normalizeLayoutToFloorFileFrame(leTopHouseLayout()).document
        val twice = normalizeLayoutToFloorFileFrame(once)

        assertEquals(once, twice.document)
        assertTrue(twice.convertedPlacementIds.isEmpty())
    }

    @Test
    fun `a floor-file document is never touched, even with post-cutover placements`() {
        val stamped = leTopHouseLayout().copy(schemaVersion = 2, placementFrame = PLACEMENT_FRAME_FLOOR_FILE)

        val result = normalizeLayoutToFloorFileFrame(stamped)

        assertSame(stamped, result.document)
        assertTrue(result.convertedPlacementIds.isEmpty())
    }

    @Test
    fun `a post-cutover placement at y exactly zero is the floor root, not a mesh hit, and is untouched`() {
        val layout = layout(
            LE_TOP_HOUSE,
            "floor_3" to listOf(placement("zero", y = 0f, createdAt = STOOL_CREATED))
        )

        val result = normalizeLayoutToFloorFileFrame(layout)

        assertEquals(0f, result.document.floors.single().placements.single().localTransform.position.y, 0f)
        assertTrue(result.convertedPlacementIds.isEmpty())
    }

    @Test
    fun `a pre-cutover placement is untouched`() {
        val layout = layout(
            LE_TOP_HOUSE,
            "floor_3" to listOf(placement("early", y = 7.081001f, createdAt = LEGACY_B75_CUTOVER_EPOCH_MS - 1L))
        )

        val result = normalizeLayoutToFloorFileFrame(layout)

        assertEquals(7.081001f, result.document.floors.single().placements.single().localTransform.position.y, 0f)
    }

    @Test
    fun `the Villa Hasen layout, where B75 never fired, is untouched`() {
        val layout = layout(
            VILLA_HASEN,
            "floor_1" to listOf(
                placement("41bb8831", y = 0.6500008f, createdAt = 1_787_396_220_000L),
                placement("afa89a25", y = 0.6411f, createdAt = LEGACY_B75_CUTOVER_EPOCH_MS + 1L)
            )
        )

        val result = normalizeLayoutToFloorFileFrame(layout)

        val ys = result.document.floors.single().placements.map { it.localTransform.position.y }
        assertEquals(listOf(0.6500008f, 0.6411f), ys)
        assertTrue(result.convertedPlacementIds.isEmpty())
        // Still stamped: every placement in it IS in the floor-file frame.
        assertEquals(PLACEMENT_FRAME_FLOOR_FILE, result.document.placementFrame)
    }

    @Test
    fun `orphaned placements are converted by their original floor`() {
        val orphan = placement("orphan", y = 8.281332f, createdAt = STOOL_CREATED, floorId = "floor_3")
        val layout = layout(LE_TOP_HOUSE).copy(
            orphanedPlacements = listOf(
                OrphanedPlacementDocument(originalFloorId = "floor_3", placement = orphan, reason = "floor removed")
            )
        )

        val result = normalizeLayoutToFloorFileFrame(layout)

        assertEquals(
            7.080999f,
            result.document.orphanedPlacements.single().placement.localTransform.position.y,
            1e-5f
        )
        assertEquals(setOf("orphan"), result.convertedPlacementIds)
    }

    @Test
    fun `an orphan's original floor wins over the floor its placement names`() {
        // The shift belongs to the floor file the placement was saved against, which is what
        // originalFloorId records; the placement's own floorId is only a fallback when it is blank.
        val shiftedOriginal = OrphanedPlacementDocument(
            originalFloorId = "floor_3",
            placement = placement("was-floor-3", y = 8.281332f, createdAt = STOOL_CREATED, floorId = "floor_9"),
            reason = "floor removed"
        )
        val unshiftedOriginal = OrphanedPlacementDocument(
            originalFloorId = "floor_9",
            placement = placement("was-floor-9", y = 8.281332f, createdAt = STOOL_CREATED, floorId = "floor_3"),
            reason = "floor removed"
        )
        val layout = layout(LE_TOP_HOUSE).copy(orphanedPlacements = listOf(shiftedOriginal, unshiftedOriginal))

        val result = normalizeLayoutToFloorFileFrame(layout)

        val ys = result.document.orphanedPlacements.associate {
            it.placement.placementId to it.placement.localTransform.position.y
        }
        assertEquals(7.080999f, ys.getValue("was-floor-3"), 1e-5f)
        assertEquals(8.281332f, ys.getValue("was-floor-9"), 0f)
        assertEquals(setOf("was-floor-3"), result.convertedPlacementIds)
    }

    @Test
    fun `a placement whose shift is unknown is reported and held back, never stamped unconverted`() {
        val layout = layout(
            LE_TOP_HOUSE,
            "floor_3" to listOf(
                placement(STOOL, y = 8.281332f, createdAt = STOOL_CREATED),
                placement(CHAIR, y = 7.081001f, createdAt = CHAIR_CREATED)
            )
        )

        val result = normalizeLayoutToFloorFileFrame(layout) { _, _ -> null }

        assertEquals(listOf(STOOL), result.unresolved.map { it.placement.placementId })
        assertEquals(setOf("floor_3"), result.unresolvedFloorIds)
        // The stamped document may only hold values that really are in the floor-file frame, so
        // the unresolved stool is carried beside it, unconverted, rather than inside it.
        assertEquals(listOf(CHAIR), result.document.floors.single().placements.map { it.placementId })
        assertEquals(8.281332f, result.unresolved.single().placement.localTransform.position.y, 0f)
    }

    @Test
    fun `an orphan with no floor on a shifted property is unresolved`() {
        val orphan = placement("lost", y = 8.281332f, createdAt = STOOL_CREATED, floorId = "")
        val layout = layout(LE_TOP_HOUSE).copy(
            orphanedPlacements = listOf(OrphanedPlacementDocument(originalFloorId = "", placement = orphan, reason = "x"))
        )

        val result = normalizeLayoutToFloorFileFrame(layout)

        assertEquals(1, result.unresolved.size)
        assertTrue(result.unresolved.single().isOrphan)
        assertTrue(result.document.orphanedPlacements.isEmpty())
    }

    // ---- what AR counts as "couldn't be shown" -------------------------------------------------

    /**
     * Contract item 7: a placement the normalizer could not convert is never rendered unconverted,
     * so AR must count it in the replay notice -- but only when it belongs to the view on screen,
     * and never for an orphan, which AR does not render at all.
     */
    @Test
    fun `AR counts unresolved placements only in the view that would have shown them`() {
        val unresolved = listOf(
            UnresolvedFramePlacement("floor_3", placement("a", y = 8.2f, createdAt = STOOL_CREATED), isOrphan = false),
            UnresolvedFramePlacement("floor_3", placement("b", y = 8.2f, createdAt = STOOL_CREATED), isOrphan = false),
            UnresolvedFramePlacement("floor_1", placement("c", y = 1.9f, createdAt = STOOL_CREATED), isOrphan = false),
            UnresolvedFramePlacement("", placement("d", y = 1.9f, createdAt = STOOL_CREATED), isOrphan = true)
        )

        assertEquals(2, countUnresolvedFramePlacementsInView(unresolved, "floor_3"))
        assertEquals(0, countUnresolvedFramePlacementsInView(unresolved, "floor_2"))
        assertEquals(3, countUnresolvedFramePlacementsInView(unresolved, "whole"))
        assertEquals(0, countUnresolvedFramePlacementsInView(emptyList(), "whole"))
    }

    // ---- readGlbFrameInfo ----------------------------------------------------------------------

    @Test
    fun `pushes the accessor box through a root rotated -90 degrees about X, as Le Top House is`() {
        val info = readGlbFrameInfo(
            glb(
                nodes = """[{"rotation":[-0.7071067811706742,0,0,0.7071067812024209],"mesh":0}]""",
                accessors = """[${accessor("[-1,-2,-3]", "[4,5,6]")}]"""
            )
        )

        assertNotNull(info)
        // (x, y, z) -> (x, z, -y)
        assertVec(Vec3(-1f, -3f, -5f), info!!.min)
        assertVec(Vec3(4f, 6f, 2f), info.max)
    }

    @Test
    fun `uses the eight corners of the accessor box, not the vertex extremes`() {
        // A child spun 45 degrees about Y: the box of a +-1 square's corners is +-sqrt(2) wide.
        // That is Unity's CalculateLocalRendererBounds rule, which is what B75 measured.
        val info = readGlbFrameInfo(
            glb(
                nodes = """[{"children":[1]},{"rotation":[0,0.38268343236,0,0.92387953251],"mesh":0}]""",
                accessors = """[${accessor("[-1,0,-1]", "[1,1,1]")}]"""
            )
        )!!

        assertEquals(-1.4142135f, info.min.x, 1e-4f)
        assertEquals(1.4142135f, info.max.z, 1e-4f)
        assertEquals(0f, info.min.y, 1e-6f)
        assertEquals(1f, info.max.y, 1e-6f)
    }

    @Test
    fun `composes a parent translation with a child column-major matrix`() {
        val info = readGlbFrameInfo(
            glb(
                nodes = """[{"translation":[10,2,0],"children":[1]},""" +
                    """{"matrix":[2,0,0,0, 0,2,0,0, 0,0,2,0, 0,1,0,1],"mesh":0}]""",
                accessors = """[${accessor("[0,0,0]", "[1,1,1]")}]"""
            )
        )!!

        assertVec(Vec3(10f, 3f, 0f), info.min)
        assertVec(Vec3(12f, 5f, 2f), info.max)
    }

    @Test
    fun `reads the scene the file names as its default`() {
        val info = readGlbFrameInfo(
            glb(
                nodes = """[{"translation":[100,0,0],"mesh":0},{"mesh":0}]""",
                accessors = """[${accessor("[0,0,0]", "[1,1,1]")}]""",
                scenes = """"scene":1,"scenes":[{"nodes":[0]},{"nodes":[1]}],"""
            )
        )!!

        assertEquals(0f, info.min.x, 1e-6f)
    }

    @Test
    fun `falls back to every root node when the file declares no scenes`() {
        val info = readGlbFrameInfo(
            glb(
                nodes = """[{"translation":[0,-2,0],"children":[1]},{"mesh":0}]""",
                accessors = """[${accessor("[0,0,0]", "[1,1,1]")}]""",
                scenes = ""
            )
        )!!

        // Node 1 is a child, so it must be visited once, through its parent: visited again as a
        // root it would add an unshifted box reaching up to y=1.
        assertEquals(-2f, info.min.y, 1e-6f)
        assertEquals(-1f, info.max.y, 1e-6f)
    }

    @Test
    fun `skips an accessor with no min and max`() {
        val info = readGlbFrameInfo(
            glb(
                nodes = """[{"mesh":0},{"mesh":1}]""",
                accessors = """[{"componentType":5126,"count":3,"type":"VEC3"},${accessor("[0,0,0]", "[1,1,1]")}]""",
                meshes = """[{"primitives":[{"attributes":{"POSITION":0}}]},""" +
                    """{"primitives":[{"attributes":{"POSITION":1}}]}]""",
                scenes = """"scene":0,"scenes":[{"nodes":[0,1]}],"""
            )
        )!!

        assertVec(Vec3(0f, 0f, 0f), info.min)
    }

    @Test
    fun `returns null for bytes that are not a GLB and for a GLB with no geometry`() {
        assertNull(readGlbFrameInfo("<!DOCTYPE html><html></html>".toByteArray()))
        assertNull(readGlbFrameInfo(glb(nodes = """[{}]""", accessors = "[]")))
    }

    @Test
    fun `reads a little-endian ByteBuffer without disturbing its position`() {
        val buffer = ByteBuffer.wrap(
            glb(nodes = """[{"mesh":0}]""", accessors = """[${accessor("[0,0,0]", "[1,1,1]")}]""")
        )

        assertNotNull(readGlbFrameInfo(buffer))
        assertEquals(0, buffer.position())
    }

    // ---- resolveWholeFrameOffset ---------------------------------------------------------------

    /**
     * Accessor-box bounds of the production GLBs (2026-09-26 survey), against the offsets an
     * independent method -- exact matching of identical mesh instances between the two files --
     * measured. The rule has to agree with that oracle, not merely with itself.
     */
    @Test
    fun `the bbox rule agrees with mesh-instance matching on the production files`() {
        val cases = listOf(
            // Villa Hasen floor_1
            Triple(frame(-6.530497f, 0f, -9.236441f, 7.469504f, 3.9995f, 13.763561f),
                frame(-6.828584f, 0f, -10.574433f, 7.171417f, 8.05f, 12.425568f),
                Vec3(-0.298f, 0f, -1.338f)),
            // Malolos Home II floor_1: re-origined in y as well
            Triple(frame(-20.6048f, 0.199702f, -10.965012f, 21.20338f, 4.940512f, 19.415107f),
                frame(-22.67406f, 0f, -13.49541f, 19.13412f, 11.0f, 16.884709f),
                Vec3(-2.069f, -0.200f, -2.530f)),
            // Zulueta House floor_1 and floor_2 (whole.glb lifted to y=+1.3235)
            Triple(frame(-17.942409f, 0f, -12.958256f, 21.676142f, 4.812222f, 11.404265f),
                frame(-19.576354f, 1.323476f, -8.777632f, 20.042196f, 10.535363f, 15.58489f),
                Vec3(-1.634f, 1.323f, 4.181f)),
            Triple(frame(-20.298874f, 0f, -13.647691f, 19.319679f, 7.358017f, 10.714832f),
                frame(-19.576354f, 1.323476f, -8.777632f, 20.042196f, 10.535363f, 15.58489f),
                Vec3(0.723f, 1.323f, 4.870f)),
            // Oakwood Quartz Mansion floor_1
            Triple(frame(-7.082621f, 0f, -11.430674f, 7.433542f, 3.287f, 10.569327f),
                frame(-7.058627f, 0f, -11.181602f, 7.457536f, 8.287f, 10.818398f),
                Vec3(0.024f, 0f, 0.249f)),
            // Le Top House floor_3: one shared building frame
            Triple(frame(-24.000001f, -1.200333f, -9.547645f, 23.000001f, 9.931f, 12.419844f),
                frame(-24.000001f, -1.200333f, -9.547645f, 23.000001f, 9.95f, 12.419844f),
                Vec3(0f, 0f, 0f))
        )

        cases.forEach { (floor, whole, expected) ->
            val offset = resolveWholeFrameOffset(floor, whole)
            assertNotNull(offset)
            assertVec(expected, offset!!, tolerance = 1e-3f)
        }
    }

    @Test
    fun `refuses rather than guesses when the footprints disagree`() {
        // Tierra Vista floor_1 against a whole.glb inflated by a stray 44.8-long plane.
        val floor1 = frame(-9.273595f, 0f, -9.773055f, 7.856973f, 3.5f, 7.177772f)
        val whole = frame(-8.732781f, 0f, -34.809242f, 8.63242f, 8.6f, 10.017065f)

        assertNull(resolveWholeFrameOffset(floor1, whole))
    }

    @Test
    fun `refuses when either horizontal extent disagrees, not only both`() {
        val floor = frame(0f, 0f, 0f, 10f, 3f, 20f)

        assertNull(resolveWholeFrameOffset(floor, frame(0f, 0f, 0f, 10.5f, 8f, 20f)))
        assertNull(resolveWholeFrameOffset(floor, frame(0f, 0f, 0f, 10f, 8f, 20.5f)))
        assertNotNull(resolveWholeFrameOffset(floor, frame(1f, 0f, 1f, 11.005f, 8f, 21.005f)))
    }

    // ---- resolveWholeViewFrameOffset -----------------------------------------------------------

    @Test
    fun `a generated model uses the bbox rule and never levelIndex times 3_2`() {
        val floor2 = floorModel("floor_2", levelIndex = 1, elevation = 3.2f)
        val same = frame(0f, 0f, 0f, 10f, 7f, 10f)

        val offset = resolveWholeViewFrameOffset(floor2, FloorFrameConvention.CUMULATIVE_CUT, same, same)

        assertVec(Vec3(0f, 0f, 0f), offset!!)
    }

    @Test
    fun `an explicit wholeFrameOffset wins over the bbox rule`() {
        val floor1 = floorModel("floor_1", wholeFrameOffset = Vec3(0.747f, 0f, 0.412f))

        val offset = resolveWholeViewFrameOffset(floor1, FloorFrameConvention.CUMULATIVE_CUT, null, null)

        assertVec(Vec3(0.747f, 0f, 0.412f), offset!!)
        assertTrue(!wholeViewNeedsGlbBounds(floor1, FloorFrameConvention.CUMULATIVE_CUT))
    }

    @Test
    fun `the whole floor of a whole-only property is already in the whole frame`() {
        val whole = floorModel("whole")

        assertVec(Vec3(0f, 0f, 0f), resolveWholeViewFrameOffset(whole, FloorFrameConvention.CUMULATIVE_CUT, null, null)!!)
        assertTrue(!wholeViewNeedsGlbBounds(whole, FloorFrameConvention.CUMULATIVE_CUT))
    }

    @Test
    fun `a generated floor with unreadable bounds is unresolved`() {
        val floor2 = floorModel("floor_2", levelIndex = 1, elevation = 3.2f)

        assertTrue(wholeViewNeedsGlbBounds(floor2, FloorFrameConvention.CUMULATIVE_CUT))
        assertNull(resolveWholeViewFrameOffset(floor2, FloorFrameConvention.CUMULATIVE_CUT, null, frame(0f, 0f, 0f, 1f, 1f, 1f)))
    }

    @Test
    fun `an editor-spec floor keeps its elevation and never uses the bbox rule`() {
        // A spec floor authored at its own origin: t.y must be its declared elevation, 3.0,
        // where the bbox rule on two same-footprint files would have said ~0.
        val specFloor = floorModel("floor_2", levelIndex = 1, elevation = 3.0f)
        val same = frame(0f, 0f, 0f, 10f, 3f, 10f)

        val offset = resolveWholeViewFrameOffset(specFloor, FloorFrameConvention.EDITOR_SPEC, same, same)

        assertVec(Vec3(0f, 3.0f, 0f), offset!!)
        assertTrue(!wholeViewNeedsGlbBounds(specFloor, FloorFrameConvention.EDITOR_SPEC))
    }

    @Test
    fun `an editor-spec floor adds its declared offset to its elevation`() {
        val specFloor = floorModel("floor_2", elevation = 3.0f, wholeFrameOffset = Vec3(0.5f, 0.1f, -0.25f))

        val offset = resolveWholeViewFrameOffset(specFloor, FloorFrameConvention.EDITOR_SPEC, null, null)

        assertVec(Vec3(0.5f, 3.1f, -0.25f), offset!!)
    }

    // ---- parseWholeFrameOffset -----------------------------------------------------------------

    @Test
    fun `parses an arModels wholeFrameOffset map of numbers`() {
        assertVec(Vec3(0.747f, 0f, 0.412f), parseWholeFrameOffset(mapOf("x" to 0.747, "y" to 0L, "z" to 0.412))!!)
    }

    @Test
    fun `an incomplete or non-numeric wholeFrameOffset is absent, not zero`() {
        // Zero would be a confident claim that the frames coincide; absent falls back to the rule.
        assertNull(parseWholeFrameOffset(null))
        assertNull(parseWholeFrameOffset(mapOf("x" to 1.0, "z" to 2.0)))
        assertNull(parseWholeFrameOffset(mapOf("x" to "1", "y" to 0, "z" to 0)))
        assertNull(parseWholeFrameOffset(mapOf("x" to Double.NaN, "y" to 0, "z" to 0)))
        assertNull(parseWholeFrameOffset("0.7,0,0.4"))
    }

    // ---- fixtures ------------------------------------------------------------------------------

    private companion object {
        const val LE_TOP_HOUSE = "nxgNe4jtnKj8TmQA9r1o"
        const val VILLA_HASEN = "faquGAMpwTg9C8LnfQCE"
        const val CHAIR = "6f76df44"
        const val STOOL = "d7b9894e"
        const val DESK = "2eb25924"
        const val CHAIR_CREATED = 1_788_552_069_000L // 2026-09-04T20:01:09Z
        const val STOOL_CREATED = 1_788_970_984_000L // 2026-09-09T16:23:04Z
        const val DESK_CREATED = 1_788_970_987_000L  // 2026-09-09T16:23:07Z
    }

    private fun placement(
        id: String,
        y: Float,
        createdAt: Long,
        x: Float = 0f,
        z: Float = 0f,
        floorId: String = "floor_3"
    ) = FurniturePlacement(
        placementId = id,
        furnitureId = "f-$id",
        floorId = floorId,
        localTransform = Transform3D(position = Vec3(x, y, z)),
        createdAtEpochMs = createdAt,
        updatedAtEpochMs = createdAt
    )

    private fun layout(propertyId: String, vararg floors: Pair<String, List<FurniturePlacement>>) =
        PropertyLayoutDocument(
            layoutId = "owner::$propertyId",
            propertyId = propertyId,
            propertyAssetVersion = 1,
            lastActiveFloorId = floors.firstOrNull()?.first ?: "floor_1",
            createdAtEpochMs = 0L,
            updatedAtEpochMs = 0L,
            floors = floors.map { (floorId, placements) ->
                FloorLayoutDocument(floorId = floorId, updatedAtEpochMs = 0L, placements = placements)
            }
        ).also { assertEquals(PLACEMENT_FRAME_LEGACY, it.placementFrame) }

    private fun leTopHouseLayout() = layout(
        LE_TOP_HOUSE,
        "floor_3" to listOf(
            placement(CHAIR, x = -7.75f, y = 7.081001f, z = 4.25f, createdAt = CHAIR_CREATED),
            placement(STOOL, x = -6.0f, y = 8.281332f, z = 3.25f, createdAt = STOOL_CREATED),
            placement(DESK, x = -6.75f, y = 8.281334f, z = 3.25f, createdAt = DESK_CREATED)
        )
    )

    private fun floorModel(
        floorId: String,
        levelIndex: Int = 0,
        elevation: Float = 0f,
        wholeFrameOffset: Vec3? = null
    ) = FloorModel(
        floorId = floorId,
        floorName = floorId,
        levelIndex = levelIndex,
        elevationMeters = elevation,
        editorModelUri = "https://example.com/$floorId.glb",
        wholeFrameOffset = wholeFrameOffset
    )

    private fun frame(
        minX: Float, minY: Float, minZ: Float,
        maxX: Float, maxY: Float, maxZ: Float
    ) = GlbFrameInfo(min = Vec3(minX, minY, minZ), max = Vec3(maxX, maxY, maxZ))

    private fun assertVec(expected: Vec3, actual: Vec3, tolerance: Float = 1e-4f) {
        assertEquals("x", expected.x, actual.x, tolerance)
        assertEquals("y", expected.y, actual.y, tolerance)
        assertEquals("z", expected.z, actual.z, tolerance)
    }

    private fun accessor(min: String, max: String) =
        """{"componentType":5126,"count":8,"type":"VEC3","min":$min,"max":$max}"""

    /** A minimal GLB: 12-byte header plus a space-padded JSON chunk; no BIN chunk is needed. */
    private fun glb(
        nodes: String,
        accessors: String,
        meshes: String = """[{"primitives":[{"attributes":{"POSITION":0}}]}]""",
        scenes: String = """"scene":0,"scenes":[{"nodes":[0]}],"""
    ): ByteArray {
        val json = """{"asset":{"version":"2.0"},$scenes"nodes":$nodes,"meshes":$meshes,"accessors":$accessors}"""
        val jsonBytes = json.toByteArray(Charsets.UTF_8)
        val padded = jsonBytes.size + (4 - jsonBytes.size % 4) % 4
        val total = 12 + 8 + padded
        val buffer = ByteBuffer.allocate(total).order(ByteOrder.LITTLE_ENDIAN)
        buffer.putInt(0x46546C67) // "glTF"
        buffer.putInt(2)
        buffer.putInt(total)
        buffer.putInt(padded)
        buffer.putInt(0x4E4F534A) // "JSON"
        buffer.put(jsonBytes)
        repeat(padded - jsonBytes.size) { buffer.put(0x20) }
        return buffer.array()
    }
}
