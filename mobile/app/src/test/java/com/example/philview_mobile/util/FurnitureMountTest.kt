package com.example.philview_mobile.util

import com.example.philview_mobile.domain.editor.model.Transform3D
import com.example.philview_mobile.domain.editor.model.Vec3
import org.junit.Assert.assertEquals
import org.junit.Test
import java.io.File

class FurnitureMountTest {

    @Test
    fun `holds exactly the ids the Unity editor mounts`() {
        val source = listOf("../UnityFurnitureEditor", "UnityFurnitureEditor")
            .map { File(it, "Assets/Scripts/Runtime/FurnitureMount.cs") }
            .first { it.exists() }
            .readText()
        val unityIds = Regex("\"(pv-[a-z0-9-]+)\"").findAll(source).map { it.groupValues[1] }.toSet()
        assertEquals(unityIds, MOUNTED_FURNITURE_IDS)
    }

    @Test
    fun `a life-size view stands on floor furniture, never on a ceiling lamp`() {
        val sofa = Transform3D(position = Vec3(1f, 0.1f, 2f))
        val lamp = Transform3D(position = Vec3(1f, 2.1f, 2f))
        val placed = listOf("pv-sofa" to sofa, "pv-light-chandelier" to lamp)
        val standing = placed.filterNot { it.first in MOUNTED_FURNITURE_IDS }.map { it.second }
        assertEquals(0.1f, resolveLifeSizeFocus(standing)?.y)
    }
}
