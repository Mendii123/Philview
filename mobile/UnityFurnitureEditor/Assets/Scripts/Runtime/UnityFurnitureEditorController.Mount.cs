using System;
using UnityEngine;

namespace PhilView.UnityFurnitureEditor
{
    /// <summary>
    /// Wall and ceiling placement (Bench, 2026-10-31). Nothing new is saved: the height was always in
    /// <c>localTransform.position.y</c> and AR replays it, so whether an item is mounted is read from
    /// the catalog id and its height (<see cref="MountOf"/>). A mounted item skips the floor's obstacle
    /// tests: a lamp on a wall does not collide with the sofa under it.
    /// </summary>
    public sealed partial class UnityFurnitureEditorController
    {
        private const float WallMountCenterMeters = 1.5f;
        private const float OffFloorMeters = 0.3f;
        private const float WallSearchMeters = 6f;
        private const float WallSurfaceMaxNormalY = 0.3f;
        private const float InsideRoomProbeMeters = 0.15f;
        private const float DefaultCeilingMeters = 2.7f;
        private const float MinCeilingMeters = 2.2f;
        private const float MaxCeilingMeters = 3.8f;
        private const float CeilingProbeStartMeters = 1.2f;
        private const float HeightStatusIntervalSeconds = 0.2f;

        private float lastHeightStatusTime;

        private FurnitureMountKind MountOf(FurnitureRuntimeInstance instance)
        {
            var id = instance.CatalogItem?.furnitureId;
            var home = FurnitureMount.HomeOf(id);
            if (home != FurnitureMountKind.Floor) return home;
            return FurnitureMount.CanMoveToWall(id) && instance.TargetLocal.y > instance.Floor.WalkableLevel + OffFloorMeters
                ? FurnitureMountKind.Wall
                : FurnitureMountKind.Floor;
        }

        private static RaycastHit[] NearestFirst(RaycastHit[] hits)
        {
            Array.Sort(hits, (a, b) => a.distance.CompareTo(b.distance));
            return hits;
        }

        private static bool IsStructure(RaycastHit hit, FloorRuntime floor)
        {
            return hit.collider.GetComponentInParent<FurnitureInstanceView>() == null &&
                   !floor.BoundaryWalls.Contains(hit.collider.gameObject) &&
                   hit.collider.gameObject != floor.FloorSurface;
        }

        /// <summary>A hit on a wall that faces into the room. The outside of an exterior wall fails the probe.</summary>
        private bool TryReadWall(RaycastHit hit, FloorRuntime floor, out Vector3 pointLocal, out Vector3 normalLocal)
        {
            var transform = floor.Root.transform;
            pointLocal = transform.InverseTransformPoint(hit.point);
            normalLocal = transform.InverseTransformDirection(hit.normal);
            if (Mathf.Abs(normalLocal.y) > WallSurfaceMaxNormalY) return false;
            normalLocal.y = 0f;
            if (normalLocal.sqrMagnitude < 0.0001f) return false;
            normalLocal.Normalize();
            var inside = pointLocal + normalLocal * InsideRoomProbeMeters;
            // Asked at floor level: from up the wall, HasFloorUnder's short ray never reaches the floor.
            inside.y = floor.WalkableLevel;
            return IsInsideFloorPlacementArea(floor, inside) && HasFloorUnder(floor, inside);
        }

        private bool TryFindWallUnderFinger(Vector2 screenPosition, FloorRuntime floor, out Vector3 pointLocal, out Vector3 normalLocal)
        {
            pointLocal = Vector3.zero;
            normalLocal = Vector3.zero;
            var ray = sceneCamera.ScreenPointToRay(screenPosition);
            foreach (var hit in NearestFirst(Physics.RaycastAll(ray, 200f, ~0, QueryTriggerInteraction.Ignore)))
            {
                if (!IsStructure(hit, floor))
                {
                    continue;
                }

                if (TryReadWall(hit, floor, out pointLocal, out normalLocal))
                {
                    return true;
                }

                // Only the outside of a wall is looked through. Over the floor there is no wall under
                // the finger, and looking on past it sent the item to the yard behind the house.
                if (Mathf.Abs(hit.normal.y) > WallSurfaceMaxNormalY)
                {
                    return false;
                }
            }

            return false;
        }

        /// <summary>The closest wall around a spot, looking out from the height a wall piece hangs at.</summary>
        private bool TryFindNearestWall(FloorRuntime floor, Vector3 local, out Vector3 pointLocal, out Vector3 normalLocal)
        {
            pointLocal = Vector3.zero;
            normalLocal = Vector3.zero;
            var transform = floor.Root.transform;
            var origin = transform.TransformPoint(new Vector3(local.x, floor.WalkableLevel + WallMountCenterMeters, local.z));
            var best = float.MaxValue;
            for (var i = 0; i < 16; i++)
            {
                var direction = transform.rotation * Quaternion.Euler(0f, i * 22.5f, 0f) * Vector3.forward;
                foreach (var hit in NearestFirst(Physics.RaycastAll(origin, direction, WallSearchMeters, ~0, QueryTriggerInteraction.Ignore)))
                {
                    if (!IsStructure(hit, floor)) continue;
                    if (hit.distance < best && TryReadWall(hit, floor, out var point, out var normal))
                    {
                        best = hit.distance;
                        pointLocal = point;
                        normalLocal = normal;
                    }

                    break;
                }
            }

            return best < float.MaxValue;
        }

        /// <summary>Flush against the wall with its back to it, its middle at the given point.</summary>
        private void SeatOnWall(FurnitureRuntimeInstance instance, Vector3 pointLocal, Vector3 normalLocal)
        {
            var size = instance.Collider.size;
            var center = instance.Collider.center;
            var furnitureId = instance.CatalogItem?.furnitureId;
            var backHeading = FurnitureMount.TryGetMeasuredBack(furnitureId, out var measured)
                ? measured
                : FurnitureMount.BackHeading(size.x, size.z);
            var yaw = EditorPlacementMath.YawForBackAgainstWall(normalLocal.x, normalLocal.z, backHeading);
            var depth = EditorPlacementMath.BoxHalfExtentAlong(size.x * 0.5f, size.z * 0.5f, yaw, normalLocal.x, normalLocal.z);
            var target = pointLocal + normalLocal * depth - Quaternion.Euler(0f, yaw, 0f) * new Vector3(center.x, 0f, center.z);
            target.y = FurnitureMount.ClampedBase(
                pointLocal.y,
                size.y,
                instance.Floor.WalkableLevel,
                CeilingLevelAt(instance.Floor, pointLocal));
            instance.TargetYaw = yaw;
            instance.TargetLocal = target;
            instance.MountPointLocal = pointLocal;
            instance.MountNormalLocal = normalLocal;
        }

        /// <summary>
        /// The ceiling over a spot: the first thing above head height, or the top of the floor's own
        /// walls where the model has no ceiling, or a standard storey when even that is implausible.
        /// </summary>
        private float CeilingLevelAt(FloorRuntime floor, Vector3 local)
        {
            var transform = floor.Root.transform;
            var origin = transform.TransformPoint(new Vector3(local.x, floor.WalkableLevel + CeilingProbeStartMeters, local.z));
            foreach (var hit in NearestFirst(Physics.RaycastAll(origin, transform.up, MaxCeilingMeters, ~0, QueryTriggerInteraction.Ignore)))
            {
                var height = transform.InverseTransformPoint(hit.point).y - floor.WalkableLevel;
                if (IsStructure(hit, floor) && height >= MinCeilingMeters && height <= MaxCeilingMeters)
                {
                    return floor.WalkableLevel + height;
                }
            }

            if (floor.VisualBounds.HasValue)
            {
                var wallsTop = floor.VisualBounds.Value.max.y - floor.WalkableLevel;
                if (wallsTop >= MinCeilingMeters && wallsTop <= MaxCeilingMeters)
                {
                    return floor.WalkableLevel + wallsTop;
                }
            }

            return floor.WalkableLevel + DefaultCeilingMeters;
        }

        private void SeatOnCeiling(FurnitureRuntimeInstance instance, Vector3 local)
        {
            local.y = Mathf.Max(CeilingLevelAt(instance.Floor, local) - instance.Collider.size.y, instance.Floor.WalkableLevel);
            instance.TargetLocal = local;
        }

        /// <summary>A newly placed wall or ceiling item goes straight to its surface. False: no wall in reach.</summary>
        private bool TryMountNewItem(FurnitureRuntimeInstance instance, Vector2 screenPosition, Vector3 tappedLocal)
        {
            var mount = FurnitureMount.HomeOf(instance.CatalogItem?.furnitureId);
            if (mount == FurnitureMountKind.Ceiling)
            {
                SeatOnCeiling(instance, tappedLocal);
                instance.RemountAfterLoad = true;
            }
            else if (TryFindWallUnderFinger(screenPosition, instance.Floor, out var point, out var normal) ||
                     TryFindNearestWall(instance.Floor, tappedLocal, out point, out normal))
            {
                if (point.y < instance.Floor.WalkableLevel + WallMountCenterMeters * 0.5f)
                {
                    point.y = instance.Floor.WalkableLevel + WallMountCenterMeters;
                }

                SeatOnWall(instance, point, normal);
                instance.RemountAfterLoad = true;
            }
            else
            {
                return false;
            }

            SnapRootToTarget(instance);
            SyncPlacementFromInstance(instance);
            return true;
        }

        /// <summary>The first seat used the catalog's size; the loaded model's real box replaces it.</summary>
        private void RemountAfterModelLoad(FurnitureRuntimeInstance instance)
        {
            Debug.Log($"UnityFurnitureEditor: model ready for {instance.CatalogItem?.furnitureId}, remount={instance.RemountAfterLoad}, box={instance.Collider.size}");
            if (!instance.RemountAfterLoad) return;
            instance.RemountAfterLoad = false;
            if (MountOf(instance) == FurnitureMountKind.Ceiling)
            {
                SeatOnCeiling(instance, instance.TargetLocal);
            }
            else
            {
                SeatOnWall(instance, instance.MountPointLocal, instance.MountNormalLocal);
            }

            SnapRootToTarget(instance);
            SyncPlacementFromInstance(instance);
        }

        /// <summary>A wall item follows the finger up, down and along, and onto another wall.</summary>
        private void DragOnWall(FurnitureRuntimeInstance instance, Vector2 screenPosition)
        {
            if (!TryFindWallUnderFinger(screenPosition, instance.Floor, out var point, out var normal))
            {
                return;
            }

            SeatOnWall(instance, point, normal);
            SyncPlacementFromInstance(instance);
            ShowHeight(instance);
        }

        private void DragOnCeiling(FurnitureRuntimeInstance instance, Vector2 screenPosition)
        {
            if (!TryProjectFingerToFloor(screenPosition, instance.Floor, out var fingerLocal))
            {
                return;
            }

            var requested = fingerLocal + dragLocalOffset;
            if (!IsInsideFloorPlacementArea(instance.Floor, requested) || !HasFloorUnder(instance.Floor, requested))
            {
                return;
            }

            SeatOnCeiling(instance, requested);
            SyncPlacementFromInstance(instance);
        }

        private void ShowHeight(FurnitureRuntimeInstance instance)
        {
            if (Time.unscaledTime - lastHeightStatusTime < HeightStatusIntervalSeconds) return;
            lastHeightStatusTime = Time.unscaledTime;
            var height = instance.TargetLocal.y - instance.Floor.WalkableLevel;
            ShowStatus(StatusSeverity.Info, $"{height:0.00} m above the floor", 1.2f);
        }

        /// <summary>The Wall button of an item that can go either way, such as a TV.</summary>
        private void ToggleSelectedWallMount()
        {
            if (!placementsById.TryGetValue(selectedPlacementId, out var instance))
            {
                return;
            }

            var pre = instance.TargetLocal;
            var preYaw = instance.TargetYaw;
            if (MountOf(instance) == FurnitureMountKind.Wall)
            {
                var floorSpot = pre;
                floorSpot.y = instance.Floor.WalkableLevel;
                if (!TryResolveDragTarget(instance, floorSpot, out var resolved, out _))
                {
                    ShowStatus(StatusSeverity.Warning, "There is no clear floor under it.", 2.2f);
                    return;
                }

                instance.TargetLocal = resolved;
            }
            else if (TryFindNearestWall(instance.Floor, pre, out var point, out var normal))
            {
                point.y = instance.Floor.WalkableLevel + WallMountCenterMeters;
                SeatOnWall(instance, point, normal);
            }
            else
            {
                ShowStatus(StatusSeverity.Warning, "Move it closer to a wall first.", 2.2f);
                return;
            }

            SyncPlacementFromInstance(instance);
            var id = instance.Placement.placementId;
            PushUndo("move", () => MoveInstanceBackQuiet(id, pre, preYaw));
            MarkDirty();
            UpdateSelectionUi();
        }
    }
}
