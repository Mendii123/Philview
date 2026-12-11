using System;
using System.Collections.Generic;
using System.Linq;
using UnityEngine;
using UnityEngine.Rendering;

namespace PhilView.UnityFurnitureEditor
{
    public sealed partial class UnityFurnitureEditorController
    {
        /// <summary>
        /// U11. **This has never had a caller**, so `wholePreviewModelUri` has never had any effect
        /// on the editor. It is kept rather than deleted because it is a written, working
        /// implementation of a real feature — showing the rest of the building as context around the
        /// floor being edited — and deleting it would quietly throw that away.
        ///
        /// What was NOT harmless is what the Android side was doing for it: it pre-downloaded the
        /// preview model on every launch, **54 MB across 7 files** on `rubypro`, more than three
        /// times the whole 217-item furniture catalog. That caching was removed 2026-08-23; the URI
        /// still arrives in the session payload, so switching this on is a Unity change plus a
        /// deliberate decision about whether to cache it again.
        ///
        /// Before enabling it, check it against Q42's camera framing — `ResetCamera` frames the
        /// *editable* surface, and a whole-building mesh around it may change what "fits on screen"
        /// should mean.
        /// </summary>
        private void BuildWholePreviewContext()
        {
            if (string.IsNullOrWhiteSpace(session?.property?.wholePreviewModelUri))
            {
                return;
            }

            wholePreviewRoot = new GameObject("WholePreviewRoot");
            wholePreviewRoot.transform.SetParent(transform, false);
            BeginWholePreviewLoad();
        }

        private async void BeginWholePreviewLoad()
        {
            if (wholePreviewRoot == null || string.IsNullOrWhiteSpace(session?.property?.wholePreviewModelUri))
            {
                return;
            }

            try
            {
                var loaded = await LoadModelIntoRootAsync(
                    wholePreviewRoot,
                    session.property.wholePreviewModelUri,
                    "whole preview"
                );
                if (!loaded)
                {
                    Destroy(wholePreviewRoot);
                    wholePreviewRoot = null;
                    return;
                }

                var localBounds = CalculateLocalRendererBounds(wholePreviewRoot.transform);
                if (localBounds.HasValue)
                {
                    wholePreviewBounds = TransformLocalBounds(wholePreviewRoot.transform, localBounds.Value);
                    Debug.Log(
                        $"UnityFurnitureEditor: whole preview bounds center={wholePreviewBounds.Value.center} size={wholePreviewBounds.Value.size}"
                    );
                }

                ToneDownStaticModelMaterials(wholePreviewRoot);
                AddStaticMeshColliders(wholePreviewRoot);
                ResetCamera();
            }
            catch (Exception exception)
            {
                Debug.LogError($"UnityFurnitureEditor: failed to load whole preview model {session.property.wholePreviewModelUri}\n{exception}");
            }
        }

        private void SetupScene()
        {
            Physics.simulationMode = SimulationMode.FixedUpdate;
            Physics.queriesHitBackfaces = true;

            var cameraObject = new GameObject("EditorCamera");
            sceneCamera = cameraObject.AddComponent<Camera>();
            sceneCamera.clearFlags = CameraClearFlags.SolidColor;
            sceneCamera.backgroundColor = new Color(0.9f, 0.92f, 0.95f);
            sceneCamera.nearClipPlane = 0.05f;
            sceneCamera.farClipPlane = 200f;
            sceneCamera.allowHDR = false;

            var lightObject = new GameObject("MainLight");
            var mainLight = lightObject.AddComponent<Light>();
            mainLight.type = LightType.Directional;
            mainLight.intensity = 0.72f;
            mainLight.color = new Color(1f, 0.97f, 0.93f);
            mainLight.shadows = LightShadows.Soft;
            mainLight.transform.rotation = Quaternion.Euler(56f, -32f, 0f);

            var fillLightObject = new GameObject("FillLight");
            var fillLight = fillLightObject.AddComponent<Light>();
            fillLight.type = LightType.Directional;
            fillLight.intensity = 0.18f;
            fillLight.color = new Color(0.86f, 0.9f, 0.97f);
            fillLight.transform.rotation = Quaternion.Euler(74f, 145f, 0f);

            RenderSettings.ambientMode = AmbientMode.Flat;
            RenderSettings.ambientLight = new Color(0.57f, 0.59f, 0.63f);
            RenderSettings.ambientIntensity = 0.78f;
            RenderSettings.reflectionIntensity = 0.08f;
            RenderSettings.sun = mainLight;
            QualitySettings.pixelLightCount = 2;
        }

        private void BuildFloors()
        {
            foreach (var floorModel in session.property.floors.OrderBy(f => f.levelIndex))
            {
                var runtime = new FloorRuntime
                {
                    Model = floorModel,
                    Root = new GameObject($"Floor_{floorModel.floorId}"),
                    EditableBounds = ResolveInitialEditableBounds(floorModel)
                };

                runtime.Root.transform.SetParent(transform, false);
                runtime.Root.transform.position = new Vector3(0f, floorModel.elevationMeters, 0f);

                var center = runtime.EditableBounds.center;
                var size = runtime.EditableBounds.size;

                runtime.FloorSurface = GameObject.CreatePrimitive(PrimitiveType.Cube);
                runtime.FloorSurface.name = "FloorCollisionSurface";
                runtime.FloorSurface.transform.SetParent(runtime.Root.transform, false);
                runtime.FloorSurface.layer = FloorLayer;
                runtime.FloorSurfaceRenderer = runtime.FloorSurface.GetComponent<Renderer>();
                runtime.FloorSurfaceRenderer.sharedMaterial = CreateTintedMaterial(
                    runtime.FloorSurfaceRenderer,
                    new Color(0.86f, 0.88f, 0.9f)
                );

                // A faint slab behind the panels until the house loads reads as a page stuck loading.
                // It still takes taps, and it comes back if the model fails.
                SetRendererVisible(runtime.FloorSurfaceRenderer, string.IsNullOrWhiteSpace(floorModel.editorModelUri));

                UpdateFloorPlacementSurface(runtime, runtime.EditableBounds);
                UpdateEffectiveBlockedAreas(runtime);
                BuildBoundaryWalls(runtime);
                BuildBlockedAreas(runtime);

                floorsById[floorModel.floorId] = runtime;
                BeginFloorVisualLoad(runtime);
            }
        }

        private void BuildBoundaryWalls(FloorRuntime runtime)
        {
            var bounds = runtime.EditableBounds;
            var min = bounds.min;
            var max = bounds.max;

            ClearBoundaryWalls(runtime);

            runtime.BoundaryWalls.Add(CreateWall(
                runtime.Root.transform,
                new Vector3((min.x + max.x) * 0.5f, BoundaryWallHeight * 0.5f, min.y),
                new Vector3(bounds.size.x + BoundaryWallThickness, BoundaryWallHeight, BoundaryWallThickness)
            ));
            runtime.BoundaryWalls.Add(CreateWall(
                runtime.Root.transform,
                new Vector3((min.x + max.x) * 0.5f, BoundaryWallHeight * 0.5f, max.y),
                new Vector3(bounds.size.x + BoundaryWallThickness, BoundaryWallHeight, BoundaryWallThickness)
            ));
            runtime.BoundaryWalls.Add(CreateWall(
                runtime.Root.transform,
                new Vector3(min.x, BoundaryWallHeight * 0.5f, (min.y + max.y) * 0.5f),
                new Vector3(BoundaryWallThickness, BoundaryWallHeight, bounds.size.y + BoundaryWallThickness)
            ));
            runtime.BoundaryWalls.Add(CreateWall(
                runtime.Root.transform,
                new Vector3(max.x, BoundaryWallHeight * 0.5f, (min.y + max.y) * 0.5f),
                new Vector3(BoundaryWallThickness, BoundaryWallHeight, bounds.size.y + BoundaryWallThickness)
            ));
        }

        private void BuildBlockedAreas(FloorRuntime runtime)
        {
            foreach (var blockedArea in runtime.EffectiveBlockedAreas ?? new List<Polygon2D>())
            {
                var bounds = ComputePolygonBounds(blockedArea);
                var blocker = GameObject.CreatePrimitive(PrimitiveType.Cube);
                blocker.name = "BlockedArea";
                blocker.transform.SetParent(runtime.Root.transform, false);
                blocker.transform.localPosition = new Vector3(bounds.center.x, 0.5f, bounds.center.y);
                blocker.transform.localScale = new Vector3(
                    Mathf.Max(bounds.size.x, 0.2f),
                    1f,
                    Mathf.Max(bounds.size.y, 0.2f)
                );
                SetRendererVisible(blocker.GetComponent<Renderer>(), false);
            }
        }

        private void BuildExistingPlacements()
        {
            foreach (var floorLayout in session.layout.floors ?? new List<FloorLayoutDocument>())
            {
                foreach (var placement in floorLayout.placements ?? new List<FurniturePlacement>())
                {
                    CreateFurnitureInstance(placement, false);
                }
            }
        }

        private FurnitureRuntimeInstance CreateFurnitureInstance(FurniturePlacement placement, bool persistIntoLayout)
        {
            if (!catalogById.TryGetValue(placement.furnitureId, out var catalogItem)
                || !floorsById.TryGetValue(placement.floorId, out var floor))
            {
                return null;
            }

            var root = new GameObject($"{catalogItem.name}_{placement.placementId}");
            root.transform.SetParent(floor.Root.transform, false);
            root.transform.localPosition = new Vector3(
                placement.localTransform.position.x,
                placement.localTransform.position.y,
                placement.localTransform.position.z
            );
            root.transform.localRotation = Quaternion.Euler(
                0f,
                placement.localTransform.rotationEulerDeg?.y ?? 0f,
                0f
            );

            var collider = root.AddComponent<BoxCollider>();
            ConfigureFurnitureCollider(collider, catalogItem, placement.localTransform.scale);

            var rigidBody = root.AddComponent<Rigidbody>();
            rigidBody.isKinematic = true;
            rigidBody.useGravity = false;
            rigidBody.constraints = RigidbodyConstraints.FreezeRotationX
                | RigidbodyConstraints.FreezeRotationZ;
            rigidBody.collisionDetectionMode = CollisionDetectionMode.ContinuousSpeculative;

            var visualRoot = new GameObject("VisualRoot").transform;
            visualRoot.SetParent(root.transform, false);
            visualRoot.localScale = Vector3.one;

            var placeholderVisual = CreateVisualCube(
                "PlaceholderVisual",
                visualRoot,
                collider.size,
                collider.center,
                ColorForCategory(catalogItem.category)
            );

            var selectionVisual = CreateVisualCube(
                "SelectionVisual",
                root.transform,
                SelectionPlateSize(collider),
                SelectionPlateCenter(collider),
                new Color(0.98f, 0.82f, 0.2f)
            );
            SetRendererVisible(selectionVisual.GetComponent<Renderer>(), false);

            var view = root.AddComponent<FurnitureInstanceView>();
            view.PlacementId = placement.placementId;

            var instance = new FurnitureRuntimeInstance
            {
                Root = root,
                RigidBody = rigidBody,
                Collider = collider,
                Placement = placement,
                CatalogItem = catalogItem,
                Floor = floor,
                VisualRoot = visualRoot,
                PlaceholderVisual = placeholderVisual,
                PlaceholderRenderer = placeholderVisual.GetComponent<Renderer>(),
                SelectionVisual = selectionVisual,
                SelectionRenderer = selectionVisual.GetComponent<Renderer>(),
                // Created in place: no easing on creation, placement, duplicate or undo-restore.
                TargetLocal = root.transform.localPosition,
                TargetYaw = EditorPlacementMath.NormalizeYaw(placement.localTransform.rotationEulerDeg?.y ?? 0f)
            };

            placementsById[placement.placementId] = instance;
            root.SetActive(floor.Model.floorId == activeFloorId || string.IsNullOrWhiteSpace(activeFloorId));

            if (persistIntoLayout)
            {
                if (!layoutByFloorId.TryGetValue(placement.floorId, out var floorLayout))
                {
                    floorLayout = new FloorLayoutDocument { floorId = placement.floorId };
                    layoutByFloorId[placement.floorId] = floorLayout;
                    session.layout.floors.Add(floorLayout);
                }

                floorLayout.placements.Add(placement);
                floorLayout.updatedAtEpochMs = placement.updatedAtEpochMs;
            }

            BeginFurnitureVisualLoad(instance);
            return instance;
        }

        private Rect ComputePolygonBounds(Polygon2D polygon)
        {
            if (polygon?.points == null || polygon.points.Count == 0)
            {
                return new Rect(-4f, -4f, 8f, 8f);
            }

            var minX = polygon.points.Min(point => point.x);
            var maxX = polygon.points.Max(point => point.x);
            var minZ = polygon.points.Min(point => point.z);
            var maxZ = polygon.points.Max(point => point.z);
            return Rect.MinMaxRect(minX, minZ, maxX, maxZ);
        }

        private GameObject CreateWall(Transform parent, Vector3 localPosition, Vector3 scale)
        {
            var wall = GameObject.CreatePrimitive(PrimitiveType.Cube);
            wall.name = "BoundaryWall";
            wall.transform.SetParent(parent, false);
            wall.transform.localPosition = localPosition;
            wall.transform.localScale = scale;
            SetRendererVisible(wall.GetComponent<Renderer>(), false);
            return wall;
        }

        private async void BeginFloorVisualLoad(FloorRuntime runtime)
        {
            if (string.IsNullOrWhiteSpace(runtime.Model.editorModelUri))
            {
                return;
            }

            try
            {
                runtime.ModelRoot = new GameObject("FloorModelRoot");
                runtime.ModelRoot.transform.SetParent(runtime.Root.transform, false);
                var loaded = await LoadModelIntoRootAsync(
                    runtime.ModelRoot,
                    runtime.Model.editorModelUri,
                    $"floor '{runtime.Model.floorId}'"
                );
                if (loaded)
                {
                    var visualBounds = CalculateLocalRendererBounds(runtime.ModelRoot.transform);
                    if (visualBounds.HasValue)
                    {
                        // B75, made display-only by B82: ground the floor mesh ON SCREEN without
                        // moving it inside the frame furniture is saved in.
                        //
                        // Furniture grounds itself -- BeginFurnitureVisualLoad lifts each model so its
                        // bottom sits on the floor root's local y=0. A floor GLB exported from a shared
                        // BUILDING origin, with its lowest point well below or above its own origin
                        // (Le Top House: a pool bottom at -1.200333), therefore rendered away from
                        // where the root, and the hardcoded `levelIndex * 3.2 m` elevation, put it.
                        // Gated on a threshold well above slab thickness and well below a storey, so a
                        // model with a slab a few centimetres below y=0 is left exactly as it is.
                        //
                        // B75 corrected that by moving ModelRoot INSIDE the floor root. Placements are
                        // saved Root-local (TryConvertFloorHitToLocalPoint), so every item placed on
                        // such a floor was saved `-rawMinY` higher than the floor file says -- B82.
                        // The same shift now moves the floor ROOT instead: the mesh and furniture land
                        // exactly where they did, but Root-local, which is what gets saved, is the
                        // floor file's own frame again, whatever the asset's lowest vertex is. AR and
                        // the web preview read saved positions in that frame (layout
                        // `placementFrame = "floor-file"`), so this must stay a Root move.
                        //
                        // ModelRoot stays at identity, so `visualBounds` is genuinely Root-local; the
                        // re-measure that used to follow the move measured ModelRoot against itself
                        // and never saw it.
                        var rawMinY = visualBounds.Value.min.y;
                        var correctionApplied = false;
                        if (Mathf.Abs(rawMinY) > FloorGroundingThresholdMeters)
                        {
                            runtime.Root.transform.position = new Vector3(
                                0f,
                                runtime.Model.elevationMeters - rawMinY,
                                0f
                            );
                            correctionApplied = true;
                        }

                        runtime.VisualBounds = visualBounds.Value;
                        MergeVisibleFloorBounds(runtime, visualBounds.Value);

                        // Logged whether or not anything moved: "measured and left alone" is the
                        // result that tells the next reader the assets are authored at origin and
                        // the cause was elsewhere, and that is worth as much as the correction is.
                        Debug.Log(
                            $"UnityFurnitureEditor: floor {runtime.Model.floorId} visual bounds center={visualBounds.Value.center} size={visualBounds.Value.size} rawMinY={rawMinY:F3} elevation={runtime.Model.elevationMeters:F3} grounded={correctionApplied} rootY={runtime.Root.transform.position.y:F3}"
                        );
                    }
                    ToneDownStaticModelMaterials(runtime.ModelRoot);
                    SetRendererVisible(runtime.FloorSurfaceRenderer, false);
                    AddStaticMeshColliders(runtime.ModelRoot);
                    MeasureWalkableLevel(runtime);
                    if (runtime.Model.floorId == activeFloorId)
                    {
                        ResetCamera();
                    }
                }
                else
                {
                    Destroy(runtime.ModelRoot);
                    runtime.ModelRoot = null;
                    SetRendererVisible(runtime.FloorSurfaceRenderer, true);
                }
            }
            catch (Exception exception)
            {
                Debug.LogError($"UnityFurnitureEditor: failed to load floor model {runtime.Model.editorModelUri}\n{exception}");
                SetRendererVisible(runtime.FloorSurfaceRenderer, true);
            }
        }

        private async void BeginFurnitureVisualLoad(FurnitureRuntimeInstance instance)
        {
            if (string.IsNullOrWhiteSpace(instance.CatalogItem.modelUri))
            {
                return;
            }

            try
            {
                var modelRoot = new GameObject("FurnitureModel");
                modelRoot.transform.SetParent(instance.VisualRoot, false);
                modelRoot.transform.localScale = new Vector3(
                    Mathf.Max(instance.Placement.localTransform.scale?.x ?? 1f, 0.01f),
                    Mathf.Max(instance.Placement.localTransform.scale?.y ?? 1f, 0.01f),
                    Mathf.Max(instance.Placement.localTransform.scale?.z ?? 1f, 0.01f)
                );

                if (!await LoadModelIntoRootAsync(
                        modelRoot,
                        instance.CatalogItem.modelUri,
                        $"furniture '{instance.CatalogItem.furnitureId}'"
                    ))
                {
                    Destroy(modelRoot);
                    // U4: this used to return in silence, leaving the placeholder cube in the room
                    // forever with nothing to distinguish "still loading" from "never going to
                    // load". Every failure path inside LoadModelIntoRootAsync logs, but the LOG is
                    // not the customer -- and with 217 catalog models this stopped being rare.
                    // The placeholder is deliberately left in place: it marks where the item is and
                    // stays draggable, which beats silently deleting what the customer just placed.
                    ShowStatus(
                        StatusSeverity.Warning,
                        $"{DescribeCatalogItem(instance.CatalogItem)} could not be loaded. It is shown as a plain block.",
                        3.4f
                    );
                    return;
                }

                if (instance.PlaceholderVisual != null)
                {
                    Destroy(instance.PlaceholderVisual);
                    instance.PlaceholderVisual = null;
                    instance.PlaceholderRenderer = null;
                }

                // Measure the item in its OWN frame. CalculateLocalRendererBounds reads world-space
                // renderer AABBs, so an item that loads already rotated came back with an inflated box
                // (worst at 45 degrees). Unrotate for the measurement only;
                // nothing renders in between.
                var savedLocalRotation = instance.Root.transform.localRotation;
                instance.Root.transform.localRotation = Quaternion.identity;
                try
                {
                    var localBounds = CalculateLocalRendererBounds(instance.Root.transform);
                    if (localBounds.HasValue)
                    {
                        var bounds = localBounds.Value;
                        var desiredBottomY = Mathf.Max(instance.CatalogItem.floorContactOffsetY, 0f);
                        instance.VisualRoot.localPosition = new Vector3(
                            0f,
                            Mathf.Max(-bounds.min.y, 0f) + desiredBottomY,
                            0f
                        );

                        var adjustedBounds = CalculateLocalRendererBounds(instance.Root.transform);
                        if (adjustedBounds.HasValue)
                        {
                            bounds = adjustedBounds.Value;
                            var bottomCorrection = desiredBottomY - bounds.min.y;
                            if (Mathf.Abs(bottomCorrection) > 0.005f)
                            {
                                instance.VisualRoot.localPosition += new Vector3(0f, bottomCorrection, 0f);
                                adjustedBounds = CalculateLocalRendererBounds(instance.Root.transform);
                                if (adjustedBounds.HasValue)
                                {
                                    bounds = adjustedBounds.Value;
                                }
                            }
                        }

                        instance.Collider.center = bounds.center;
                        instance.Collider.size = new Vector3(
                            Mathf.Max(bounds.size.x, 0.15f),
                            Mathf.Max(bounds.size.y, 0.15f),
                            Mathf.Max(bounds.size.z, 0.15f)
                        );

                        UpdateSelectionVisual(instance);
                    }
                }
                finally
                {
                    instance.Root.transform.localRotation = savedLocalRotation;
                    Physics.SyncTransforms();
                }

                RemountAfterModelLoad(instance);
            }
            catch (Exception exception)
            {
                Debug.LogError($"UnityFurnitureEditor: failed to load furniture model {instance.CatalogItem.modelUri}\n{exception}");
            }
        }

        private void ConfigureFurnitureCollider(BoxCollider collider, FurnitureCatalogItem catalogItem, Vec3 scale)
        {
            var safeScale = scale ?? new Vec3 { x = 1f, y = 1f, z = 1f };
            var size = new Vector3(
                Mathf.Max(catalogItem.footprintWidthMeters * safeScale.x, 0.25f),
                Mathf.Max(catalogItem.heightMeters * safeScale.y, 0.25f),
                Mathf.Max(catalogItem.footprintDepthMeters * safeScale.z, 0.25f)
            );

            collider.size = size;
            collider.center = new Vector3(0f, size.y * 0.5f, 0f);
        }

        /// <summary>
        /// Shows the drag target as a flat footprint on the floor, tinted by whether the move was
        /// actually allowed.
        ///
        /// The tint is driven by the RESULT of the real move attempt, not by a second copy of the
        /// validity rule. A parallel predicate here would be one more "list that must agree with
        /// nothing enforcing it" -- the shape that produced B47 and B59 -- and it would drift the
        /// first time the move rules changed.
        ///
        /// Why it is worth drawing at all when the item already follows the finger: when a move is
        /// blocked the item stops and the ghost does not, so the gap between them is exactly the
        /// information that was missing. U5 gave that a sentence; this gives it a position.
        /// </summary>
        private void ShowPlacementGhost(FurnitureRuntimeInstance instance, Vector3 localTarget, bool allowed)
        {
            if (instance == null || instance.Floor?.Root == null)
            {
                HidePlacementGhost();
                return;
            }

            // The item's own footprint, placed and turned the way the item will be (team QA
            // 2026-10-27: "the green square under some furniture isn't accurate"). It used to be the
            // collider's WORLD bounding box centred on the root: for a model whose pivot is not at its
            // middle (the bathroom cabinet's sits at its back) the square landed beside the item, and
            // for a turned item the box was the wrong shape and never turned. Same maths as
            // FlushPoseAgainstWall/TrySnapToWall: root-local collider size, centre rotated by the yaw.
            var yaw = Quaternion.Euler(0f, instance.TargetYaw, 0f);
            var colliderCenter = instance.Collider != null ? instance.Collider.center : Vector3.zero;
            var footprint = instance.Collider != null
                ? instance.Collider.size
                : new Vector3(GhostMinFootprintMeters, 0f, GhostMinFootprintMeters);
            var footprintLocal = localTarget + yaw * new Vector3(colliderCenter.x, 0f, colliderCenter.z);

            var size = new Vector3(
                Mathf.Max(footprint.x, GhostMinFootprintMeters),
                GhostThicknessMeters,
                Mathf.Max(footprint.z, GhostMinFootprintMeters));

            if (placementGhost == null)
            {
                placementGhost = CreateVisualCube(
                    "PlacementGhost",
                    instance.Floor.Root.transform,
                    size,
                    Vector3.zero,
                    GhostAllowedColor);
                ghostRenderer = placementGhost.GetComponent<Renderer>();
                ghostAllowedMaterial = ghostRenderer.sharedMaterial;
                ghostBlockedMaterial = CreateTintedMaterial(ghostRenderer, GhostBlockedColor);
            }

            if (placementGhost.transform.parent != instance.Floor.Root.transform)
            {
                placementGhost.transform.SetParent(instance.Floor.Root.transform, false);
            }

            placementGhost.transform.localScale = size;
            // Lifted clear of the floor surface, or the two coplanar faces z-fight and the ghost
            // flickers exactly while the customer is watching it.
            // At the target's own height: a floor need not be at its file's y = 0.
            placementGhost.transform.localPosition = new Vector3(footprintLocal.x, localTarget.y + GhostLiftMeters, footprintLocal.z);
            placementGhost.transform.localRotation = yaw;

            if (ghostRenderer != null)
            {
                ghostRenderer.sharedMaterial = allowed ? ghostAllowedMaterial : ghostBlockedMaterial;
            }

            if (!placementGhost.activeSelf)
            {
                placementGhost.SetActive(true);
            }
        }

        /// <summary>
        /// The floor grid shown while dragging. One generated mesh of thin quads per floor (one draw
        /// call), lines on the grid-snap step so snapped items visibly line up with them, built on
        /// first use and reused. No collider: it must never become something a ray or a box hits.
        /// </summary>
        private void ShowFloorGrid(FloorRuntime floor)
        {
            if (floor?.Root == null)
            {
                return;
            }

            if (floor.GridObject == null)
            {
                floor.GridObject = BuildFloorGrid(floor);
            }

            if (activeGridFloor != null && activeGridFloor != floor && activeGridFloor.GridObject != null)
            {
                activeGridFloor.GridObject.SetActive(false);
            }

            activeGridFloor = floor;
            floor.GridObject.SetActive(true);
        }

        private void HideFloorGrid()
        {
            if (activeGridFloor?.GridObject != null)
            {
                activeGridFloor.GridObject.SetActive(false);
            }

            activeGridFloor = null;
        }

        private GameObject BuildFloorGrid(FloorRuntime floor)
        {
            var bounds = floor.EditableBounds;
            var spacing = GridSnapStepMeters;
            // Keep the mesh small on a very large floor: thin the lines rather than draw thousands.
            while ((bounds.width + bounds.height) / spacing > MaxFloorGridLines)
            {
                spacing *= 2f;
            }

            var height = floor.WalkableLevel + FloorGridLiftMeters;
            var half = FloorGridLineWidthMeters * 0.5f;
            var vertices = new List<Vector3>();
            var triangles = new List<int>();

            void AddQuad(float x0, float z0, float x1, float z1)
            {
                var start = vertices.Count;
                vertices.Add(new Vector3(x0, height, z0));
                vertices.Add(new Vector3(x0, height, z1));
                vertices.Add(new Vector3(x1, height, z1));
                vertices.Add(new Vector3(x1, height, z0));
                triangles.AddRange(new[] { start, start + 1, start + 2, start, start + 2, start + 3 });
            }

            for (var x = Mathf.Ceil(bounds.xMin / spacing) * spacing; x <= bounds.xMax; x += spacing)
            {
                AddQuad(x - half, bounds.yMin, x + half, bounds.yMax);
            }

            for (var z = Mathf.Ceil(bounds.yMin / spacing) * spacing; z <= bounds.yMax; z += spacing)
            {
                AddQuad(bounds.xMin, z - half, bounds.xMax, z + half);
            }

            var mesh = new Mesh { name = "FloorGridMesh" };
            if (vertices.Count > 65000)
            {
                mesh.indexFormat = IndexFormat.UInt32;
            }

            mesh.SetVertices(vertices);
            mesh.SetTriangles(triangles, 0);
            mesh.RecalculateBounds();

            var grid = new GameObject("FloorGrid", typeof(MeshFilter), typeof(MeshRenderer));
            grid.transform.SetParent(floor.Root.transform, false);
            grid.GetComponent<MeshFilter>().sharedMesh = mesh;
            var renderer = grid.GetComponent<MeshRenderer>();
            renderer.sharedMaterial = CreateTintedMaterial(renderer, FloorGridColor);
            renderer.shadowCastingMode = ShadowCastingMode.Off;
            renderer.receiveShadows = false;
            grid.SetActive(false);
            return grid;
        }

        private void HidePlacementGhost()
        {
            if (placementGhost != null && placementGhost.activeSelf)
            {
                placementGhost.SetActive(false);
            }
        }

        private GameObject CreateVisualCube(string name, Transform parent, Vector3 size, Vector3 localPosition, Color color)
        {
            var cube = GameObject.CreatePrimitive(PrimitiveType.Cube);
            cube.name = name;
            cube.transform.SetParent(parent, false);
            cube.transform.localScale = size;
            cube.transform.localPosition = localPosition;

            var collider = cube.GetComponent<Collider>();
            if (collider != null)
            {
                Destroy(collider);
            }

            var renderer = cube.GetComponent<Renderer>();
            renderer.sharedMaterial = CreateTintedMaterial(renderer, color);
            return cube;
        }

        private Material CreateTintedMaterial(Renderer renderer, Color color)
        {
            var shader = Shader.Find("Unlit/Color")
                ?? Shader.Find("Sprites/Default")
                ?? Shader.Find("Standard")
                ?? Shader.Find("Mobile/Diffuse")
                ?? Shader.Find("Legacy Shaders/Diffuse")
                ?? Shader.Find("UI/Default");

            if (shader == null)
            {
                throw new InvalidOperationException("No runtime shader available for Unity editor visuals.");
            }

            var material = new Material(shader);

            if (material.HasProperty("_BaseColor"))
            {
                material.SetColor("_BaseColor", color);
            }

            if (material.HasProperty("_Color"))
            {
                material.color = color;
            }

            return material;
        }

        /// <summary>
        /// The height furniture stands at on this floor, measured from the model: under each point
        /// of a 9x9 grid over the editable area, the highest upward-facing surface (ignoring the top
        /// 0.3 m of the model, where a roof or ceiling slab would be); the level is the most common
        /// of those heights. Floors are not at the file's y = 0 as a rule: Villa Hasen's rooms stand
        /// on a 0.65 m plinth, and its Floor 2 file carries the storey below, putting its floor about
        /// 3 m up. "Is this hit floor?" is answered relative to this level, which still rejects wall
        /// tops (a thin minority of samples) and counters. Needs the floor shown: physics ignores
        /// inactive colliders, so a hidden floor is measured when it is first shown.
        /// </summary>
        private void MeasureWalkableLevel(FloorRuntime runtime)
        {
            if (runtime?.ModelRoot == null || !runtime.VisualBounds.HasValue || !runtime.Root.activeInHierarchy)
            {
                return;
            }

            Physics.SyncTransforms();
            var top = runtime.VisualBounds.Value.max.y;
            var ceiling = top - WalkableLevelRoofBandMeters;
            var area = runtime.Model.editableArea?.points != null && runtime.Model.editableArea.points.Count >= 3
                ? ComputePolygonBounds(runtime.Model.editableArea)
                : runtime.EditableBounds;
            var rootTransform = runtime.Root.transform;
            var counts = new Dictionary<int, int>();
            for (var i = 0; i < WalkableLevelSamples; i++)
            {
                for (var k = 0; k < WalkableLevelSamples; k++)
                {
                    var x = Mathf.Lerp(area.xMin, area.xMax, (i + 0.5f) / WalkableLevelSamples);
                    var z = Mathf.Lerp(area.yMin, area.yMax, (k + 0.5f) / WalkableLevelSamples);
                    var origin = rootTransform.TransformPoint(new Vector3(x, top + 0.5f, z));
                    var best = float.NegativeInfinity;
                    foreach (var hit in Physics.RaycastAll(origin, -rootTransform.up, top + 3f, ~0, QueryTriggerInteraction.Ignore))
                    {
                        if (!hit.collider.transform.IsChildOf(runtime.ModelRoot.transform) || hit.normal.y < 0.9f)
                        {
                            continue;
                        }

                        var y = rootTransform.InverseTransformPoint(hit.point).y;
                        if (y < ceiling)
                        {
                            best = Mathf.Max(best, y);
                        }
                    }

                    if (!float.IsNegativeInfinity(best))
                    {
                        var bin = Mathf.RoundToInt(best / 0.05f);
                        counts[bin] = counts.TryGetValue(bin, out var n) ? n + 1 : 1;
                    }
                }
            }

            runtime.WalkableLevelMeasured = true;
            runtime.WalkableLevel = counts.Count == 0
                ? 0f
                : counts.OrderByDescending(pair => pair.Value).First().Key * 0.05f;
            Debug.Log(
                $"UnityFurnitureEditor: floor {runtime.Model.floorId} walkable level={runtime.WalkableLevel:F2} " +
                $"({counts.Values.Sum()} of {WalkableLevelSamples * WalkableLevelSamples} samples hit)");
        }

        private void AddStaticMeshColliders(GameObject modelRoot)
        {
            foreach (var meshFilter in modelRoot.GetComponentsInChildren<MeshFilter>(true))
            {
                if (meshFilter.sharedMesh == null)
                {
                    continue;
                }

                if (meshFilter.GetComponent<MeshCollider>() != null)
                {
                    continue;
                }

                var collider = meshFilter.gameObject.AddComponent<MeshCollider>();
                collider.sharedMesh = meshFilter.sharedMesh;
            }
        }

        private void UpdateFloorPlacementSurface(FloorRuntime runtime, Rect bounds)
        {
            if (runtime?.FloorSurface == null)
            {
                return;
            }

            var center = bounds.center;
            var size = bounds.size;
            runtime.FloorSurface.transform.localPosition = new Vector3(
                center.x,
                -PlacementSurfaceThickness * 0.5f,
                center.y
            );
            runtime.FloorSurface.transform.localScale = new Vector3(
                Mathf.Max(size.x, 0.5f),
                PlacementSurfaceThickness,
                Mathf.Max(size.y, 0.5f)
            );
        }

        private void MergeVisibleFloorBounds(FloorRuntime runtime, Bounds visualBounds)
        {
            var visualRect = Rect.MinMaxRect(
                visualBounds.min.x,
                visualBounds.min.z,
                visualBounds.max.x,
                visualBounds.max.z
            );
            runtime.EditableBounds = UnionRect(runtime.EditableBounds, visualRect);
            if (runtime.GridObject != null)
            {
                // Built for the old bounds; the next drag rebuilds it for the new ones.
                Destroy(runtime.GridObject);
                runtime.GridObject = null;
            }

            UpdateFloorPlacementSurface(runtime, runtime.EditableBounds);
            UpdateEffectiveBlockedAreas(runtime);
            BuildBoundaryWalls(runtime);
            BuildBlockedAreas(runtime);
        }

        private Rect ResolveInitialEditableBounds(FloorModel floorModel)
        {
            var bounds = ComputePolygonBounds(floorModel.editableArea);
            var renderRect = Rect.MinMaxRect(
                floorModel.renderBounds.min.x,
                floorModel.renderBounds.min.z,
                floorModel.renderBounds.max.x,
                floorModel.renderBounds.max.z
            );
            return UnionRect(bounds, renderRect);
        }

        private static Rect UnionRect(Rect a, Rect b)
        {
            var minX = Mathf.Min(a.xMin, b.xMin);
            var minY = Mathf.Min(a.yMin, b.yMin);
            var maxX = Mathf.Max(a.xMax, b.xMax);
            var maxY = Mathf.Max(a.yMax, b.yMax);
            return Rect.MinMaxRect(minX, minY, maxX, maxY);
        }

        private static void ClearBoundaryWalls(FloorRuntime runtime)
        {
            if (runtime?.BoundaryWalls == null)
            {
                return;
            }

            foreach (var wall in runtime.BoundaryWalls)
            {
                if (wall != null)
                {
                    Destroy(wall);
                }
            }

            runtime.BoundaryWalls.Clear();
        }

        private void UpdateEffectiveBlockedAreas(FloorRuntime runtime)
        {
            if (runtime == null)
            {
                return;
            }

            var floorArea = Mathf.Max(runtime.EditableBounds.width * runtime.EditableBounds.height, 0.01f);
            runtime.EffectiveBlockedAreas = (runtime.Model.blockedAreas ?? new List<Polygon2D>())
                .Where(area => IsUsableBlockedArea(area, runtime.EditableBounds, floorArea))
                .ToList();
        }

        private bool IsUsableBlockedArea(Polygon2D area, Rect floorBounds, float floorArea)
        {
            if (area?.points == null || area.points.Count < 3)
            {
                return false;
            }

            var blockedRect = ComputePolygonBounds(area);
            if (!blockedRect.Overlaps(floorBounds, true))
            {
                return false;
            }

            var blockedArea = PolygonArea(area);
            if (blockedArea < MinBlockedAreaSquareMeters)
            {
                return false;
            }

            if (blockedArea > floorArea * MaxBlockedAreaCoverageRatio)
            {
                Debug.Log(
                    $"UnityFurnitureEditor: ignoring oversized blocked area " +
                    $"area={blockedArea:0.###} floorArea={floorArea:0.###}"
                );
                return false;
            }

            return true;
        }

        private static float PolygonArea(Polygon2D polygon)
        {
            if (polygon?.points == null || polygon.points.Count < 3)
            {
                return 0f;
            }

            var area = 0f;
            for (var index = 0; index < polygon.points.Count; index++)
            {
                var current = polygon.points[index];
                var next = polygon.points[(index + 1) % polygon.points.Count];
                area += current.x * next.z - next.x * current.z;
            }

            return Mathf.Abs(area) * 0.5f;
        }

        private void ToneDownStaticModelMaterials(GameObject modelRoot)
        {
            if (modelRoot == null)
            {
                return;
            }

            foreach (var renderer in modelRoot.GetComponentsInChildren<Renderer>(true))
            {
                if (renderer == null || IsHelperVisual(renderer))
                {
                    continue;
                }

                renderer.reflectionProbeUsage = ReflectionProbeUsage.Off;
                renderer.lightProbeUsage = LightProbeUsage.Off;

                foreach (var material in renderer.materials)
                {
                    if (material == null)
                    {
                        continue;
                    }

                    ClampMaterialFloat(material, "_Smoothness", 0.16f);
                    ClampMaterialFloat(material, "_Glossiness", 0.16f);
                    ClampMaterialFloat(material, "_GlossMapScale", 0.12f);
                    ClampMaterialFloat(material, "_Metallic", 0.08f);
                    SetMaterialFlag(material, "_SpecularHighlights", 0f);
                    SetMaterialFlag(material, "_EnvironmentReflections", 0f);
                }
            }
        }

        private static void ClampMaterialFloat(Material material, string propertyName, float maxValue)
        {
            if (!material.HasProperty(propertyName))
            {
                return;
            }

            material.SetFloat(propertyName, Mathf.Min(material.GetFloat(propertyName), maxValue));
        }

        private static void SetMaterialFlag(Material material, string propertyName, float value)
        {
            if (!material.HasProperty(propertyName))
            {
                return;
            }

            material.SetFloat(propertyName, value);
        }

        /// <summary>
        /// How far a floor mesh's lowest point may sit from the floor root before B75's grounding
        /// correction treats it as a storey offset rather than ordinary authoring slack. Since B82
        /// the correction moves only what is displayed, never the saved frame, so changing this
        /// value no longer moves saved furniture.
        ///
        /// 0.75 m is chosen to sit in the empty space between the two: no floor slab is three
        /// quarters of a metre thick, and no storey is that short. Anything inside the threshold is
        /// left untouched on purpose.
        /// </summary>
        private const float FloorGroundingThresholdMeters = 0.75f;

        private static Bounds? CalculateLocalRendererBounds(Transform root)
        {
            var renderers = root.GetComponentsInChildren<Renderer>(true);
            if (renderers == null || renderers.Length == 0)
            {
                return null;
            }

            var hasBounds = false;
            var min = Vector3.zero;
            var max = Vector3.zero;

            foreach (var renderer in renderers)
            {
                if (renderer == null || IsHelperVisual(renderer))
                {
                    continue;
                }

                var bounds = renderer.bounds;
                var corners = new[]
                {
                    new Vector3(bounds.min.x, bounds.min.y, bounds.min.z),
                    new Vector3(bounds.min.x, bounds.min.y, bounds.max.z),
                    new Vector3(bounds.min.x, bounds.max.y, bounds.min.z),
                    new Vector3(bounds.min.x, bounds.max.y, bounds.max.z),
                    new Vector3(bounds.max.x, bounds.min.y, bounds.min.z),
                    new Vector3(bounds.max.x, bounds.min.y, bounds.max.z),
                    new Vector3(bounds.max.x, bounds.max.y, bounds.min.z),
                    new Vector3(bounds.max.x, bounds.max.y, bounds.max.z)
                };

                foreach (var corner in corners)
                {
                    var localCorner = root.InverseTransformPoint(corner);
                    if (!hasBounds)
                    {
                        min = localCorner;
                        max = localCorner;
                        hasBounds = true;
                        continue;
                    }

                    min = Vector3.Min(min, localCorner);
                    max = Vector3.Max(max, localCorner);
                }
            }

            return hasBounds ? new Bounds((min + max) * 0.5f, max - min) : null;
        }

        private void SetRendererVisible(Renderer renderer, bool visible)
        {
            if (renderer == null)
            {
                return;
            }

            renderer.enabled = visible;
        }

        private void UpdateSelectionVisual(FurnitureRuntimeInstance instance)
        {
            if (instance?.SelectionVisual == null)
            {
                return;
            }

            instance.SelectionVisual.transform.localScale = SelectionPlateSize(instance.Collider);
            instance.SelectionVisual.transform.localPosition = SelectionPlateCenter(instance.Collider);
        }

        // The selection mark is a flat plate under the item, a little wider than its footprint. It
        // used to be an opaque box 4 % larger than the whole item, which hid the very furniture the
        // customer was moving; an unlit shader has no transparency to fix that with.
        private static Vector3 SelectionPlateSize(BoxCollider collider)
        {
            return new Vector3(collider.size.x + 0.12f, GhostThicknessMeters, collider.size.z + 0.12f);
        }

        private static Vector3 SelectionPlateCenter(BoxCollider collider)
        {
            return new Vector3(collider.center.x, GhostLiftMeters * 0.5f, collider.center.z);
        }

        private static bool IsHelperVisual(Renderer renderer)
        {
            if (renderer == null)
            {
                return true;
            }

            var name = renderer.gameObject.name;
            return string.Equals(name, "PlaceholderVisual", StringComparison.OrdinalIgnoreCase) ||
                string.Equals(name, "SelectionVisual", StringComparison.OrdinalIgnoreCase);
        }

        private Color ColorForCategory(string category)
        {
            return category?.ToLowerInvariant() switch
            {
                "living" => new Color(0.33f, 0.58f, 0.82f),
                "bedroom" => new Color(0.72f, 0.43f, 0.81f),
                "kitchen" => new Color(0.82f, 0.57f, 0.27f),
                "dining" => new Color(0.35f, 0.68f, 0.52f),
                _ => new Color(0.46f, 0.62f, 0.78f)
            };
        }
    }
}
