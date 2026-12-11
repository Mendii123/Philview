using System;
using System.Collections.Generic;
using System.Linq;
using UnityEngine;
using UnityEngine.EventSystems;

namespace PhilView.UnityFurnitureEditor
{
    public sealed partial class UnityFurnitureEditorController
    {
        private void HandleInput()
        {
            if (Input.touchSupported && Input.touchCount > 0)
            {
                HandleTouchInput();
                return;
            }

            HandleDesktopInput();
        }

        private void HandleTouchInput()
        {
            if (Input.touchCount >= 2)
            {
                primaryPointerMoved = true;
                EndDrag();

                var first = Input.GetTouch(0);
                var second = Input.GetTouch(1);
                if (IsPointerOverUi(first.position, first.fingerId) || IsPointerOverUi(second.position, second.fingerId))
                {
                    return;
                }

                var currentMid = (first.position + second.position) * 0.5f;
                var previousMid = (first.position - first.deltaPosition + second.position - second.deltaPosition) * 0.5f;
                var midDelta = currentMid - previousMid;
                PanCamera(midDelta);

                var currentDistance = Vector2.Distance(first.position, second.position);
                var previousDistance = Vector2.Distance(first.position - first.deltaPosition, second.position - second.deltaPosition);
                var pinchDelta = currentDistance - previousDistance;
                ApplyZoom(-pinchDelta * 0.01f);
                return;
            }

            var touch = Input.GetTouch(0);
            var overUi = IsPointerOverUi(touch.position, touch.fingerId);

            switch (touch.phase)
            {
                case TouchPhase.Began:
                    primaryPointerStart = touch.position;
                    primaryPointerMoved = false;
                    primaryPointerStartedOverUi = overUi;
                    if (primaryPointerStartedOverUi)
                    {
                        EndDrag();
                        return;
                    }

                    if (string.IsNullOrWhiteSpace(selectedCatalogItemId) && TryPickFurniturePlacement(touch.position, out var touchedInstance))
                    {
                        BeginDrag(touchedInstance, touch.position);
                    }
                    else
                    {
                        dragPlacementId = string.Empty;
                    }
                    break;

                case TouchPhase.Moved:
                case TouchPhase.Stationary:
                    overUi = IsPointerOverUi(touch.position, touch.fingerId);
                    if (primaryPointerStartedOverUi)
                    {
                        return;
                    }

                    if (overUi && string.IsNullOrWhiteSpace(dragPlacementId))
                    {
                        return;
                    }

                    if (!primaryPointerMoved && (touch.position - primaryPointerStart).sqrMagnitude >= TapSlopPixels * TapSlopPixels)
                    {
                        primaryPointerMoved = true;
                    }

                    if (primaryPointerMoved)
                    {
                        if (!string.IsNullOrWhiteSpace(dragPlacementId))
                        {
                            UpdateDrag(touch.position);
                        }
                        else if (topViewEnabled)
                        {
                            PanCamera(touch.deltaPosition);
                        }
                        else
                        {
                            OrbitCamera(touch.deltaPosition);
                        }
                    }
                    break;

                case TouchPhase.Ended:
                    if (primaryPointerStartedOverUi)
                    {
                        EndDrag();
                        primaryPointerStartedOverUi = false;
                        primaryPointerMoved = false;
                        return;
                    }

                    if (!string.IsNullOrWhiteSpace(dragPlacementId))
                    {
                        if (primaryPointerMoved)
                        {
                            UpdateStatus("Furniture moved.");
                        }
                        EndDrag();
                    }
                    else if (!overUi && !primaryPointerMoved)
                    {
                        // B64 instrument. Report the taps that only survive because the threshold
                        // widens while a placement is armed -- under the old flat 18px they would
                        // have been swallowed in silence. If this line never appears in the field,
                        // the widening is costing nothing and the base slop was the whole fix; if
                        // it appears often, rolled taps are common and the multiplier is earning
                        // its keep. Decide from the number rather than from opinion (U7).
                        var driftPixels = (touch.position - primaryPointerStart).magnitude;
                        if (driftPixels > cachedBaseTapSlopPixels && cachedBaseTapSlopPixels > 0f)
                        {
                            Debug.Log(
                                "UnityFurnitureEditor: recovered a drifted tap " +
                                $"drift={driftPixels:F1}px base={cachedBaseTapSlopPixels:F1}px " +
                                $"armed={!string.IsNullOrWhiteSpace(selectedCatalogItemId)}");
                        }
                        HandleTap(touch.position);
                    }
                    primaryPointerStartedOverUi = false;
                    primaryPointerMoved = false;
                    break;

                case TouchPhase.Canceled:
                    EndDrag();
                    primaryPointerStartedOverUi = false;
                    primaryPointerMoved = false;
                    break;
            }
        }

        private void HandleDesktopInput()
        {
            if (Input.GetMouseButtonDown(0))
            {
                primaryPointerStart = Input.mousePosition;
                primaryPointerMoved = false;
                primaryPointerStartedOverUi = IsPointerOverUi(Input.mousePosition);
                if (!primaryPointerStartedOverUi && string.IsNullOrWhiteSpace(selectedCatalogItemId) && TryPickFurniturePlacement(Input.mousePosition, out var touchedInstance))
                {
                    BeginDrag(touchedInstance, Input.mousePosition);
                }
                else
                {
                    dragPlacementId = string.Empty;
                }
            }

            if (Input.GetMouseButton(0) && !primaryPointerStartedOverUi && !IsPointerOverUi(Input.mousePosition))
            {
                var current = (Vector2)Input.mousePosition;
                if (!primaryPointerMoved && (current - primaryPointerStart).sqrMagnitude >= TapSlopPixels * TapSlopPixels)
                {
                    primaryPointerMoved = true;
                }

                if (primaryPointerMoved)
                {
                    if (!string.IsNullOrWhiteSpace(dragPlacementId))
                    {
                        UpdateDrag(current);
                    }
                    else
                    {
                        var delta = new Vector2(Input.GetAxis("Mouse X"), Input.GetAxis("Mouse Y")) * 16f;
                        if (topViewEnabled)
                        {
                            PanCamera(delta);
                        }
                        else
                        {
                            OrbitCamera(delta * 0.35f);
                        }
                    }
                }
            }

            if (Input.GetMouseButtonUp(0) && !string.IsNullOrWhiteSpace(dragPlacementId))
            {
                if (primaryPointerMoved)
                {
                    UpdateStatus("Furniture moved.");
                }
                EndDrag();
                primaryPointerStartedOverUi = false;
            }
            else if (Input.GetMouseButtonUp(0) && !primaryPointerStartedOverUi && !IsPointerOverUi(Input.mousePosition) && !primaryPointerMoved)
            {
                HandleTap(Input.mousePosition);
                primaryPointerStartedOverUi = false;
            }
            else if (Input.GetMouseButtonUp(0))
            {
                primaryPointerStartedOverUi = false;
            }

            if (Input.GetMouseButton(2) && !IsPointerOverUi(Input.mousePosition))
            {
                var delta = new Vector2(Input.GetAxis("Mouse X"), Input.GetAxis("Mouse Y")) * 18f;
                PanCamera(delta);
            }

            var scroll = Input.mouseScrollDelta.y;
            if (Mathf.Abs(scroll) > 0.01f)
            {
                ApplyZoom(-scroll * 0.5f);
            }
        }

        private void HandleTap(Vector2 screenPosition)
        {
            if (!string.IsNullOrWhiteSpace(selectedCatalogItemId))
            {
                TryPlaceSelectedCatalogItem(screenPosition);
                return;
            }

            if (TryPickFurniturePlacement(screenPosition, out var touchedInstance))
            {
                SelectPlacement(touchedInstance.Placement.placementId);
                return;
            }

            SelectPlacement(string.Empty);
        }

        private void OrbitCamera(Vector2 delta)
        {
            orbitYaw += delta.x * OrbitSpeed;
            orbitPitch = Mathf.Clamp(orbitPitch - delta.y * OrbitSpeed, 20f, 75f);
            RefreshCamera();
        }

        private void PanCamera(Vector2 screenDelta)
        {
            if (topViewEnabled)
            {
                var topViewWorldUnitsPerPixel = (topViewSize * 2f) / Mathf.Max(Screen.height, 1f);
                topViewTarget += new Vector3(
                    -screenDelta.x * topViewWorldUnitsPerPixel,
                    0f,
                    -screenDelta.y * topViewWorldUnitsPerPixel
                );
                RefreshCamera();
                return;
            }

            var flatForward = sceneCamera.transform.forward;
            flatForward.y = 0f;
            flatForward = flatForward.sqrMagnitude > 0.0001f ? flatForward.normalized : Vector3.forward;
            var flatRight = sceneCamera.transform.right;
            flatRight.y = 0f;
            flatRight = flatRight.sqrMagnitude > 0.0001f ? flatRight.normalized : Vector3.right;

            var worldUnitsPerPixel = (orbitDistance / Mathf.Max(Screen.height, 1f)) * PerspectivePanFactor;
            orbitTarget += (-flatRight * screenDelta.x + -flatForward * screenDelta.y) * worldUnitsPerPixel;
            topViewTarget = orbitTarget;
            RefreshCamera();
        }

        private void ApplyZoom(float delta)
        {
            if (topViewEnabled)
            {
                topViewSize = Mathf.Clamp(topViewSize * Mathf.Exp(delta * 0.08f), 3f, 40f);
            }
            else
            {
                orbitDistance = Mathf.Clamp(orbitDistance * Mathf.Exp(delta * 0.08f), 3f, 40f);
            }
            RefreshCamera();
        }

        private void TryPlaceSelectedCatalogItem(Vector2 screenPosition)
        {
            // B64: this method used to have one exit that spoke and one that said nothing at all,
            // so a rejected placement was indistinguishable from a dead editor -- the customer taps
            // the floor and the app simply ignores them. Every exit now reports, and the two causes
            // below are separated rather than merged, because they need different remedies: one is
            // "pick a floor", the other is "this item is gone from the catalog".
            // Each also logs, so which branch fired is answerable from logcat without another export.
            var floor = GetActiveFloor();
            if (floor == null)
            {
                Debug.Log(
                    "UnityFurnitureEditor: placement rejected -- no active floor " +
                    $"(activeFloorId='{activeFloorId}', floors={floorsById.Count})");
                ShowStatus(StatusSeverity.Warning, "Choose a floor before placing furniture.", 2.4f);
                return;
            }

            if (!catalogById.TryGetValue(selectedCatalogItemId, out var catalogItem))
            {
                Debug.Log(
                    $"UnityFurnitureEditor: placement rejected -- catalog item '{selectedCatalogItemId}' " +
                    $"not in catalog (catalog={catalogById.Count})");
                ShowStatus(StatusSeverity.Warning, "That furniture is no longer in the catalog.", 2.4f);
                // Drop the stale selection, or every later tap repeats this same rejection.
                selectedCatalogItemId = string.Empty;
                RefreshCatalogList();
                return;
            }

            var mountHome = FurnitureMount.HomeOf(catalogItem.furnitureId);
            var localPoint = Vector3.zero;
            var tappedWall = mountHome == FurnitureMountKind.Wall &&
                             TryFindWallUnderFinger(screenPosition, floor, out localPoint, out _);
            if (!tappedWall && !TryRaycastActiveFloor(screenPosition, floor, out localPoint))
            {
                Debug.Log(
                    $"UnityFurnitureEditor: placement missed floor '{floor.Model.floorId}' " +
                    $"at screen ({screenPosition.x:0}, {screenPosition.y:0})");
                ShowStatus(StatusSeverity.Warning, "Tap inside the active floor to place furniture.", 2.2f);
                return;
            }

            localPoint = tappedWall ? localPoint : ApplyGridSnap(localPoint);

            // U6: nothing here used to consider existing furniture, so a tap could drop an item
            // straight inside another one. The size is the catalog footprint because the model has
            // not loaded yet -- an estimate, which is why this nudges rather than refuses.
            var placementFootprint = new Vector3(
                Mathf.Max(catalogItem.footprintWidthMeters, 0.05f),
                Mathf.Max(catalogItem.heightMeters, 0.05f),
                Mathf.Max(catalogItem.footprintDepthMeters, 0.05f)
            );
            var requestedLocal = localPoint;
            // A wall or ceiling item is above the furniture, so the floor around the tap has no say.
            var freeLocal = localPoint;
            var foundFreeSpot = mountHome != FurnitureMountKind.Floor || TryFindFreeLocalSpot(
                floor,
                localPoint,
                placementFootprint,
                Quaternion.identity,
                ignoreRoot: null,
                out freeLocal
            );
            if (foundFreeSpot)
            {
                localPoint = freeLocal;
            }
            var wasRelocated = foundFreeSpot && (freeLocal - requestedLocal).sqrMagnitude > 0.0001f;
            if (!foundFreeSpot || wasRelocated)
            {
                // Which collider refused the tapped spot: the one question a relocation raises.
                IsLocalSpotFree(floor, requestedLocal, Vector3.Max(placementFootprint * 0.45f, Vector3.one * 0.02f), Quaternion.identity, null);
                Debug.Log($"UnityFurnitureEditor: placement spot ({requestedLocal.x:F2}, {requestedLocal.y:F2}, {requestedLocal.z:F2}) refused by {DescribeSpotBlocker(floor)}");
            }

            var placement = new FurniturePlacement
            {
                placementId = Guid.NewGuid().ToString("N"),
                furnitureId = catalogItem.furnitureId,
                floorId = floor.Model.floorId,
                createdAtEpochMs = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds(),
                updatedAtEpochMs = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds(),
                localTransform = new Transform3D
                {
                    position = new Vec3 { x = localPoint.x, y = localPoint.y, z = localPoint.z },
                    rotationEulerDeg = new Vec3(),
                    scale = new Vec3 { x = 1f, y = 1f, z = 1f }
                }
            };

            var instance = CreateFurnitureInstance(placement, true);
            if (instance == null)
            {
                ShowStatus(StatusSeverity.Error, "Unable to place that furniture.", 2.4f);
                return;
            }

            var newId = instance.Placement.placementId;
            var label = string.IsNullOrWhiteSpace(catalogItem.name) ? catalogItem.furnitureId : catalogItem.name;
            var mounted = mountHome != FurnitureMountKind.Floor && TryMountNewItem(instance, screenPosition, requestedLocal);
            PushUndo($"place {label}", () => RemovePlacementQuiet(newId));
            MarkDirty();

            selectedCatalogItemId = string.Empty;
            RefreshCatalogList();
            SelectPlacement(newId);

            // Say which of the three things happened, rather than reporting success identically in
            // all of them -- the customer can see the item is not where they tapped.
            if (mountHome != FurnitureMountKind.Floor)
            {
                ShowStatus(
                    mounted ? StatusSeverity.Success : StatusSeverity.Warning,
                    mounted
                        ? $"Placed {label}. Drag it to move it."
                        : $"Placed {label}. No wall nearby, so drag it onto one.",
                    2.2f);
            }
            else if (!foundFreeSpot)
            {
                ShowStatus(StatusSeverity.Warning, $"Placed {label} on top of another item.", 2.4f);
            }
            else if (wasRelocated)
            {
                ShowStatus(StatusSeverity.Info, $"Placed {label} beside that spot - it was taken.", 2.2f);
            }
            else
            {
                ShowStatus(StatusSeverity.Success, $"Placed {label}.", 1.8f);
            }
        }

        private void SelectPlacement(string placementId)
        {
            SetRotateHoldDirection(0);

            if (!string.IsNullOrWhiteSpace(selectedPlacementId) &&
                placementsById.TryGetValue(selectedPlacementId, out var previous))
            {
                SetSelectionVisible(previous, false);
            }

            selectedPlacementId = placementId;
            if (!string.IsNullOrWhiteSpace(selectedPlacementId) &&
                placementsById.TryGetValue(selectedPlacementId, out var current))
            {
                SetSelectionVisible(current, true);
            }

            UpdateSelectionUi();
        }

        private void SetSelectionVisible(FurnitureRuntimeInstance instance, bool visible)
        {
            if (instance?.SelectionRenderer == null)
            {
                return;
            }

            UpdateSelectionVisual(instance);
            SetRendererVisible(instance.SelectionRenderer, visible);
        }

        private void NudgeSelected(Vector3 localDelta)
        {
            if (!placementsById.TryGetValue(selectedPlacementId, out var instance))
            {
                return;
            }

            var pre = instance.TargetLocal;
            var preYaw = instance.TargetYaw;
            var targetLocal = pre + new Vector3(localDelta.x, 0f, localDelta.z);
            if (!TryMoveInstanceToLocal(instance, targetLocal))
            {
                ShowStatus(StatusSeverity.Warning, "Movement blocked by another object, wall, or floor bounds.", 2.2f);
                return;
            }

            SyncPlacementFromInstance(instance);
            var id = instance.Placement.placementId;
            PushUndo("move", () => MoveInstanceBackQuiet(id, pre, preYaw));
            MarkDirty();
            ShowStatus(StatusSeverity.Success, "Furniture moved.", 1.4f);
        }

        /// <summary>
        /// Eases every visible item's root toward its logical pose. Frame-rate independent, and
        /// exact once within a millimetre / a tenth of a degree, so a settled item is not left
        /// creeping forever.
        /// </summary>
        private void UpdateEasing()
        {
            var factor = EditorPlacementMath.EaseFactor(DragEaseSharpness, Time.unscaledDeltaTime);
            var moved = false;
            foreach (var instance in placementsById.Values)
            {
                if (instance.Root == null || !instance.Root.activeInHierarchy)
                {
                    continue;
                }

                var rootTransform = instance.Root.transform;
                var position = rootTransform.localPosition;
                if (position != instance.TargetLocal)
                {
                    rootTransform.localPosition = (position - instance.TargetLocal).sqrMagnitude < 0.000001f
                        ? instance.TargetLocal
                        : Vector3.Lerp(position, instance.TargetLocal, factor);
                    moved = true;
                }

                var yaw = rootTransform.localEulerAngles.y;
                var gap = Mathf.DeltaAngle(yaw, instance.TargetYaw);
                if (Mathf.Abs(gap) > 0.0001f)
                {
                    var nextYaw = Mathf.Abs(gap) < 0.1f ? instance.TargetYaw : yaw + gap * factor;
                    rootTransform.localRotation = Quaternion.Euler(0f, nextYaw, 0f);
                    moved = true;
                }
            }

            if (moved)
            {
                Physics.SyncTransforms();
            }
        }

        /// <summary>Puts the root exactly on its target -- for creation-like moves that must not glide.</summary>
        private static void SnapRootToTarget(FurnitureRuntimeInstance instance)
        {
            instance.Root.transform.localPosition = instance.TargetLocal;
            instance.Root.transform.localRotation = Quaternion.Euler(0f, instance.TargetYaw, 0f);
            Physics.SyncTransforms();
        }

        private void RotateSelected(float deltaDegrees, bool announce = true)
        {
            if (!placementsById.TryGetValue(selectedPlacementId, out var instance))
            {
                return;
            }

            // A held spin is already continuous, so the root follows the target directly.
            instance.TargetYaw = EditorPlacementMath.NormalizeYaw(instance.TargetYaw + deltaDegrees);
            instance.Root.transform.localRotation = Quaternion.Euler(0f, instance.TargetYaw, 0f);
            SyncPlacementFromInstance(instance);
            if (announce)
            {
                ShowStatus(StatusSeverity.Success, "Furniture rotated.", 1.4f);
            }
        }

        private void DuplicateSelected()
        {
            if (!placementsById.TryGetValue(selectedPlacementId, out var instance))
            {
                return;
            }

            var clone = ClonePlacement(instance.Placement);

            // U6: the clone used to be offset by MoveStepMeters (0.15m) and created without any
            // check, so duplicating anything wider than 30cm put the copy INSIDE the original --
            // which is most furniture. Start from the source's own measured width so the copy lands
            // clear of it, then search outward for somewhere it actually fits.
            var sourceSize = instance.Collider != null
                ? instance.Collider.bounds.size
                : Vector3.one * MoveStepMeters;
            var sourceLocal = new Vector3(
                clone.localTransform.position.x,
                clone.localTransform.position.y,
                clone.localTransform.position.z
            );
            var mountedCopy = MountOf(instance) != FurnitureMountKind.Floor;
            var desiredLocal = mountedCopy
                ? sourceLocal + Quaternion.Euler(0f, instance.TargetYaw, 0f) * Vector3.right * Mathf.Max(instance.Collider.size.x, MoveStepMeters)
                : ApplyGridSnap(sourceLocal + new Vector3(
                    Mathf.Max(sourceSize.x, MoveStepMeters),
                    0f,
                    0f
                ));

            var freeLocal = desiredLocal;
            var foundFreeSpot = mountedCopy || TryFindFreeLocalSpot(
                instance.Floor,
                desiredLocal,
                sourceSize,
                instance.Root.transform.rotation,
                ignoreRoot: instance.Root.transform,
                out freeLocal
            );
            var clonePosition = foundFreeSpot ? freeLocal : desiredLocal;
            clone.localTransform.position.x = clonePosition.x;
            clone.localTransform.position.y = clonePosition.y;
            clone.localTransform.position.z = clonePosition.z;
            clone.createdAtEpochMs = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds();
            clone.updatedAtEpochMs = clone.createdAtEpochMs;
            var duplicated = CreateFurnitureInstance(clone, true);
            if (duplicated == null)
            {
                ShowStatus(StatusSeverity.Error, "Unable to duplicate that furniture.", 2.4f);
                return;
            }

            var newId = duplicated.Placement.placementId;
            PushUndo("duplicate", () => RemovePlacementQuiet(newId));
            MarkDirty();

            SelectPlacement(newId);
            if (foundFreeSpot)
            {
                ShowStatus(StatusSeverity.Success, "Furniture duplicated.", 1.6f);
            }
            else
            {
                // The floor around it is crowded. The copy still exists and is selected, so the
                // customer can drag it somewhere -- but they are told, rather than left to notice
                // two items occupying one space.
                ShowStatus(StatusSeverity.Warning, "Duplicated, but there was no clear space nearby.", 2.4f);
            }
        }

        private void RequestDeleteSelected()
        {
            if (!placementsById.TryGetValue(selectedPlacementId, out var instance))
            {
                return;
            }

            var label = string.IsNullOrWhiteSpace(instance.CatalogItem?.name)
                ? "this item"
                : instance.CatalogItem.name;

            ShowConfirm(
                "Delete furniture?",
                $"Remove {label} from this floor? You can undo this right after with the Undo button.",
                "Delete",
                ButtonStyle.Danger,
                DeleteSelected
            );
        }

        private void DeleteSelected()
        {
            if (!placementsById.TryGetValue(selectedPlacementId, out var instance))
            {
                return;
            }

            SetRotateHoldDirection(0);
            var snapshot = ClonePlacement(instance.Placement);
            snapshot.placementId = instance.Placement.placementId;
            RemovePlacementQuiet(selectedPlacementId);
            PushUndo("delete", () =>
            {
                var restored = CreateFurnitureInstance(snapshot, true);
                if (restored != null)
                {
                    SelectPlacement(restored.Placement.placementId);
                }
            });
            MarkDirty();
            ShowStatus(StatusSeverity.Info, "Furniture deleted.", 1.8f);
        }

        private void RemovePlacementQuiet(string placementId)
        {
            if (!placementsById.TryGetValue(placementId, out var instance))
            {
                return;
            }

            if (selectedPlacementId == placementId)
            {
                SetRotateHoldDirection(0);
            }

            placementsById.Remove(placementId);
            if (layoutByFloorId.TryGetValue(instance.Placement.floorId, out var floorLayout))
            {
                floorLayout.placements.RemoveAll(p => p.placementId == placementId);
                floorLayout.updatedAtEpochMs = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds();
            }

            if (instance.Root != null)
            {
                Destroy(instance.Root);
            }

            if (selectedPlacementId == placementId)
            {
                selectedPlacementId = string.Empty;
                UpdateSelectionUi();
            }

            UpdateChips();
        }

        private void MoveInstanceBackQuiet(string placementId, Vector3 localPosition, float yawDegrees)
        {
            if (!placementsById.TryGetValue(placementId, out var instance))
            {
                return;
            }

            instance.TargetLocal = localPosition;
            instance.TargetYaw = EditorPlacementMath.NormalizeYaw(yawDegrees);
            SnapRootToTarget(instance);
            SyncPlacementFromInstance(instance);
        }

        private void BeginRotateHold(int direction)
        {
            if (!placementsById.TryGetValue(selectedPlacementId, out var instance))
            {
                return;
            }

            preRotateHoldYaw = instance.TargetYaw;
            preRotateHoldLocal = instance.TargetLocal;
            rotatePressStartTime = Time.unscaledTime;
            // The spin itself waits for the hold threshold (UpdateContinuousRotation), so a quick
            // tap never nudges the item before its 45-degree step.
            SetRotateHoldDirection(direction);
        }

        /// <summary>
        /// A tap turns 45 degrees; a hold has already spun freely and now settles on the nearest 15.
        /// The root eases to the result. Rotation never refuses: if the turned item no longer fits,
        /// it shifts to the nearest spot that does, or stays overlapping where nothing does. The
        /// pointer relay can report the release more than once (up, exit, disable): only the first,
        /// while the press is live, counts.
        /// </summary>
        private void EndRotateHold()
        {
            var direction = rotateHoldDirection;
            SetRotateHoldDirection(0);
            if (direction == 0 || !placementsById.TryGetValue(selectedPlacementId, out var instance))
            {
                return;
            }

            var held = EditorPlacementMath.IsHoldGesture(Time.unscaledTime - rotatePressStartTime, RotateHoldThresholdSeconds);
            instance.TargetYaw = held
                ? EditorPlacementMath.SnapYaw(instance.TargetYaw, RotateStepDegrees)
                : EditorPlacementMath.TapRotateYaw(instance.TargetYaw, direction, RotateTapStepDegrees);

            if (MountOf(instance) == FurnitureMountKind.Floor &&
                TestInstancePose(instance, instance.TargetLocal, instance.TargetYaw) != DragBlockReason.None &&
                TryResolveDragTarget(instance, instance.TargetLocal, out var refit, out _))
            {
                instance.TargetLocal = refit;
            }

            SyncPlacementFromInstance(instance);
            if (Mathf.Abs(Mathf.DeltaAngle(instance.TargetYaw, preRotateHoldYaw)) < 0.01f &&
                (instance.TargetLocal - preRotateHoldLocal).sqrMagnitude < 0.000001f)
            {
                return;
            }

            var targetId = instance.Placement.placementId;
            var preYaw = preRotateHoldYaw;
            var preLocal = preRotateHoldLocal;
            PushUndo("rotate", () => MoveInstanceBackQuiet(targetId, preLocal, preYaw));
            MarkDirty();
            ShowStatus(StatusSeverity.Success, $"Rotated to {Mathf.RoundToInt(instance.TargetYaw)}°.", 1.2f);
        }

        private void SyncPlacementFromInstance(FurnitureRuntimeInstance instance)
        {
            // The target, not the root: the root may still be easing toward it.
            var localPosition = instance.TargetLocal;
            instance.Placement.localTransform.position.x = localPosition.x;
            instance.Placement.localTransform.position.y = localPosition.y;
            instance.Placement.localTransform.position.z = localPosition.z;
            instance.Placement.localTransform.rotationEulerDeg.y = instance.TargetYaw;
            instance.Placement.updatedAtEpochMs = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds();

            if (layoutByFloorId.TryGetValue(instance.Placement.floorId, out var floorLayout))
            {
                floorLayout.updatedAtEpochMs = instance.Placement.updatedAtEpochMs;
            }
        }

        private bool ContainsPoint(Polygon2D polygon, float x, float z)
        {
            if (polygon?.points == null || polygon.points.Count < 3)
            {
                return false;
            }

            var inside = false;
            for (var i = 0; i < polygon.points.Count; i++)
            {
                var j = (i + polygon.points.Count - 1) % polygon.points.Count;
                var pi = polygon.points[i];
                var pj = polygon.points[j];
                var intersect = ((pi.z > z) != (pj.z > z)) &&
                                (x < (pj.x - pi.x) * (z - pi.z) / Mathf.Max(pj.z - pi.z, 0.0001f) + pi.x);
                if (intersect)
                {
                    inside = !inside;
                }
            }

            return inside;
        }

        private bool IsInsideBlockedArea(IEnumerable<Polygon2D> blockedAreas, float x, float z)
        {
            return blockedAreas != null && blockedAreas.Any(area => ContainsPoint(area, x, z));
        }

        private FurniturePlacement ClonePlacement(FurniturePlacement source)
        {
            return new FurniturePlacement
            {
                placementId = Guid.NewGuid().ToString("N"),
                furnitureId = source.furnitureId,
                floorId = source.floorId,
                localTransform = new Transform3D
                {
                    position = new Vec3
                    {
                        x = source.localTransform.position.x,
                        y = source.localTransform.position.y,
                        z = source.localTransform.position.z
                    },
                    rotationEulerDeg = new Vec3
                    {
                        x = source.localTransform.rotationEulerDeg.x,
                        y = source.localTransform.rotationEulerDeg.y,
                        z = source.localTransform.rotationEulerDeg.z
                    },
                    scale = new Vec3
                    {
                        x = source.localTransform.scale.x,
                        y = source.localTransform.scale.y,
                        z = source.localTransform.scale.z
                    }
                }
            };
        }

        private bool IsPointerOverUi(Vector2 screenPosition, int fingerId = -1)
        {
            if (EventSystem.current == null)
            {
                return false;
            }

            var pointerData = new PointerEventData(EventSystem.current)
            {
                position = screenPosition,
                pointerId = fingerId
            };

            uiRaycastResults.Clear();
            EventSystem.current.RaycastAll(pointerData, uiRaycastResults);
            return uiRaycastResults.Count > 0;
        }

        private bool TryPickFurniturePlacement(Vector2 screenPosition, out FurnitureRuntimeInstance instance)
        {
            instance = null;
            var ray = sceneCamera.ScreenPointToRay(screenPosition);
            var hits = Physics.RaycastAll(ray, 300f, ~0, QueryTriggerInteraction.Ignore);
            if (hits == null || hits.Length == 0)
            {
                return false;
            }

            Array.Sort(hits, (left, right) => left.distance.CompareTo(right.distance));
            foreach (var hit in hits)
            {
                var view = hit.collider.GetComponentInParent<FurnitureInstanceView>();
                if (view == null || !placementsById.TryGetValue(view.PlacementId, out var candidate))
                {
                    continue;
                }

                if (candidate.Placement.floorId != activeFloorId)
                {
                    continue;
                }

                instance = candidate;
                return true;
            }

            return false;
        }

        private void BeginDrag(FurnitureRuntimeInstance instance, Vector2 screenPosition)
        {
            if (instance == null)
            {
                dragPlacementId = string.Empty;
                preDragPlacementId = string.Empty;
                return;
            }

            SelectPlacement(instance.Placement.placementId);
            dragPlacementId = instance.Placement.placementId;
            preDragPlacementId = instance.Placement.placementId;
            preDragLocalPosition = instance.TargetLocal;
            preDragYaw = instance.TargetYaw;
            // An item already against a wall starts the drag "on" that wall, so the back-to-wall
            // turn cannot undo an angle the customer set by hand earlier.
            lastSnappedWallKey = TrySnapToWall(instance, instance.TargetLocal, instance.TargetYaw, out _, out _, out var startWallKey)
                ? startWallKey
                : null;
            ShowFloorGrid(instance.Floor);

            if (TryProjectFingerToFloor(screenPosition, instance.Floor, out var hitLocal))
            {
                dragLocalOffset = instance.TargetLocal - hitLocal;
                dragLocalOffset.y = 0f;
            }
            else
            {
                dragLocalOffset = Vector3.zero;
            }
        }

        /// <summary>
        /// The floor-level point under the finger, wherever it is -- over another room, over a wall,
        /// outside the building. A drag needs the finger's position even where the item cannot go;
        /// what is legal is decided afterwards by <see cref="TryResolveDragTarget"/>.
        /// </summary>
        private bool TryProjectFingerToFloor(Vector2 screenPosition, FloorRuntime floor, out Vector3 localPoint)
        {
            if (TryRaycastActiveFloor(screenPosition, floor, out localPoint))
            {
                return true;
            }

            return TryRaycastFloorPlaneUnconstrained(screenPosition, floor, out localPoint);
        }

        private void UpdateDrag(Vector2 screenPosition)
        {
            if (string.IsNullOrWhiteSpace(dragPlacementId) || !placementsById.TryGetValue(dragPlacementId, out var instance))
            {
                return;
            }

            var mount = MountOf(instance);
            if (mount == FurnitureMountKind.Wall)
            {
                DragOnWall(instance, screenPosition);
                return;
            }

            if (mount == FurnitureMountKind.Ceiling)
            {
                DragOnCeiling(instance, screenPosition);
                return;
            }

            if (!TryProjectFingerToFloor(screenPosition, instance.Floor, out var fingerLocal))
            {
                // The finger is above the horizon: there is no floor point to aim at.
                HidePlacementGhost();
                return;
            }

            var requestedLocal = fingerLocal + dragLocalOffset;
            requestedLocal.y = instance.Floor.WalkableLevel;

            // The item goes wherever the finger is, across walls and into other rooms. If it does
            // not fit there it takes the nearest spot that does -- pushed into a wall it rests flush
            // against it instead of freezing (the old swept cast refused EVERY direction once the
            // box touched anything, which is what stranded items at walls).
            if (TryResolveDragTarget(instance, requestedLocal, out var resolvedLocal, out var reason))
            {
                resolvedLocal = ApplyWallSnap(instance, resolvedLocal);
                instance.TargetLocal = resolvedLocal;
                SyncPlacementFromInstance(instance);
                ShowPlacementGhost(instance, resolvedLocal, allowed: true);
                return;
            }

            // Nothing fits anywhere near the finger. The item stays at its last legal spot; the red
            // ghost at the finger shows where they are pointing, and the next finger move tries
            // again, so the drag never locks up.
            ShowPlacementGhost(instance, requestedLocal, allowed: false);

            // Throttled: UpdateDrag runs every frame and an unthrottled toast would rewrite itself
            // for as long as the customer keeps pointing at the blocked spot.
            if (Time.unscaledTime - lastBlockedDragMessageTime >= BlockedDragMessageIntervalSeconds)
            {
                lastBlockedDragMessageTime = Time.unscaledTime;
                ShowStatus(StatusSeverity.Info, DescribeDragBlock(reason), 1.6f);
                Debug.Log($"UnityFurnitureEditor: drag target refused ({reason}) by {DescribeSpotBlocker(instance.Floor)}");
            }
        }

        /// <summary>
        /// Clicks a free spot flush against a wall within <see cref="WallSnapBandMeters"/>, and the
        /// first time a drag reaches a given wall turns a measured wall-type item (sofa, bed, ...)
        /// so its back faces it. A manual rotation is never undone: the turn fires once per wall per
        /// drag. Furniture never counts as a wall. Returns the (possibly) snapped spot.
        /// </summary>
        private Vector3 ApplyWallSnap(FurnitureRuntimeInstance instance, Vector3 spot)
        {
            if (!TrySnapToWall(instance, spot, instance.TargetYaw, out var snapped, out var wallNormal, out var wallKey))
            {
                lastSnappedWallKey = null;
                return spot;
            }

            if (wallKey == lastSnappedWallKey)
            {
                return snapped;
            }

            lastSnappedWallKey = wallKey;
            if (!FurnitureWallFacing.TryGetBackHeading(instance.CatalogItem?.furnitureId, out var backHeading))
            {
                return snapped;
            }

            var turnedYaw = EditorPlacementMath.YawForBackAgainstWall(wallNormal.x, wallNormal.z, backHeading);
            if (Mathf.Abs(Mathf.DeltaAngle(turnedYaw, instance.TargetYaw)) < 0.5f)
            {
                return snapped;
            }

            // Place the turned item flush against the SAME wall directly: find the box face that
            // touches the wall at the old yaw, then stand the turned box on that face. (Re-snapping
            // from a spot pulled clear of the wall could not reach it -- the cast is only 15 cm --
            // and in a narrow room it reached the opposite wall instead.) Keep the old yaw if the
            // turned item does not fit there.
            var turnedSpot = FlushPoseAgainstWall(instance, snapped, instance.TargetYaw, turnedYaw, wallNormal);
            if (TestInstancePose(instance, turnedSpot, turnedYaw) == DragBlockReason.None)
            {
                instance.TargetYaw = turnedYaw;
                return turnedSpot;
            }

            return snapped;
        }

        /// <summary>
        /// The root position that puts the item, turned to <paramref name="newYaw"/>, flush against the
        /// wall it currently touches at <paramref name="oldYaw"/> (normal <paramref name="wallNormal"/>,
        /// floor-local, pointing into the room).
        /// </summary>
        private static Vector3 FlushPoseAgainstWall(
            FurnitureRuntimeInstance instance, Vector3 spot, float oldYaw, float newYaw, Vector3 wallNormal)
        {
            var center = instance.Collider.center;
            var size = instance.Collider.size;
            var hx = Mathf.Max(size.x * 0.5f - FlushMarginMeters, 0.02f);
            var hz = Mathf.Max(size.z * 0.5f - FlushMarginMeters, 0.02f);
            var offset = new Vector3(center.x, 0f, center.z);

            var oldFootprint = spot + Quaternion.Euler(0f, oldYaw, 0f) * offset;
            var wallFace = oldFootprint - wallNormal * EditorPlacementMath.BoxHalfExtentAlong(hx, hz, oldYaw, wallNormal.x, wallNormal.z);
            var newFootprint = wallFace + wallNormal * EditorPlacementMath.BoxHalfExtentAlong(hx, hz, newYaw, wallNormal.x, wallNormal.z);
            var newSpot = newFootprint - Quaternion.Euler(0f, newYaw, 0f) * offset;
            newSpot.y = spot.y;
            return newSpot;
        }

        /// <summary>
        /// Box-casts the item's lifted test box from <paramref name="spot"/> along the floor's and the
        /// item's own four horizontal axes, <see cref="WallSnapBandMeters"/> long, and moves it up to
        /// the nearest near-vertical non-furniture surface. Hits at distance 0 (already touching) are
        /// skipped: the spot came from a free-spot test, so it does not overlap anything.
        /// </summary>
        private bool TrySnapToWall(
            FurnitureRuntimeInstance instance,
            Vector3 spot,
            float yawDegrees,
            out Vector3 snapped,
            out Vector3 wallNormalLocal,
            out string wallKey)
        {
            snapped = spot;
            wallNormalLocal = Vector3.zero;
            wallKey = null;

            var floorTransform = instance.Floor.Root.transform;
            var yaw = Quaternion.Euler(0f, yawDegrees, 0f);
            var center = instance.Collider.center;
            var size = instance.Collider.size;
            var halfExtents = Vector3.Max(
                new Vector3(size.x * 0.5f - FlushMarginMeters, size.y * 0.5f, size.z * 0.5f - FlushMarginMeters),
                Vector3.one * 0.02f);
            var liftedHalf = new Vector3(
                halfExtents.x,
                Mathf.Max(halfExtents.y - ObstacleStepHeightMeters * 0.5f, 0.02f),
                halfExtents.z);
            var footprintLocal = spot + yaw * new Vector3(center.x, 0f, center.z);
            var worldCenter = floorTransform.TransformPoint(footprintLocal)
                + floorTransform.up * (ObstacleStepHeightMeters + liftedHalf.y);
            var worldRotation = floorTransform.rotation * yaw;

            var bestDistance = float.MaxValue;
            var bestDirectionLocal = Vector3.zero;
            RaycastHit bestHit = default;
            for (var i = 0; i < 8; i++)
            {
                var axis = (i % 4) switch { 0 => Vector3.forward, 1 => Vector3.back, 2 => Vector3.right, _ => Vector3.left };
                var directionLocal = i < 4 ? axis : yaw * axis;
                var directionWorld = floorTransform.TransformDirection(directionLocal);
                var hits = Physics.BoxCastAll(
                    worldCenter, liftedHalf, directionWorld, worldRotation, WallSnapBandMeters, ~0, QueryTriggerInteraction.Ignore);
                foreach (var hit in hits)
                {
                    if (hit.distance <= 0f || hit.distance >= bestDistance ||
                        hit.collider.gameObject.layer == FloorLayer ||
                        hit.collider.transform.IsChildOf(instance.Root.transform) ||
                        hit.collider.GetComponentInParent<FurnitureInstanceView>() != null ||
                        Mathf.Abs(hit.normal.y) > 0.3f)
                    {
                        continue;
                    }

                    bestDistance = hit.distance;
                    bestDirectionLocal = directionLocal;
                    bestHit = hit;
                }
            }

            if (bestDistance == float.MaxValue)
            {
                return false;
            }

            var normal = floorTransform.InverseTransformDirection(bestHit.normal);
            normal.y = 0f;
            if (normal.sqrMagnitude < 0.0001f)
            {
                return false;
            }

            normal.Normalize();
            snapped = spot + bestDirectionLocal * Mathf.Max(bestDistance - FlushMarginMeters, 0f);
            snapped.y = spot.y;
            if (TestInstancePose(instance, snapped, yawDegrees) != DragBlockReason.None)
            {
                snapped = spot;
                return false;
            }

            wallNormalLocal = normal;
            // One mesh collider can hold every wall of a floor, so the key carries the facing too.
            var facing = Mathf.RoundToInt(EditorPlacementMath.HeadingDegrees(normal.x, normal.z) / 15f);
            wallKey = $"{bestHit.collider.GetInstanceID()}:{facing}";
            return true;
        }

        /// <summary>Formats what refused the last spot -- only for a (throttled) log line, never per candidate.</summary>
        private string DescribeSpotBlocker(FloorRuntime floor)
        {
            if (lastSpotBlocker == null)
            {
                return "no floor under the spot";
            }

            var parent = lastSpotBlocker.transform.parent != null ? lastSpotBlocker.transform.parent.name : "-";
            var centre = floor?.Root != null
                ? floor.Root.transform.InverseTransformPoint(lastSpotBlocker.bounds.center)
                : lastSpotBlocker.bounds.center;
            return $"{lastSpotBlocker.name} (parent {parent}, bounds centre {centre} size {lastSpotBlocker.bounds.size})";
        }

        private static string DescribeDragBlock(DragBlockReason reason)
        {
            return reason switch
            {
                DragBlockReason.Wall => "A wall is in the way.",
                DragBlockReason.Crowded => "Other furniture is in the way.",
                DragBlockReason.Hole => "There's no floor there.",
                _ => "That spot is outside the room."
            };
        }

        private void EndDrag()
        {
            if (!string.IsNullOrWhiteSpace(preDragPlacementId) &&
                placementsById.TryGetValue(preDragPlacementId, out var draggedInstance))
            {
                var moved = (draggedInstance.TargetLocal - preDragLocalPosition).sqrMagnitude > 0.0001f;
                var turned = Mathf.Abs(Mathf.DeltaAngle(draggedInstance.TargetYaw, preDragYaw)) > 0.01f;
                if (moved || turned)
                {
                    // One entry for the whole gesture, restoring the yaw too: wall snapping may
                    // have turned the item during the drag.
                    var id = preDragPlacementId;
                    var pre = preDragLocalPosition;
                    var preYaw = preDragYaw;
                    PushUndo("move", () => MoveInstanceBackQuiet(id, pre, preYaw));
                    MarkDirty();
                }
            }

            dragPlacementId = string.Empty;
            preDragPlacementId = string.Empty;
            dragLocalOffset = Vector3.zero;
            // Every route out of a drag lands here, so hiding it once is enough -- and it has to
            // be unconditional, or a drag that ends over a blocked spot leaves a red slab on the
            // floor with nothing dragging. The grid likewise.
            HidePlacementGhost();
            HideFloorGrid();
        }

        private bool TryMoveInstanceToLocal(FurnitureRuntimeInstance instance, Vector3 targetLocal)
        {
            if (instance == null)
            {
                return false;
            }

            targetLocal = ApplyGridSnap(targetLocal);
            if (!IsInsideFloorPlacementArea(instance.Floor, targetLocal))
            {
                return false;
            }

            if (MountOf(instance) != FurnitureMountKind.Floor)
            {
                targetLocal.y = instance.TargetLocal.y;
                instance.TargetLocal = targetLocal;
                return true;
            }

            targetLocal.y = ResolveFloorHeight(instance.Floor, targetLocal);
            if (TestInstancePose(instance, targetLocal, instance.TargetYaw) != DragBlockReason.None)
            {
                return false;
            }

            instance.TargetLocal = targetLocal;
            return true;
        }

        /// <summary>
        /// U6. Drag was once the only path that considered other furniture (a swept box cast, since
        /// replaced by <see cref="TryResolveDragTarget"/>). New placement and duplicate created their instance outright, so an item could
        /// spawn *inside* another one -- and duplicate was the reliable case, because it offsets the
        /// clone by MoveStepMeters (0.15m) while a sofa is over two metres wide, putting the copy
        /// inside the original almost every time.
        ///
        /// This searches outward from the desired point for somewhere the item fits, and
        /// **deliberately never refuses**. Refusing is the more dangerous failure here, for two
        /// reasons that U7 already taught: an over-eager check that blocks a legal spot leaves the
        /// customer with no way forward, whereas an overlap is visible and one drag away from being
        /// fixed. And furniture legitimately overlaps in a real layout -- a chair tucked under a
        /// table, a lamp on a nightstand -- so "occupied" is a hint, not a rule.
        ///
        /// The caller reports what happened; see the two call sites.
        /// </summary>
        /// <param name="worldSize">Approximate world-space size of the item being placed. At
        /// placement time the model is still loading, so this comes from the catalog footprint and
        /// is an estimate -- which is exactly why this only nudges and never blocks.</param>
        private bool TryFindFreeLocalSpot(
            FloorRuntime floor,
            Vector3 desiredLocal,
            Vector3 worldSize,
            Quaternion worldRotation,
            Transform ignoreRoot,
            out Vector3 freeLocal)
        {
            freeLocal = desiredLocal;
            if (floor?.Root == null)
            {
                return false;
            }

            // Shrink slightly so items resting flush against each other do not read as overlapping.
            var halfExtents = Vector3.Max(worldSize * 0.45f, Vector3.one * 0.02f);
            var step = Mathf.Max(MoveStepMeters, Mathf.Max(worldSize.x, worldSize.z) * 0.6f);

            if (IsLocalSpotFree(floor, desiredLocal, halfExtents, worldRotation, ignoreRoot))
            {
                return true;
            }

            // The drag's fine search first (8 cm steps, up to ~48 cm): a spot just beside the tap.
            // The coarse rings below step by most of the item's width, which in an emulator test
            // jumped a dresser refused by a wall fixture clean out of the house.
            foreach (var (ox, oz) in NearestFitOffsetsCache)
            {
                if (ox == 0f && oz == 0f)
                {
                    continue;
                }

                var near = new Vector3(desiredLocal.x + ox, desiredLocal.y, desiredLocal.z + oz);
                if (IsInsideFloorPlacementArea(floor, near) &&
                    IsLocalSpotFree(floor, near, halfExtents, worldRotation, ignoreRoot))
                {
                    freeLocal = near;
                    return true;
                }
            }

            // Rings of candidates at growing radius: 8 compass directions, nearest ring first.
            for (var ring = 1; ring <= FreeSpotSearchRings; ring++)
            {
                var radius = step * ring;
                for (var i = 0; i < 8; i++)
                {
                    var angle = i * 45f * Mathf.Deg2Rad;
                    var candidate = desiredLocal + new Vector3(
                        Mathf.Cos(angle) * radius,
                        0f,
                        Mathf.Sin(angle) * radius
                    );
                    candidate = ApplyGridSnap(candidate);

                    if (!IsInsideFloorPlacementArea(floor, candidate))
                    {
                        continue;
                    }

                    if (IsLocalSpotFree(floor, candidate, halfExtents, worldRotation, ignoreRoot))
                    {
                        freeLocal = candidate;
                        return true;
                    }
                }
            }

            return false;
        }

        private bool IsLocalSpotFree(
            FloorRuntime floor,
            Vector3 localPoint,
            Vector3 halfExtents,
            Quaternion worldRotation,
            Transform ignoreRoot)
        {
            return TestLocalSpot(floor, localPoint, halfExtents, worldRotation, ignoreRoot) == DragBlockReason.None;
        }

        /// <summary>
        /// The one obstacle test behind placement, duplicate, nudge and drag. It tests the spot
        /// asked for -- never a sweep from where the item is -- so an item touching a wall, or one
        /// saved inside a wall by an older build, can always be moved to any free spot.
        /// </summary>
        private DragBlockReason TestLocalSpot(
            FloorRuntime floor,
            Vector3 localPoint,
            Vector3 halfExtents,
            Quaternion worldRotation,
            Transform ignoreRoot)
        {
            if (!HasFloorUnder(floor, localPoint))
            {
                lastSpotBlocker = null;
                return DragBlockReason.Hole;
            }

            // The box starts ObstacleStepHeightMeters above the floor, so the floor mesh itself,
            // tiles, door thresholds and skirting never count as obstacles -- whatever way the floor
            // GLB is split into meshes. Walls and furniture are taller than that and still block.
            var liftedHalfExtents = new Vector3(
                halfExtents.x,
                Mathf.Max(halfExtents.y - ObstacleStepHeightMeters * 0.5f, 0.02f),
                halfExtents.z);
            var worldCenter = floor.Root.transform.TransformPoint(localPoint)
                + Vector3.up * (ObstacleStepHeightMeters + liftedHalfExtents.y);
            // NonAlloc: this runs for every nearest-fit candidate, every drag frame.
            var hitCount = Physics.OverlapBoxNonAlloc(
                worldCenter,
                liftedHalfExtents,
                SpotOverlapBuffer,
                worldRotation,
                ~0,
                QueryTriggerInteraction.Ignore
            );

            for (var hitIndex = 0; hitIndex < hitCount; hitIndex++)
            {
                var hit = SpotOverlapBuffer[hitIndex];
                // The floor itself is not an obstruction, and neither is the item being moved.
                if (hit.gameObject.layer == FloorLayer)
                {
                    continue;
                }

                if (ignoreRoot != null && hit.transform.IsChildOf(ignoreRoot))
                {
                    continue;
                }

                lastSpotBlocker = hit;
                return hit.GetComponentInParent<FurnitureInstanceView>() != null
                    ? DragBlockReason.Crowded
                    : DragBlockReason.Wall;
            }

            return DragBlockReason.None;
        }

        /// <summary>
        /// The instance's own box at a candidate pose: its measured collider, offset by the
        /// collider's centre turned by <paramref name="yawDegrees"/>, shrunk by a centimetre so an
        /// item resting flush against a wall does not read as overlapping it.
        /// </summary>
        private DragBlockReason TestInstancePose(FurnitureRuntimeInstance instance, Vector3 localPoint, float yawDegrees)
        {
            var yaw = Quaternion.Euler(0f, yawDegrees, 0f);
            var center = instance.Collider.center;
            var size = instance.Collider.size;
            var footprintCenter = localPoint + yaw * new Vector3(center.x, 0f, center.z);
            var halfExtents = Vector3.Max(
                new Vector3(size.x * 0.5f - FlushMarginMeters, size.y * 0.5f, size.z * 0.5f - FlushMarginMeters),
                Vector3.one * 0.02f);
            return TestLocalSpot(
                instance.Floor,
                footprintCenter,
                halfExtents,
                instance.Floor.Root.transform.rotation * yaw,
                instance.Root.transform);
        }

        /// <summary>
        /// Where a dragged item should go for a finger at <paramref name="fingerLocal"/>: the finger's
        /// own spot when the item fits there, otherwise the nearest spot around it that fits (ties go
        /// to the spot nearer the item, so it does not hop to the far side of a wall). Bounded to
        /// the 48 offsets of <see cref="NearestFitOffsetsCache"/>. The reason is what refused the finger's spot.
        /// </summary>
        private bool TryResolveDragTarget(
            FurnitureRuntimeInstance instance,
            Vector3 fingerLocal,
            out Vector3 resolvedLocal,
            out DragBlockReason reason)
        {
            var floor = instance.Floor;
            var target = ApplyGridSnap(fingerLocal);
            target.y = ResolveFloorHeight(floor, target);
            resolvedLocal = target;

            reason = IsInsideFloorPlacementArea(floor, target)
                ? TestInstancePose(instance, target, instance.TargetYaw)
                : DragBlockReason.OutsideRoom;
            if (reason == DragBlockReason.None)
            {
                return true;
            }

            var found = false;
            var bestDistance = float.MaxValue;
            var bestToCurrent = float.MaxValue;
            // Offsets come nearest-first, so the first fit is the nearest; the rest of its ring is
            // only searched to break a tie in favour of the item's current side.
            foreach (var (ox, oz) in NearestFitOffsetsCache)
            {
                var distance = Mathf.Sqrt(ox * ox + oz * oz);
                if (distance < 0.0001f)
                {
                    continue;
                }

                if (found && distance > bestDistance + 0.0001f)
                {
                    break;
                }

                var candidate = new Vector3(target.x + ox, 0f, target.z + oz);
                if (!IsInsideFloorPlacementArea(floor, candidate))
                {
                    continue;
                }

                candidate.y = ResolveFloorHeight(floor, candidate);
                if (TestInstancePose(instance, candidate, instance.TargetYaw) != DragBlockReason.None)
                {
                    continue;
                }

                var toCurrent = (candidate - instance.TargetLocal).sqrMagnitude;
                if (!found || toCurrent < bestToCurrent)
                {
                    found = true;
                    bestDistance = distance;
                    bestToCurrent = toCurrent;
                    resolvedLocal = candidate;
                }
            }

            return found;
        }

        /// <summary>Height of the walkable floor under a spot (within the walkable band), else floor level 0.</summary>
        private float ResolveFloorHeight(FloorRuntime floor, Vector3 localPoint)
        {
            if (floor?.ModelRoot == null)
            {
                return floor?.WalkableLevel ?? 0f;
            }

            var origin = floor.Root.transform.TransformPoint(
                new Vector3(localPoint.x, floor.WalkableLevel + MaxWalkableSurfaceHeightMeters + 0.05f, localPoint.z));
            var hitCount = Physics.RaycastNonAlloc(
                origin,
                -floor.Root.transform.up,
                SpotRayBuffer,
                MaxWalkableSurfaceHeightMeters * 2f + 0.1f,
                ~0,
                QueryTriggerInteraction.Ignore);
            var best = float.NegativeInfinity;
            for (var hitIndex = 0; hitIndex < hitCount; hitIndex++)
            {
                var hit = SpotRayBuffer[hitIndex];
                if (!IsWalkableFloorHit(hit, floor) || hit.collider.transform == floor.FloorSurface.transform)
                {
                    continue;
                }

                best = Mathf.Max(best, floor.Root.transform.InverseTransformPoint(hit.point).y);
            }

            return float.IsNegativeInfinity(best) ? floor.WalkableLevel : best;
        }

        /// <summary>
        /// False only over a hole in a LOADED floor model -- a pool or a stairwell -- so an item can
        /// never float over a void at floor level. Before the model loads (or when it failed to),
        /// the flat placement surface is all there is, and that is not a hole.
        /// </summary>
        private bool HasFloorUnder(FloorRuntime floor, Vector3 localPoint)
        {
            if (floor?.ModelRoot == null || !floor.VisualBounds.HasValue)
            {
                return true;
            }

            var visual = floor.VisualBounds.Value;
            if (localPoint.x < visual.min.x || localPoint.x > visual.max.x ||
                localPoint.z < visual.min.z || localPoint.z > visual.max.z)
            {
                // Outside the drawn building (a yard inside the editable bounds): the plane holds.
                return true;
            }

            var origin = floor.Root.transform.TransformPoint(localPoint + Vector3.up * 1f);
            var hitCount = Physics.RaycastNonAlloc(origin, -floor.Root.transform.up, SpotRayBuffer, 1f + HoleDepthMeters, ~0, QueryTriggerInteraction.Ignore);
            for (var hitIndex = 0; hitIndex < hitCount; hitIndex++)
            {
                var hit = SpotRayBuffer[hitIndex];
                var hitTransform = hit.collider.transform;
                if (!hitTransform.IsChildOf(floor.ModelRoot.transform) ||
                    hit.collider.GetComponentInParent<FurnitureInstanceView>() != null)
                {
                    continue;
                }

                var hitLocal = floor.Root.transform.InverseTransformPoint(hit.point);
                if (hitLocal.y >= localPoint.y - HoleDepthMeters)
                {
                    return true;
                }
            }

            return false;
        }

        private Vector3 ApplyGridSnap(Vector3 localPoint)
        {
            if (!gridSnappingEnabled)
            {
                return localPoint;
            }

            localPoint.x = Mathf.Round(localPoint.x / GridSnapStepMeters) * GridSnapStepMeters;
            localPoint.z = Mathf.Round(localPoint.z / GridSnapStepMeters) * GridSnapStepMeters;
            return localPoint;
        }

        private bool TryRaycastActiveFloor(Vector2 screenPosition, FloorRuntime floor, out Vector3 localPoint)
        {
            localPoint = default;
            var ray = sceneCamera.ScreenPointToRay(screenPosition);
            var hits = Physics.RaycastAll(ray, 300f, ~0, QueryTriggerInteraction.Ignore);
            if (hits != null && hits.Length > 0)
            {
                Array.Sort(hits, (left, right) => left.distance.CompareTo(right.distance));
                foreach (var hit in hits)
                {
                    if (!TryConvertFloorHitToLocalPoint(hit, floor, out var hitLocal))
                    {
                        continue;
                    }

                    if (!IsInsideFloorPlacementArea(floor, hitLocal))
                    {
                        continue;
                    }

                    localPoint = hitLocal;
                    return true;
                }
            }

            return TryRaycastFloorPlaneFallback(ray, floor, out localPoint);
        }

        private bool IsInsideFloorPlacementArea(FloorRuntime floor, Vector3 localPoint)
        {
            if (floor == null || IsInsideBlockedArea(floor.EffectiveBlockedAreas, localPoint.x, localPoint.z))
            {
                return false;
            }

            var bounds = floor.EditableBounds;
            const float boundsTolerance = 0.08f;
            if (localPoint.x < bounds.xMin - boundsTolerance ||
                localPoint.x > bounds.xMax + boundsTolerance ||
                localPoint.z < bounds.yMin - boundsTolerance ||
                localPoint.z > bounds.yMax + boundsTolerance)
            {
                return false;
            }

            if (ContainsPoint(floor.Model.editableArea, localPoint.x, localPoint.z))
            {
                return true;
            }

            // U7: the polygon is ADVISORY, not authoritative -- placement is still restricted, by
            // EditableBounds and the blocked areas checked above. Reaching here means the bounds
            // accepted a point the polygon would have refused.
            //
            // Deliberately NOT changed to `return false`. The risk is asymmetric: today's failure
            // is that placement is too permissive, which a customer can see and undo; making the
            // polygon authoritative on metadata that is "too small or out of sync with the visible
            // floor mesh" would refuse valid spots with no way around it, which they cannot. That
            // is the worse defect, and nothing currently tells us which properties have trustworthy
            // polygons.
            //
            // So: measure first. This logs how often the two disagree, throttled because it sits in
            // the drag path and runs every frame. If real properties turn out to disagree rarely,
            // making the polygon authoritative becomes a safe change backed by numbers rather than
            // a guess. Reported as a rate, never per-point, for the same reason B63's fallback is
            // counted instead of logged per item.
            polygonBoundsDisagreements++;
            if (Time.unscaledTime - lastPolygonDisagreementLogTime >= PolygonDisagreementLogIntervalSeconds)
            {
                lastPolygonDisagreementLogTime = Time.unscaledTime;
                Debug.Log(
                    $"UnityFurnitureEditor: editableArea polygon disagreed with floor bounds on " +
                    $"floor '{floor.Model.floorId}' -- {polygonBoundsDisagreements} time(s) so far " +
                    "(polygon is advisory; bounds allowed the point)");
            }

            return true;
        }

        private static bool IsWalkableFloorHit(RaycastHit hit, FloorRuntime floor)
        {
            var collider = hit.collider;
            if (collider == null)
            {
                return false;
            }

            var hitTransform = collider.transform;
            if (!hitTransform.IsChildOf(floor.Root.transform))
            {
                return false;
            }

            if (collider.GetComponentInParent<FurnitureInstanceView>() != null)
            {
                return false;
            }

            if (hit.normal.y < 0.45f)
            {
                return false;
            }

            // The normal alone accepted the flat TOP of a wall or a counter as floor, which is how a
            // dragged item ended up standing on a wall. Floor is only what lies near the floor's
            // MEASURED walkable level -- not y = 0: Villa Hasen's rooms stand on a 0.65 m plinth,
            // and a band around zero turned its whole interior floor into an obstacle.
            var hitLocal = floor.Root.transform.InverseTransformPoint(hit.point);
            if (Mathf.Abs(hitLocal.y - floor.WalkableLevel) > MaxWalkableSurfaceHeightMeters)
            {
                return false;
            }

            return hitTransform == floor.FloorSurface.transform ||
                (floor.ModelRoot != null && hitTransform.IsChildOf(floor.ModelRoot.transform));
        }

        private bool TryConvertFloorHitToLocalPoint(RaycastHit hit, FloorRuntime floor, out Vector3 localPoint)
        {
            localPoint = default;
            if (!IsWalkableFloorHit(hit, floor))
            {
                return false;
            }

            var hitLocal = floor.Root.transform.InverseTransformPoint(hit.point);
            var isFallbackSurface = hit.collider != null && hit.collider.transform == floor.FloorSurface.transform;
            localPoint = isFallbackSurface
                ? new Vector3(hitLocal.x, 0f, hitLocal.z)
                : hitLocal;
            return true;
        }

        /// <summary>
        /// The point under the pointer on the floor's infinite plane, with **no** legality check.
        ///
        /// Exists for the placement ghost. Every other floor raycast here refuses a point outside
        /// the placement area, which is correct for moving furniture and useless for drawing a
        /// marker that has to appear precisely when the target is illegal -- the first version of
        /// the ghost sat behind that guard and was therefore invisible in both cases: hidden under
        /// the item when the move was legal, and never drawn at all when it was not.
        /// </summary>
        private bool TryRaycastFloorPlaneUnconstrained(Vector2 screenPosition, FloorRuntime floor, out Vector3 localPoint)
        {
            localPoint = default;
            if (floor?.Root == null || sceneCamera == null)
            {
                return false;
            }

            var ray = sceneCamera.ScreenPointToRay(screenPosition);
            var floorPlane = WalkablePlane(floor);
            if (!floorPlane.Raycast(ray, out var distance))
            {
                return false;
            }

            var hitLocal = floor.Root.transform.InverseTransformPoint(ray.GetPoint(distance));
            localPoint = new Vector3(hitLocal.x, floor.WalkableLevel, hitLocal.z);
            return true;
        }

        /// <summary>The infinite plane at the floor's measured walkable level (not its file's y = 0).</summary>
        private static Plane WalkablePlane(FloorRuntime floor)
        {
            var rootTransform = floor.Root.transform;
            return new Plane(rootTransform.up, rootTransform.TransformPoint(new Vector3(0f, floor.WalkableLevel, 0f)));
        }

        private bool TryRaycastFloorPlaneFallback(Ray ray, FloorRuntime floor, out Vector3 localPoint)
        {
            localPoint = default;
            var floorPlane = WalkablePlane(floor);
            if (!floorPlane.Raycast(ray, out var distance))
            {
                return false;
            }

            var point = ray.GetPoint(distance);
            var hitLocal = floor.Root.transform.InverseTransformPoint(point);
            var planeLocalPoint = new Vector3(hitLocal.x, floor.WalkableLevel, hitLocal.z);
            if (!IsInsideFloorPlacementArea(floor, planeLocalPoint))
            {
                return false;
            }

            localPoint = planeLocalPoint;
            return true;
        }
    }
}
