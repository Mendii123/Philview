package com.example.philview_mobile.interaction

import com.example.philview_mobile.domain.editor.model.Bounds3D
import com.example.philview_mobile.domain.editor.model.FloorModel
import com.example.philview_mobile.domain.editor.model.FloorPoint
import com.example.philview_mobile.domain.editor.model.FurnitureCatalogItem
import com.example.philview_mobile.domain.editor.model.FurniturePlacement
import com.example.philview_mobile.domain.editor.model.Polygon2D
import com.example.philview_mobile.domain.editor.model.Transform3D
import com.example.philview_mobile.domain.editor.model.Vec3
import kotlin.math.abs
import kotlin.math.ceil
import kotlin.math.cos
import kotlin.math.min
import kotlin.math.max
import kotlin.math.roundToInt
import kotlin.math.round
import kotlin.math.sin
import kotlin.math.sqrt

data class PlacementValidationResult(
    val isValid: Boolean,
    val reason: String? = null
)

data class CollisionProfile(
    val localFootprint: Polygon2D,
    val bottomOffsetY: Float,
    val topOffsetY: Float
)

data class StaticCollisionZone(
    val footprint: Polygon2D,
    val minY: Float,
    val maxY: Float
)

class PlacementValidator {
    fun validate(
        floor: FloorModel,
        candidateTransform: Transform3D,
        candidateCatalogItem: FurnitureCatalogItem,
        siblingPlacements: List<FurniturePlacement>,
        catalogById: Map<String, FurnitureCatalogItem>,
        runtimeBounds: Bounds3D? = null,
        runtimeBlockedAreas: List<Polygon2D> = emptyList(),
        runtimeBlockers: List<StaticCollisionZone> = emptyList(),
        candidateCollisionProfile: CollisionProfile? = null,
        siblingCollisionProfiles: Map<String, CollisionProfile> = emptyMap()
    ): PlacementValidationResult {
        val editableArea = runtimeBounds?.toPolygon() ?: floor.editableArea
        val candidateVolume = buildCollisionVolume(
            transform = candidateTransform,
            catalogItem = candidateCatalogItem,
            collisionProfile = candidateCollisionProfile
        )
        val candidateCorners = candidateVolume.footprint.points

        if (candidateCorners.any { !pointInPolygon(it, editableArea) }) {
            return PlacementValidationResult(false, "Object must stay inside the active floor.")
        }

        if (floor.blockedAreas.any { area -> polygonsOverlap(candidateCorners, area.points) }) {
            return PlacementValidationResult(false, "Object overlaps a blocked zone.")
        }

        if (runtimeBlockedAreas.any { area -> polygonsOverlap(candidateCorners, area.points) }) {
            return PlacementValidationResult(false, "Object overlaps a blocked zone.")
        }

        if (runtimeBlockers.any { blocker ->
                rangesOverlap(candidateVolume.minY, candidateVolume.maxY, blocker.minY, blocker.maxY) &&
                    polygonsOverlap(candidateCorners, blocker.footprint.points)
            }
        ) {
            return PlacementValidationResult(false, "Object collides with the property geometry.")
        }

        for (sibling in siblingPlacements) {
            val siblingCatalog = catalogById[sibling.furnitureId] ?: continue
            val siblingVolume = buildCollisionVolume(
                transform = sibling.localTransform,
                catalogItem = siblingCatalog,
                collisionProfile = siblingCollisionProfiles[sibling.placementId]
            )
            if (
                rangesOverlap(candidateVolume.minY, candidateVolume.maxY, siblingVolume.minY, siblingVolume.maxY) &&
                polygonsOverlap(candidateCorners, siblingVolume.footprint.points)
            ) {
                return PlacementValidationResult(false, "Object overlaps another furniture item.")
            }
        }

        return PlacementValidationResult(true)
    }

    fun resolveDragTransform(
        floor: FloorModel,
        startTransform: Transform3D,
        targetTransform: Transform3D,
        candidateCatalogItem: FurnitureCatalogItem,
        siblingPlacements: List<FurniturePlacement>,
        catalogById: Map<String, FurnitureCatalogItem>,
        runtimeBounds: Bounds3D? = null,
        runtimeBlockedAreas: List<Polygon2D> = emptyList(),
        runtimeBlockers: List<StaticCollisionZone> = emptyList(),
        candidateCollisionProfile: CollisionProfile? = null,
        siblingCollisionProfiles: Map<String, CollisionProfile> = emptyMap(),
        maxStepMeters: Float = DEFAULT_DRAG_STEP_METERS
    ): Transform3D {
        val snappedTarget = snapTransform(targetTransform)
        val deltaX = snappedTarget.position.x - startTransform.position.x
        val deltaZ = snappedTarget.position.z - startTransform.position.z
        val distance = sqrt(deltaX * deltaX + deltaZ * deltaZ)
        if (distance < POSITION_EPSILON_METERS) {
            return startTransform
        }

        val steps = ceil(distance / maxStepMeters.coerceAtLeast(MIN_DRAG_STEP_METERS)).roundToInt()
            .coerceAtLeast(1)
        var lastValid = startTransform

        for (step in 1..steps) {
            val t = step.toFloat() / steps.toFloat()
            val interpolated = snappedTarget.copy(
                position = Vec3(
                    x = lerp(startTransform.position.x, snappedTarget.position.x, t),
                    y = snappedTarget.position.y,
                    z = lerp(startTransform.position.z, snappedTarget.position.z, t)
                )
            )
            val snappedStep = snapTransform(interpolated)
            if (samePosition(lastValid.position, snappedStep.position)) {
                continue
            }
            val resolvedStep = resolveBestStep(
                floor = floor,
                currentTransform = lastValid,
                targetTransform = snappedStep,
                candidateCatalogItem = candidateCatalogItem,
                siblingPlacements = siblingPlacements,
                catalogById = catalogById,
                runtimeBounds = runtimeBounds,
                runtimeBlockedAreas = runtimeBlockedAreas,
                runtimeBlockers = runtimeBlockers,
                candidateCollisionProfile = candidateCollisionProfile,
                siblingCollisionProfiles = siblingCollisionProfiles
            )
            if (resolvedStep == null) {
                break
            }
            lastValid = resolvedStep
        }

        return lastValid
    }

    fun findNearestValidTransform(
        floor: FloorModel,
        desiredTransform: Transform3D,
        candidateCatalogItem: FurnitureCatalogItem,
        siblingPlacements: List<FurniturePlacement>,
        catalogById: Map<String, FurnitureCatalogItem>,
        runtimeBounds: Bounds3D? = null,
        runtimeBlockedAreas: List<Polygon2D> = emptyList(),
        runtimeBlockers: List<StaticCollisionZone> = emptyList(),
        candidateCollisionProfile: CollisionProfile? = null,
        siblingCollisionProfiles: Map<String, CollisionProfile> = emptyMap(),
        searchStepMeters: Float = DEFAULT_SEARCH_STEP_METERS,
        maxSearchRadiusMeters: Float = DEFAULT_SEARCH_RADIUS_METERS
    ): Transform3D? {
        val snappedDesired = snapTransform(desiredTransform)
        val initialValidation = validate(
            floor = floor,
            candidateTransform = snappedDesired,
            candidateCatalogItem = candidateCatalogItem,
            siblingPlacements = siblingPlacements,
            catalogById = catalogById,
            runtimeBounds = runtimeBounds,
            runtimeBlockedAreas = runtimeBlockedAreas,
            runtimeBlockers = runtimeBlockers,
            candidateCollisionProfile = candidateCollisionProfile,
            siblingCollisionProfiles = siblingCollisionProfiles
        )
        if (initialValidation.isValid) {
            return snappedDesired
        }

        val step = searchStepMeters.coerceAtLeast(0.05f)
        val maxRadius = maxSearchRadiusMeters.coerceAtLeast(step)
        var bestCandidate: Transform3D? = null
        var bestDistance = Float.POSITIVE_INFINITY

        var radius = step
        while (radius <= maxRadius + EPSILON) {
            for (offset in radialOffsets(radius)) {
                val candidate = snapTransform(
                    snappedDesired.copy(
                        position = snappedDesired.position.copy(
                            x = snappedDesired.position.x + offset.x,
                            z = snappedDesired.position.z + offset.z
                        )
                    )
                )
                val validation = validate(
                    floor = floor,
                    candidateTransform = candidate,
                    candidateCatalogItem = candidateCatalogItem,
                    siblingPlacements = siblingPlacements,
                    catalogById = catalogById,
                    runtimeBounds = runtimeBounds,
                    runtimeBlockedAreas = runtimeBlockedAreas,
                    runtimeBlockers = runtimeBlockers,
                    candidateCollisionProfile = candidateCollisionProfile,
                    siblingCollisionProfiles = siblingCollisionProfiles
                )
                if (!validation.isValid) continue

                val distance = squaredDistance(candidate.position, snappedDesired.position)
                if (distance < bestDistance) {
                    bestCandidate = candidate
                    bestDistance = distance
                }
            }
            if (bestCandidate != null) {
                return bestCandidate
            }
            radius += step
        }

        return null
    }

    fun snapTransform(
        transform: Transform3D,
        translationStepMeters: Float = 0.1f,
        rotationStepDegrees: Float = 15f
    ): Transform3D {
        val position = transform.position
        val rotation = transform.rotationEulerDeg
        return transform.copy(
            position = position.copy(
                x = snap(position.x, translationStepMeters),
                z = snap(position.z, translationStepMeters)
            ),
            rotationEulerDeg = rotation.copy(
                y = snap(rotation.y, rotationStepDegrees)
            )
        )
    }

    private fun Bounds3D.toPolygon(): Polygon2D = Polygon2D.rectangle(min.x, min.z, max.x, max.z)

    private fun buildCollisionVolume(
        transform: Transform3D,
        catalogItem: FurnitureCatalogItem,
        collisionProfile: CollisionProfile?
    ): CollisionVolume {
        val profile = collisionProfile ?: defaultCollisionProfile(catalogItem)
        val scaleX = transform.scale.x.coerceAtLeast(0.01f)
        val scaleY = transform.scale.y.coerceAtLeast(0.01f)
        val scaleZ = transform.scale.z.coerceAtLeast(0.01f)
        val yawRad = Math.toRadians(transform.rotationEulerDeg.y.toDouble()).toFloat()
        val centerX = transform.position.x
        val centerZ = transform.position.z
        val cosYaw = cos(yawRad)
        val sinYaw = sin(yawRad)
        val transformedFootprint = profile.localFootprint.points.map { point ->
            val scaledX = point.x * scaleX
            val scaledZ = point.z * scaleZ
            FloorPoint(
                x = centerX + (scaledX * cosYaw - scaledZ * sinYaw),
                z = centerZ + (scaledX * sinYaw + scaledZ * cosYaw)
            )
        }
        val minY = transform.position.y + profile.bottomOffsetY * scaleY
        val maxY = transform.position.y + profile.topOffsetY * scaleY
        return CollisionVolume(
            footprint = Polygon2D(transformedFootprint),
            minY = minY,
            maxY = maxY
        )
    }

    private fun defaultCollisionProfile(catalogItem: FurnitureCatalogItem): CollisionProfile {
        val halfWidth = catalogItem.footprintWidthMeters * 0.5f
        val halfDepth = catalogItem.footprintDepthMeters * 0.5f
        return CollisionProfile(
            localFootprint = Polygon2D(
                points = listOf(
                    FloorPoint(-halfWidth, -halfDepth),
                    FloorPoint(halfWidth, -halfDepth),
                    FloorPoint(halfWidth, halfDepth),
                    FloorPoint(-halfWidth, halfDepth)
                )
            ),
            bottomOffsetY = 0f,
            topOffsetY = catalogItem.heightMeters.coerceAtLeast(0.01f)
        )
    }

    private fun pointInPolygon(point: FloorPoint, polygon: Polygon2D): Boolean {
        val vertices = polygon.points
        if (vertices.size < 3) return false
        var inside = false
        var previous = vertices.last()
        for (current in vertices) {
            val intersects = ((current.z > point.z) != (previous.z > point.z)) &&
                (point.x < (previous.x - current.x) * (point.z - current.z) / ((previous.z - current.z).takeIf { abs(it) > 0.0001f } ?: 0.0001f) + current.x)
            if (intersects) inside = !inside
            previous = current
        }
        return inside
    }

    private fun polygonsOverlap(
        first: List<FloorPoint>,
        second: List<FloorPoint>
    ): Boolean {
        if (first.isEmpty() || second.isEmpty()) return false
        if (first.any { pointInPolygon(it, Polygon2D(second)) }) return true
        if (second.any { pointInPolygon(it, Polygon2D(first)) }) return true

        val firstEdges = polygonEdges(first)
        val secondEdges = polygonEdges(second)
        return firstEdges.any { firstEdge ->
            secondEdges.any { secondEdge ->
                segmentsIntersect(firstEdge.first, firstEdge.second, secondEdge.first, secondEdge.second)
            }
        }
    }

    private fun polygonEdges(points: List<FloorPoint>): List<Pair<FloorPoint, FloorPoint>> {
        if (points.size < 2) return emptyList()
        return points.indices.map { index ->
            points[index] to points[(index + 1) % points.size]
        }
    }

    private fun segmentsIntersect(
        firstStart: FloorPoint,
        firstEnd: FloorPoint,
        secondStart: FloorPoint,
        secondEnd: FloorPoint
    ): Boolean {
        val firstOrientationStart = orientation(firstStart, firstEnd, secondStart)
        val firstOrientationEnd = orientation(firstStart, firstEnd, secondEnd)
        val secondOrientationStart = orientation(secondStart, secondEnd, firstStart)
        val secondOrientationEnd = orientation(secondStart, secondEnd, firstEnd)

        if (firstOrientationStart * firstOrientationEnd < 0f &&
            secondOrientationStart * secondOrientationEnd < 0f
        ) {
            return true
        }

        return (abs(firstOrientationStart) <= EPSILON && onSegment(firstStart, secondStart, firstEnd)) ||
            (abs(firstOrientationEnd) <= EPSILON && onSegment(firstStart, secondEnd, firstEnd)) ||
            (abs(secondOrientationStart) <= EPSILON && onSegment(secondStart, firstStart, secondEnd)) ||
            (abs(secondOrientationEnd) <= EPSILON && onSegment(secondStart, firstEnd, secondEnd))
    }

    private fun orientation(
        start: FloorPoint,
        middle: FloorPoint,
        end: FloorPoint
    ): Float {
        return (middle.x - start.x) * (end.z - start.z) - (middle.z - start.z) * (end.x - start.x)
    }

    private fun onSegment(
        start: FloorPoint,
        point: FloorPoint,
        end: FloorPoint
    ): Boolean {
        return point.x >= minOf(start.x, end.x) - EPSILON &&
            point.x <= maxOf(start.x, end.x) + EPSILON &&
            point.z >= minOf(start.z, end.z) - EPSILON &&
            point.z <= maxOf(start.z, end.z) + EPSILON
    }

    private fun snap(value: Float, step: Float): Float {
        if (step <= 0f) return value
        return round(value / step) * step
    }

    private fun lerp(start: Float, end: Float, t: Float): Float = start + (end - start) * t

    private fun samePosition(first: Vec3, second: Vec3): Boolean {
        return abs(first.x - second.x) <= POSITION_EPSILON_METERS &&
            abs(first.z - second.z) <= POSITION_EPSILON_METERS
    }

    private fun resolveBestStep(
        floor: FloorModel,
        currentTransform: Transform3D,
        targetTransform: Transform3D,
        candidateCatalogItem: FurnitureCatalogItem,
        siblingPlacements: List<FurniturePlacement>,
        catalogById: Map<String, FurnitureCatalogItem>,
        runtimeBounds: Bounds3D?,
        runtimeBlockedAreas: List<Polygon2D>,
        runtimeBlockers: List<StaticCollisionZone>,
        candidateCollisionProfile: CollisionProfile?,
        siblingCollisionProfiles: Map<String, CollisionProfile>
    ): Transform3D? {
        val direct = snapTransform(targetTransform)
        val candidates = buildList {
            add(direct)
            add(
                snapTransform(
                    direct.copy(
                        position = direct.position.copy(
                            x = direct.position.x,
                            z = currentTransform.position.z
                        )
                    )
                )
            )
            add(
                snapTransform(
                    direct.copy(
                        position = direct.position.copy(
                            x = currentTransform.position.x,
                            z = direct.position.z
                        )
                    )
                )
            )
        }.distinctBy { listOf(it.position.x, it.position.z, it.rotationEulerDeg.y, it.scale.x, it.scale.y, it.scale.z) }

        return candidates
            .filter { !samePosition(currentTransform.position, it.position) || it != currentTransform }
            .firstOrNull { candidate ->
                validate(
                    floor = floor,
                    candidateTransform = candidate,
                    candidateCatalogItem = candidateCatalogItem,
                    siblingPlacements = siblingPlacements,
                    catalogById = catalogById,
                    runtimeBounds = runtimeBounds,
                    runtimeBlockedAreas = runtimeBlockedAreas,
                    runtimeBlockers = runtimeBlockers,
                    candidateCollisionProfile = candidateCollisionProfile,
                    siblingCollisionProfiles = siblingCollisionProfiles
                ).isValid
            }
    }

    private fun rangesOverlap(
        firstMin: Float,
        firstMax: Float,
        secondMin: Float,
        secondMax: Float
    ): Boolean {
        return firstMax > secondMin + EPSILON &&
            secondMax > firstMin + EPSILON
    }

    private fun radialOffsets(radius: Float): List<FloorPoint> {
        val diagonal = radius / sqrt(2f)
        return listOf(
            FloorPoint(radius, 0f),
            FloorPoint(-radius, 0f),
            FloorPoint(0f, radius),
            FloorPoint(0f, -radius),
            FloorPoint(diagonal, diagonal),
            FloorPoint(diagonal, -diagonal),
            FloorPoint(-diagonal, diagonal),
            FloorPoint(-diagonal, -diagonal)
        )
    }

    private fun squaredDistance(first: Vec3, second: Vec3): Float {
        val dx = first.x - second.x
        val dz = first.z - second.z
        return dx * dx + dz * dz
    }

    private data class CollisionVolume(
        val footprint: Polygon2D,
        val minY: Float,
        val maxY: Float
    )

    private companion object {
        const val EPSILON = 0.0001f
        const val POSITION_EPSILON_METERS = 0.001f
        const val MIN_DRAG_STEP_METERS = 0.02f
        const val DEFAULT_DRAG_STEP_METERS = 0.08f
        const val DEFAULT_SEARCH_STEP_METERS = 0.15f
        const val DEFAULT_SEARCH_RADIUS_METERS = 1.2f
    }
}
