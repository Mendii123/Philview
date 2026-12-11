package com.example.philview_mobile.physics

import com.example.philview_mobile.domain.editor.model.Bounds3D
import com.example.philview_mobile.domain.editor.model.FloorPoint
import com.example.philview_mobile.domain.editor.model.Polygon2D
import com.example.philview_mobile.domain.editor.model.Transform3D
import com.example.philview_mobile.domain.editor.model.Vec3
import com.example.philview_mobile.interaction.CollisionProfile
import com.example.philview_mobile.interaction.StaticCollisionZone
import com.github.stephengold.joltjni.AnyHitCollideShapeCollector
import com.github.stephengold.joltjni.BodyCreationSettings
import com.github.stephengold.joltjni.BodyInterface
import com.github.stephengold.joltjni.BodyFilter
import com.github.stephengold.joltjni.BoxShape
import com.github.stephengold.joltjni.BroadPhaseLayerFilter
import com.github.stephengold.joltjni.BroadPhaseLayerInterfaceTable
import com.github.stephengold.joltjni.CollideShapeSettings
import com.github.stephengold.joltjni.ClosestHitCastShapeCollector
import com.github.stephengold.joltjni.IgnoreMultipleBodiesFilter
import com.github.stephengold.joltjni.JobSystemThreadPool
import com.github.stephengold.joltjni.Jolt
import com.github.stephengold.joltjni.NarrowPhaseQuery
import com.github.stephengold.joltjni.ObjectLayerFilter
import com.github.stephengold.joltjni.ObjectLayerPairFilterTable
import com.github.stephengold.joltjni.ObjectVsBroadPhaseLayerFilterTable
import com.github.stephengold.joltjni.PhysicsSystem
import com.github.stephengold.joltjni.Quat
import com.github.stephengold.joltjni.RMat44
import com.github.stephengold.joltjni.RShapeCast
import com.github.stephengold.joltjni.RVec3
import com.github.stephengold.joltjni.ShapeFilter
import com.github.stephengold.joltjni.ShapeCastSettings
import com.github.stephengold.joltjni.TempAllocatorMalloc
import com.github.stephengold.joltjni.Vec3 as JoltVec3
import com.github.stephengold.joltjni.enumerate.EActivation
import com.github.stephengold.joltjni.enumerate.EAllowedDofs
import com.github.stephengold.joltjni.enumerate.EMotionQuality
import com.github.stephengold.joltjni.enumerate.EMotionType
import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.atan2
import kotlin.math.cos
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt
import kotlin.math.sin
import kotlin.math.sqrt

data class PhysicsPlacementSpec(
    val placementId: String,
    val transform: Transform3D,
    val collisionProfile: CollisionProfile
)

data class StaticColliderSpec(
    val center: Vec3,
    val halfExtents: Vec3
)

class EditorPhysicsWorld : AutoCloseable {
    private val physicsSystem: PhysicsSystem
    private val bodyInterface: BodyInterface
    private val narrowPhaseQuery: NarrowPhaseQuery
    private val tempAllocator: TempAllocatorMalloc
    private val jobSystem: JobSystemThreadPool
    private val broadPhaseLayerInterface: BroadPhaseLayerInterfaceTable
    private val objectLayerPairFilter: ObjectLayerPairFilterTable
    private val objectVsBroadPhaseLayerFilter: ObjectVsBroadPhaseLayerFilterTable

    private val dynamicBodies = linkedMapOf<String, BodyRecord>()
    private val staticBodyIds = mutableListOf<Int>()
    private var lastFrameNanos: Long? = null

    init {
        PhysicsBootstrap.ensureInitialized()

        objectLayerPairFilter = ObjectLayerPairFilterTable(NUM_OBJECT_LAYERS).apply {
            enableCollision(NON_MOVING_OBJECT_LAYER, MOVING_OBJECT_LAYER)
            enableCollision(MOVING_OBJECT_LAYER, MOVING_OBJECT_LAYER)
        }
        broadPhaseLayerInterface = BroadPhaseLayerInterfaceTable(NUM_OBJECT_LAYERS, NUM_BROAD_PHASE_LAYERS).apply {
            mapObjectToBroadPhaseLayer(NON_MOVING_OBJECT_LAYER, NON_MOVING_BROAD_PHASE_LAYER)
            mapObjectToBroadPhaseLayer(MOVING_OBJECT_LAYER, MOVING_BROAD_PHASE_LAYER)
        }
        objectVsBroadPhaseLayerFilter = ObjectVsBroadPhaseLayerFilterTable(
            broadPhaseLayerInterface,
            NUM_BROAD_PHASE_LAYERS,
            objectLayerPairFilter,
            NUM_OBJECT_LAYERS
        )

        physicsSystem = PhysicsSystem().apply {
            init(
                MAX_BODIES,
                NUM_BODY_MUTEXES,
                MAX_BODY_PAIRS,
                MAX_CONTACT_CONSTRAINTS,
                broadPhaseLayerInterface,
                objectVsBroadPhaseLayerFilter,
                objectLayerPairFilter
            )
        }
        bodyInterface = physicsSystem.getBodyInterface()
        narrowPhaseQuery = physicsSystem.getNarrowPhaseQuery()
        tempAllocator = TempAllocatorMalloc()
        jobSystem = JobSystemThreadPool(Jolt.cMaxPhysicsJobs, Jolt.cMaxPhysicsBarriers)
    }

    fun rebuildStaticColliders(
        bounds: Bounds3D,
        blockedZones: List<StaticCollisionZone>
    ) {
        clearStaticBodies()
        (buildBoundaryWalls(bounds) + blockedZones.mapNotNull(::toStaticColliderSpec))
            .forEach { collider ->
                staticBodyIds += createStaticBody(collider)
            }
        physicsSystem.optimizeBroadPhase()
    }

    fun syncPlacementBodies(specs: List<PhysicsPlacementSpec>) {
        clearDynamicBodies()
        specs.forEach { spec ->
            dynamicBodies[spec.placementId] = createDynamicBody(spec)
        }
        physicsSystem.optimizeBroadPhase()
    }

    fun clearFloor() {
        clearDynamicBodies()
        clearStaticBodies()
        lastFrameNanos = null
    }

    fun currentTransform(placementId: String): Transform3D? {
        val record = dynamicBodies[placementId] ?: return null
        val transform = readTransform(record)
        record.lastTransform = transform
        return transform
    }

    fun applyTransform(
        placementId: String,
        transform: Transform3D,
        activate: Boolean = false
    ): Transform3D? {
        val record = dynamicBodies[placementId] ?: return null
        val bodyPose = record.shapeSpec.bodyPoseFor(transform)
        bodyInterface.setPositionAndRotation(
            record.bodyId,
            bodyPose.position,
            bodyPose.rotation,
            if (activate) EActivation.Activate else EActivation.DontActivate
        )
        record.lastTransform = transform
        return transform
    }

    fun canOccupy(
        placementId: String,
        transform: Transform3D
    ): Boolean {
        val record = dynamicBodies[placementId] ?: return false
        return canOccupy(record, transform, ignoreBodyId = record.bodyId)
    }

    fun findNearestValidTransform(
        placementSpec: PhysicsPlacementSpec,
        desiredTransform: Transform3D,
        searchStepMeters: Float = DEFAULT_SEARCH_STEP_METERS,
        maxSearchRadiusMeters: Float = DEFAULT_SEARCH_RADIUS_METERS
    ): Transform3D? {
        if (canOccupy(placementSpec, desiredTransform)) {
            return desiredTransform
        }

        val snappedDesired = desiredTransform
        val step = searchStepMeters.coerceAtLeast(0.05f)
        val maxRadius = maxSearchRadiusMeters.coerceAtLeast(step)
        var radius = step
        while (radius <= maxRadius + EPSILON) {
            for (offset in radialOffsets(radius)) {
                val candidate = snappedDesired.copy(
                    position = snappedDesired.position.copy(
                        x = snappedDesired.position.x + offset.x,
                        z = snappedDesired.position.z + offset.z
                    )
                )
                if (canOccupy(placementSpec, candidate)) {
                    return candidate
                }
            }
            radius += step
        }

        return null
    }

    fun resolveMotion(
        placementId: String,
        targetTransform: Transform3D
    ): Transform3D? {
        val record = dynamicBodies[placementId] ?: return null
        val startTransform = readTransform(record)
        if (sameTransform(startTransform, targetTransform)) {
            return startTransform
        }

        if (canOccupy(record, targetTransform, ignoreBodyId = record.bodyId)) {
            return targetTransform
        }

        val startPose = record.shapeSpec.bodyPoseFor(startTransform)
        val targetPose = record.shapeSpec.bodyPoseFor(targetTransform)
        val direction = Vec3(
            x = (targetPose.position.xx() - startPose.position.xx()).toFloat(),
            y = (targetPose.position.yy() - startPose.position.yy()).toFloat(),
            z = (targetPose.position.zz() - startPose.position.zz()).toFloat()
        )
        val distance = sqrt(
            direction.x * direction.x +
                direction.y * direction.y +
                direction.z * direction.z
        )
        if (distance <= EPSILON) {
            return startTransform
        }

        val fraction = castShapeFraction(
            record = record,
            startPose = startPose,
            direction = direction
        ) ?: 1f

        val safeFraction = (fraction - SWEEP_MARGIN).coerceIn(0f, 1f)
        if (safeFraction <= EPSILON) {
            return startTransform
        }

        val resolvedTransform = targetTransform.copy(
            position = Vec3(
                x = lerp(startTransform.position.x, targetTransform.position.x, safeFraction),
                y = lerp(startTransform.position.y, targetTransform.position.y, safeFraction),
                z = lerp(startTransform.position.z, targetTransform.position.z, safeFraction)
            )
        )

        return if (canOccupy(record, resolvedTransform, ignoreBodyId = record.bodyId)) {
            resolvedTransform
        } else {
            startTransform
        }
    }

    fun step(frameTimeNanos: Long): Map<String, Transform3D> {
        val previousFrame = lastFrameNanos
        lastFrameNanos = frameTimeNanos
        val deltaSeconds = when {
            previousFrame == null -> DEFAULT_STEP_SECONDS
            else -> ((frameTimeNanos - previousFrame).toDouble() / 1_000_000_000.0)
                .toFloat()
                .coerceIn(MIN_STEP_SECONDS, MAX_STEP_SECONDS)
        }

        physicsSystem.update(deltaSeconds, COLLISION_STEPS, tempAllocator, jobSystem)

        return dynamicBodies.mapValues { (_, record) ->
            readTransform(record).also { record.lastTransform = it }
        }
    }

    override fun close() {
        clearDynamicBodies()
        clearStaticBodies()
        jobSystem.close()
        tempAllocator.close()
        physicsSystem.close()
        objectVsBroadPhaseLayerFilter.close()
        broadPhaseLayerInterface.close()
        objectLayerPairFilter.close()
    }

    private fun canOccupy(
        spec: PhysicsPlacementSpec,
        transform: Transform3D
    ): Boolean {
        val shapeSpec = BodyShapeSpec.from(transform, spec.collisionProfile)
        val shape = BoxShape(
            shapeSpec.halfExtents.x.coerceAtLeast(MIN_HALF_EXTENT),
            shapeSpec.halfExtents.y.coerceAtLeast(MIN_HALF_EXTENT),
            shapeSpec.halfExtents.z.coerceAtLeast(MIN_HALF_EXTENT)
        )
        return canOccupy(shape, shapeSpec, transform, ignoreBodyId = null)
    }

    private fun canOccupy(
        record: BodyRecord,
        transform: Transform3D,
        ignoreBodyId: Int?
    ): Boolean {
        return canOccupy(record.shape, record.shapeSpec, transform, ignoreBodyId)
    }

    private fun canOccupy(
        shape: BoxShape,
        shapeSpec: BodyShapeSpec,
        transform: Transform3D,
        ignoreBodyId: Int?
    ): Boolean {
        val bodyPose = shapeSpec.bodyPoseFor(transform)
        val comTransform = RMat44.sRotationTranslation(bodyPose.rotation, bodyPose.position)
        val collideSettings = CollideShapeSettings()
        val ignoreFilter = IgnoreMultipleBodiesFilter().apply {
            if (ignoreBodyId != null) {
                ignoreBody(ignoreBodyId)
            }
        }
        val collector = AnyHitCollideShapeCollector()
        val broadPhaseFilter = BroadPhaseLayerFilter()
        val objectLayerFilter = ObjectLayerFilter()
        val bodyFilter = ignoreFilter as BodyFilter
        val shapeFilter = ShapeFilter()

        try {
            narrowPhaseQuery.collideShape(
                shape,
                UNIT_SCALE,
                comTransform,
                collideSettings,
                ZERO_BASE,
                collector,
                broadPhaseFilter,
                objectLayerFilter,
                bodyFilter,
                shapeFilter
            )
            return !collector.hadHit()
        } finally {
            collideSettings.close()
            shapeFilter.close()
            bodyFilter.close()
            objectLayerFilter.close()
            broadPhaseFilter.close()
            collector.close()
            comTransform.close()
        }
    }

    private fun castShapeFraction(
        record: BodyRecord,
        startPose: BodyPose,
        direction: Vec3
    ): Float? {
        if (direction.length() <= EPSILON) return null

        val startTransform = RMat44.sRotationTranslation(startPose.rotation, startPose.position)
        val shapeCast = RShapeCast.sFromWorldTransform(
            record.shape,
            UNIT_SCALE,
            startTransform,
            direction.toJoltVec3()
        )
        val collector = ClosestHitCastShapeCollector()
        val shapeCastSettings = ShapeCastSettings()
        val broadPhaseFilter = BroadPhaseLayerFilter()
        val objectLayerFilter = ObjectLayerFilter()
        val ignoreFilter = IgnoreMultipleBodiesFilter().apply {
            ignoreBody(record.bodyId)
        }
        val shapeFilter = ShapeFilter()

        try {
            narrowPhaseQuery.castShape(
                shapeCast,
                shapeCastSettings,
                ZERO_BASE,
                collector,
                broadPhaseFilter,
                objectLayerFilter,
                ignoreFilter,
                shapeFilter
            )
            return if (collector.hadHit()) collector.getHit().getFraction() else null
        } finally {
            shapeCastSettings.close()
            shapeFilter.close()
            ignoreFilter.close()
            objectLayerFilter.close()
            broadPhaseFilter.close()
            collector.close()
            shapeCast.close()
            startTransform.close()
        }
    }

    private fun createDynamicBody(spec: PhysicsPlacementSpec): BodyRecord {
        val shapeSpec = BodyShapeSpec.from(spec.transform, spec.collisionProfile)
        val shape = BoxShape(
            shapeSpec.halfExtents.x.coerceAtLeast(MIN_HALF_EXTENT),
            shapeSpec.halfExtents.y.coerceAtLeast(MIN_HALF_EXTENT),
            shapeSpec.halfExtents.z.coerceAtLeast(MIN_HALF_EXTENT)
        )
        val bodyPose = shapeSpec.bodyPoseFor(spec.transform)
        val settings = BodyCreationSettings(
            shape,
            bodyPose.position,
            bodyPose.rotation,
            EMotionType.Dynamic,
            MOVING_OBJECT_LAYER
        ).apply {
            setAllowDynamicOrKinematic(true)
            setAllowSleeping(true)
            setGravityFactor(0f)
            setLinearDamping(0.92f)
            setAngularDamping(0.92f)
            setFriction(DEFAULT_FRICTION)
            setRestitution(0f)
            setMotionQuality(EMotionQuality.LinearCast)
            setAllowedDofs(ALLOWED_EDITOR_DOFS)
        }

        return try {
            val bodyId = bodyInterface.createAndAddBody(settings, EActivation.DontActivate)
            BodyRecord(
                bodyId = bodyId,
                shape = shape,
                shapeSpec = shapeSpec,
                lastTransform = spec.transform
            )
        } finally {
            settings.close()
        }
    }

    private fun createStaticBody(spec: StaticColliderSpec): Int {
        val shape = BoxShape(
            spec.halfExtents.x.coerceAtLeast(MIN_HALF_EXTENT),
            spec.halfExtents.y.coerceAtLeast(MIN_HALF_EXTENT),
            spec.halfExtents.z.coerceAtLeast(MIN_HALF_EXTENT)
        )
        val settings = BodyCreationSettings(
            shape,
            spec.center.toRVec3(),
            IDENTITY_ROTATION,
            EMotionType.Static,
            NON_MOVING_OBJECT_LAYER
        ).apply {
            setFriction(DEFAULT_FRICTION)
            setRestitution(0f)
        }

        return try {
            bodyInterface.createAndAddBody(settings, EActivation.DontActivate)
        } finally {
            settings.close()
        }
    }

    private fun readTransform(record: BodyRecord): Transform3D {
        val bodyPosition = bodyInterface.getPosition(record.bodyId)
        val rotation = bodyInterface.getRotation(record.bodyId)
        return record.shapeSpec.transformFromBodyPose(
            BodyPose(
                position = bodyPosition,
                rotation = rotation
            ),
            scale = record.lastTransform.scale
        )
    }

    private fun clearDynamicBodies() {
        dynamicBodies.values.forEach { record ->
            if (bodyInterface.isAdded(record.bodyId)) {
                bodyInterface.removeBody(record.bodyId)
            }
            bodyInterface.destroyBody(record.bodyId)
        }
        dynamicBodies.clear()
    }

    private fun clearStaticBodies() {
        staticBodyIds.forEach { bodyId ->
            if (bodyInterface.isAdded(bodyId)) {
                bodyInterface.removeBody(bodyId)
            }
            bodyInterface.destroyBody(bodyId)
        }
        staticBodyIds.clear()
    }

    private fun buildBoundaryWalls(bounds: Bounds3D): List<StaticColliderSpec> {
        val minX = bounds.min.x
        val maxX = bounds.max.x
        val minZ = bounds.min.z
        val maxZ = bounds.max.z
        val midX = (minX + maxX) * 0.5f
        val midZ = (minZ + maxZ) * 0.5f
        val width = (maxX - minX).coerceAtLeast(MIN_HALF_EXTENT * 2f)
        val depth = (maxZ - minZ).coerceAtLeast(MIN_HALF_EXTENT * 2f)
        val height = (bounds.max.y - bounds.min.y).coerceAtLeast(DEFAULT_WALL_HEIGHT)
        val centerY = bounds.min.y + height * 0.5f
        val wallThickness = BOUNDARY_WALL_THICKNESS

        return listOf(
            StaticColliderSpec(
                center = Vec3(minX - wallThickness * 0.5f, centerY, midZ),
                halfExtents = Vec3(wallThickness * 0.5f, height * 0.5f, depth * 0.5f + wallThickness)
            ),
            StaticColliderSpec(
                center = Vec3(maxX + wallThickness * 0.5f, centerY, midZ),
                halfExtents = Vec3(wallThickness * 0.5f, height * 0.5f, depth * 0.5f + wallThickness)
            ),
            StaticColliderSpec(
                center = Vec3(midX, centerY, minZ - wallThickness * 0.5f),
                halfExtents = Vec3(width * 0.5f + wallThickness, height * 0.5f, wallThickness * 0.5f)
            ),
            StaticColliderSpec(
                center = Vec3(midX, centerY, maxZ + wallThickness * 0.5f),
                halfExtents = Vec3(width * 0.5f + wallThickness, height * 0.5f, wallThickness * 0.5f)
            )
        )
    }

    private fun toStaticColliderSpec(zone: StaticCollisionZone): StaticColliderSpec? {
        val bounds = polygonBounds(zone.footprint) ?: return null
        val height = (zone.maxY - zone.minY).coerceAtLeast(DEFAULT_BLOCKER_HEIGHT)
        val centerY = zone.minY + height * 0.5f
        val width = (bounds.max.x - bounds.min.x).coerceAtLeast(MIN_HALF_EXTENT * 2f)
        val depth = (bounds.max.z - bounds.min.z).coerceAtLeast(MIN_HALF_EXTENT * 2f)

        return StaticColliderSpec(
            center = Vec3(
                x = (bounds.min.x + bounds.max.x) * 0.5f,
                y = centerY,
                z = (bounds.min.z + bounds.max.z) * 0.5f
            ),
            halfExtents = Vec3(width * 0.5f, height * 0.5f, depth * 0.5f)
        )
    }

    private fun polygonBounds(polygon: Polygon2D): Bounds3D? {
        if (polygon.points.isEmpty()) return null
        val minX = polygon.points.minOf { it.x }
        val maxX = polygon.points.maxOf { it.x }
        val minZ = polygon.points.minOf { it.z }
        val maxZ = polygon.points.maxOf { it.z }
        return Bounds3D(
            min = Vec3(minX, 0f, minZ),
            max = Vec3(maxX, 0f, maxZ)
        )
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

    private fun sameTransform(first: Transform3D, second: Transform3D): Boolean {
        return abs(first.position.x - second.position.x) <= EPSILON &&
            abs(first.position.y - second.position.y) <= EPSILON &&
            abs(first.position.z - second.position.z) <= EPSILON &&
            abs(first.rotationEulerDeg.y - second.rotationEulerDeg.y) <= EPSILON
    }

    private fun Vec3.toRVec3(): RVec3 = RVec3(x.toDouble(), y.toDouble(), z.toDouble())

    private fun Vec3.toJoltVec3(): JoltVec3 = JoltVec3(x, y, z)

    private fun Vec3.length(): Float = sqrt(x * x + y * y + z * z)

    private data class BodyRecord(
        val bodyId: Int,
        val shape: BoxShape,
        val shapeSpec: BodyShapeSpec,
        var lastTransform: Transform3D
    )

    private data class BodyShapeSpec(
        val halfExtents: Vec3,
        val centerOffset: Vec3
    ) {
        fun bodyPoseFor(transform: Transform3D): BodyPose {
            val yawRad = transform.rotationEulerDeg.y.toRadians()
            val rotatedOffset = rotateY(centerOffset, yawRad)
            return BodyPose(
                position = RVec3(
                    (transform.position.x + rotatedOffset.x).toDouble(),
                    (transform.position.y + centerOffset.y).toDouble(),
                    (transform.position.z + rotatedOffset.z).toDouble()
                ),
                rotation = yawRotation(transform.rotationEulerDeg.y)
            )
        }

        fun transformFromBodyPose(bodyPose: BodyPose, scale: Vec3): Transform3D {
            val yawDeg = quaternionToYawDegrees(bodyPose.rotation)
            val rotatedOffset = rotateY(centerOffset, yawDeg.toRadians())
            return Transform3D(
                position = Vec3(
                    x = (bodyPose.position.xx() - rotatedOffset.x).toFloat(),
                    y = (bodyPose.position.yy() - centerOffset.y).toFloat(),
                    z = (bodyPose.position.zz() - rotatedOffset.z).toFloat()
                ),
                rotationEulerDeg = Vec3(0f, yawDeg, 0f),
                scale = scale
            )
        }

        companion object {
            fun from(
                transform: Transform3D,
                collisionProfile: CollisionProfile
            ): BodyShapeSpec {
                val minX = collisionProfile.localFootprint.points.minOfOrNull { it.x } ?: -MIN_HALF_EXTENT
                val maxX = collisionProfile.localFootprint.points.maxOfOrNull { it.x } ?: MIN_HALF_EXTENT
                val minZ = collisionProfile.localFootprint.points.minOfOrNull { it.z } ?: -MIN_HALF_EXTENT
                val maxZ = collisionProfile.localFootprint.points.maxOfOrNull { it.z } ?: MIN_HALF_EXTENT
                val scaleX = transform.scale.x.coerceAtLeast(0.01f)
                val scaleY = transform.scale.y.coerceAtLeast(0.01f)
                val scaleZ = transform.scale.z.coerceAtLeast(0.01f)
                val minY = collisionProfile.bottomOffsetY * scaleY
                val maxY = collisionProfile.topOffsetY * scaleY

                return BodyShapeSpec(
                    halfExtents = Vec3(
                        x = ((maxX - minX) * 0.5f * scaleX).coerceAtLeast(MIN_HALF_EXTENT),
                        y = ((maxY - minY) * 0.5f).coerceAtLeast(MIN_HALF_EXTENT),
                        z = ((maxZ - minZ) * 0.5f * scaleZ).coerceAtLeast(MIN_HALF_EXTENT)
                    ),
                    centerOffset = Vec3(
                        x = (minX + maxX) * 0.5f * scaleX,
                        y = (minY + maxY) * 0.5f,
                        z = (minZ + maxZ) * 0.5f * scaleZ
                    )
                )
            }
        }
    }

    private data class BodyPose(
        val position: RVec3,
        val rotation: Quat
    )

    private companion object {
        const val MAX_BODIES = 512
        const val NUM_BODY_MUTEXES = 0
        const val MAX_BODY_PAIRS = 8_192
        const val MAX_CONTACT_CONSTRAINTS = 8_192
        const val NUM_OBJECT_LAYERS = 2
        const val NUM_BROAD_PHASE_LAYERS = 2
        const val NON_MOVING_OBJECT_LAYER = 0
        const val MOVING_OBJECT_LAYER = 1
        const val NON_MOVING_BROAD_PHASE_LAYER = 0
        const val MOVING_BROAD_PHASE_LAYER = 1
        const val BOUNDARY_WALL_THICKNESS = 0.18f
        const val DEFAULT_BLOCKER_HEIGHT = 2.8f
        const val DEFAULT_WALL_HEIGHT = 2.8f
        const val DEFAULT_FRICTION = 0.85f
        const val DEFAULT_STEP_SECONDS = 1f / 60f
        const val MIN_STEP_SECONDS = 1f / 120f
        const val MAX_STEP_SECONDS = 1f / 20f
        const val DEFAULT_SEARCH_STEP_METERS = 0.15f
        const val DEFAULT_SEARCH_RADIUS_METERS = 1.2f
        const val COLLISION_STEPS = 1
        const val MIN_HALF_EXTENT = 0.05f
        const val EPSILON = 0.0001f
        const val SWEEP_MARGIN = 0.015f
        const val ALLOWED_EDITOR_DOFS =
            EAllowedDofs.TranslationX or EAllowedDofs.TranslationZ or EAllowedDofs.RotationY

        val ZERO_BASE = RVec3(0.0, 0.0, 0.0)
        val UNIT_SCALE = JoltVec3(1f, 1f, 1f)
        val IDENTITY_ROTATION = Quat.sIdentity()

        fun yawRotation(yawDegrees: Float): Quat {
            return Quat.sRotation(JoltVec3(0f, 1f, 0f), yawDegrees.toRadians())
        }

        fun quaternionToYawDegrees(quat: Quat): Float {
            val sinyCosp = 2f * (quat.getW() * quat.getY() + quat.getX() * quat.getZ())
            val cosyCosp = 1f - 2f * (quat.getY() * quat.getY() + quat.getZ() * quat.getZ())
            return Math.toDegrees(atan2(sinyCosp, cosyCosp).toDouble()).toFloat()
        }

        fun rotateY(vector: Vec3, yawRadians: Float): Vec3 {
            val cosYaw = cos(yawRadians)
            val sinYaw = sin(yawRadians)
            return Vec3(
                x = vector.x * cosYaw - vector.z * sinYaw,
                y = vector.y,
                z = vector.x * sinYaw + vector.z * cosYaw
            )
        }

        fun Float.toRadians(): Float = (this / 180f * PI).toFloat()

        fun lerp(start: Float, end: Float, t: Float): Float = start + (end - start) * t
    }
}
