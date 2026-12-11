using System;
using System.Collections.Generic;
using System.Linq;
using UnityEngine;
using UnityEngine.EventSystems;
using UnityEngine.UI;

namespace PhilView.UnityFurnitureEditor
{
    public sealed partial class UnityFurnitureEditorController : MonoBehaviour
    {
        private const int FloorLayer = 4;
        private const float BoundaryWallThickness = 0.2f;
        private const float BoundaryWallHeight = 2.6f;
        private const float PlacementSurfaceThickness = 0.04f;
        private const float MinBlockedAreaSquareMeters = 0.03f;
        private const float MaxBlockedAreaCoverageRatio = 0.45f;
        private const float MoveStepMeters = 0.15f;
        /// How many rings outward <see cref="TryFindFreeLocalSpot"/> looks before giving up and
        /// letting the item overlap. Small on purpose: the point is "just beside where you asked",
        /// not "anywhere on the floor".
        private const int FreeSpotSearchRings = 4;
        private const float RotateStepDegrees = 15f;
        private const float OrbitSpeed = 0.16f;
        private const float PerspectivePanFactor = 1.8f;
        private const float GridSnapStepMeters = 0.25f;
        private const float HoldRotateSpeedDegreesPerSecond = 95f;
        private const float MaxWalkableSurfaceHeightMeters = 0.45f;
        // Obstacle tests start this far above the floor, so slab, tiles and door thresholds never block.
        private const float ObstacleStepHeightMeters = 0.10f;
        // A loaded floor model with nothing within this depth under a spot is a hole (pool, stairwell).
        private const float HoleDepthMeters = 0.45f;
        // Walkable-level measurement: a grid of downward rays from above the model, ignoring the
        // top 0.3 m of the model (a roof or ceiling slab).
        private const int WalkableLevelSamples = 9;
        private const float WalkableLevelRoofBandMeters = 0.3f;
        // An item's test box is this much smaller per side, so resting flush against a wall is not an overlap.
        private const float FlushMarginMeters = 0.01f;
        // Drag: how quickly the visible item closes on its target (per second, exponential), and the
        // nearest-fit search around the finger (6 rings x 8 points, 8 cm apart = up to 48 cm away).
        private const float DragEaseSharpness = 18f;
        private const int NearestFitRings = 6;
        private const float NearestFitStepMeters = 0.08f;
        private static readonly List<(float x, float z)> NearestFitOffsetsCache =
            EditorPlacementMath.NearestFitOffsets(NearestFitStepMeters, NearestFitRings);

        private enum DragBlockReason { None, Wall, OutsideRoom, Crowded, Hole }

        // Wall snapping: within this gap a dragged item clicks flush against the wall.
        private const float WallSnapBandMeters = 0.15f;
        // The wall the current drag last snapped to, so the back-to-wall turn fires once per wall.
        private string lastSnappedWallKey;
        // What the last refused spot test hit, for the placement/drag logs.
        private Collider lastSpotBlocker;
        // Reused query buffers for the per-candidate spot tests (no garbage per drag frame).
        private static readonly Collider[] SpotOverlapBuffer = new Collider[64];
        private static readonly RaycastHit[] SpotRayBuffer = new RaycastHit[32];

        // Floor grid shown while dragging.
        private const float FloorGridLineWidthMeters = 0.012f;
        private const float FloorGridLiftMeters = 0.006f;
        private const int MaxFloorGridLines = 400;
        private static readonly Color FloorGridColor = new Color(0.55f, 0.6f, 0.68f, 1f);
        private FloorRuntime activeGridFloor;

        // Physical UI sizing: one canvas unit is this many dp, so 72 units = 48 dp (Android's
        // minimum touch target). uiScaleFactor is the resulting screen pixels per unit.
        private const float UiDpPerUnit = 2f / 3f;
        private float uiScaleFactor = 1f;
        // The selection pill: a name row above a row of 72-unit actions.
        private const float SelectionActionHeight = 72f;
        private const float SelectionLabelHeight = 40f;
        private const float SelectionPillHeight = SelectionActionHeight + SelectionLabelHeight + 6f + 16f;
        // Inventory drawer pieces that size the collapsed drawer.
        private const float DrawerHandleHeight = 8f;
        private const float CatalogStripHeight = 132f;

        /// <summary>Screen.safeArea in canvas units (it reports screen pixels).</summary>
        private Rect SafeAreaInUnits()
        {
            var area = Screen.safeArea;
            var scale = Mathf.Max(uiScaleFactor, 0.01f);
            return new Rect(area.x / scale, area.y / scale, area.width / scale, area.height / scale);
        }
        private const int MaxUndoEntries = 40;
        private const float StatusDefaultDurationSeconds = 2.8f;

        private enum StatusSeverity { Info, Success, Warning, Error }

        private enum ButtonStyle { Primary, Secondary, Success, Danger, ToggleActive, ToggleInactive }

        private readonly Dictionary<string, FloorRuntime> floorsById = new();
        private readonly Dictionary<string, FurnitureRuntimeInstance> placementsById = new();
        private readonly Dictionary<string, FurnitureCatalogItem> catalogById = new();
        private readonly Dictionary<string, FloorLayoutDocument> layoutByFloorId = new();
        private readonly List<RaycastResult> uiRaycastResults = new();

        private UnityFurnitureEditorSessionPayload session;
        private Camera sceneCamera;
        private Text statusText;
        private Image statusBackground;
        private CanvasGroup statusCanvasGroup;
        private float statusHideAtRealtime;
        private Text selectionText;
        private Text gridSnapButtonText;
        private Image gridSnapButtonImage;
        private Button gridSnapButton;
        private Text catalogToggleButtonText;
        private Text topViewButtonText;
        private Image topViewButtonImage;
        private Button topViewButton;
        private Text countChipText;
        private Button undoButton;
        private Image undoButtonImage;
        private GameObject confirmOverlayRoot;
        private Text confirmTitleText;
        private Text confirmBodyText;
        private Text confirmYesText;
        private Button confirmYesButton;
        private Action pendingConfirmAction;
        private GameObject hintOverlayRoot;
        private bool hasShownGestureHint;
        private float lastBlockedDragMessageTime = -99f;
        private const float BlockedDragMessageIntervalSeconds = 1.8f;
        private bool hasUnsavedChanges;
        private readonly List<(string description, Action undo)> undoStack = new();
        // U7 instrumentation: how often the advisory editableArea polygon disagrees with the
        // floor bounds that actually gate placement. Measured before deciding whether the polygon
        // can safely be made authoritative.
        private int polygonBoundsDisagreements;
        private float lastPolygonDisagreementLogTime = -99f;
        private const float PolygonDisagreementLogIntervalSeconds = 3f;

        // Placement ghost (Phase 2: "ghost preview at the target position; tint valid/invalid").
        private GameObject placementGhost;
        private Renderer ghostRenderer;
        private Material ghostAllowedMaterial;
        private Material ghostBlockedMaterial;
        private const float GhostThicknessMeters = 0.02f;
        private const float GhostLiftMeters = 0.012f;
        private const float GhostMinFootprintMeters = 0.25f;
        private static readonly Color GhostAllowedColor = new Color(0.30f, 0.78f, 0.45f, 1f);
        private static readonly Color GhostBlockedColor = new Color(0.85f, 0.31f, 0.31f, 1f);

        private RectTransform catalogPanelRect;
        private RectTransform floatingControlsRect;
        private RectTransform selectionPillRect;
        private Button wallMountButton;
        private Text wallMountButtonText;
        private GameObject catalogStripRoot;
        private GameObject categoryPillsRoot;
        private Transform catalogStripContent;
        private Transform catalogGridContent;
        private Transform categoryPillsContent;
        private Vector2 catalogGridCellSize = new Vector2(220f, 160f);
        private Vector2 catalogStripTileSize = new Vector2(180f, 120f);
        private float categoryPillHeight = 66f;
        private float drawerBottomInset = 18f;
        private GameObject selectionActionPanel;
        private GameObject catalogBody;
        private string activeFloorId = string.Empty;
        private string selectedPlacementId = string.Empty;
        private string selectedCatalogItemId = string.Empty;
        private string dragPlacementId = string.Empty;
        private string catalogSearchQuery = string.Empty;
        private const string AllCategoriesFilter = "All";
        private string activeCategoryFilter = AllCategoriesFilter;
        private bool topViewEnabled = false;
        private bool gridSnappingEnabled = true;
        // Starts collapsed: the room is the point, and the strip keeps furniture one tap away.
        private bool catalogCollapsed = true;
        private Vector3 orbitTarget;
        private float orbitDistance = 9f;
        private float orbitYaw = 35f;
        private float orbitPitch = 42f;
        private Vector3 topViewTarget;
        private float topViewSize = 8f;
        // How far above the bounds centre the top-down camera sits. Was a literal 24 inside
        // RefreshCamera, which cleared an 8x8x2.4 floor by a wide margin; now that Q42 lets much
        // larger models be framed, it is derived so the camera cannot end up inside the model.
        private float topDownCameraHeight = 24f;
        private Vector3 dragLocalOffset;
        private Vector3 preDragLocalPosition;
        private float preDragYaw;
        private string preDragPlacementId = string.Empty;
        private float preRotateHoldYaw;
        private Vector3 preRotateHoldLocal;
        private float rotatePressStartTime;
        // Rotate button: a tap turns this far; holding past the threshold spins and settles on RotateStepDegrees.
        private const float RotateTapStepDegrees = 45f;
        private const float RotateHoldThresholdSeconds = 0.3f;
        private float catalogExpandedHeight;
        private float catalogCollapsedHeight;
        private int rotateHoldDirection;
        private bool fatalErrorReported;
        private Vector2 primaryPointerStart;
        private bool primaryPointerMoved;
        private bool primaryPointerStartedOverUi;
        /// <summary>
        /// B64. This was a flat <c>18f</c> raw pixels, and that is what made the reported incident
        /// possible: once the finger drifts this far the pointer is reclassified as a drag, so at
        /// <c>Ended</c> the <c>!primaryPointerMoved</c> guard skips <c>HandleTap</c> entirely and
        /// **none of the three reporting exits in <c>TryPlaceSelectedCatalogItem</c> is ever
        /// reached.** The gesture falls through to <see cref="OrbitCamera"/> instead, and an orbit
        /// that small is imperceptible — so five taps in a row can do nothing and say nothing.
        /// Reproduced on `rubypro` 2026-08-24: at one fixed coordinate a clean tap placed the item
        /// and logged it, while a 35 px drifted tap gave no placement, no toast and no log line.
        ///
        /// Two things were wrong with a raw-pixel constant.
        ///
        /// **It was tighter than the platform's own.** Android's tap/scroll boundary is
        /// <c>ViewConfiguration.getScaledTouchSlop()</c> = **8 dp**, which is ~21 px at rubypro's
        /// 420 dpi and scales with density; 18 px was stricter than that on any screen above
        /// ~360 dpi, and stricter still on newer, denser ones. Deriving from <see cref="Screen.dpi"/>
        /// tracks the platform instead of drifting away from it.
        ///
        /// **And a 3D editor is not a scrolling list.** When a catalog item is selected the user has
        /// explicitly armed a placement, and in that state a small drift is far likelier a
        /// slightly-rolled tap than an intended orbit. Note <c>Began</c> only calls
        /// <c>BeginDrag</c> when *nothing* is selected, so with placement armed the drift path can
        /// only ever reach the camera — there is no competing drag to protect. Widening the
        /// threshold in that state alone therefore costs nothing elsewhere: with no selection,
        /// orbit responsiveness is exactly what it was.
        ///
        /// The asymmetry is the point, and it is U6/U7's rule again: a slightly-late orbit is
        /// visible and self-correcting, while a swallowed tap is silent and leaves the customer
        /// tapping harder.
        private const float TapSlopDp = 8f;
        private const float PlacementArmedSlopMultiplier = 2.5f;
        private float cachedBaseTapSlopPixels = -1f;

        private float TapSlopPixels
        {
            get
            {
                if (cachedBaseTapSlopPixels < 0f)
                {
                    // Screen.dpi reports 0 on devices that do not publish a density; 160 is the
                    // baseline where 1 dp == 1 px, which degrades to the platform's own default.
                    var dpi = Screen.dpi;
                    if (dpi <= 1f)
                    {
                        dpi = 160f;
                    }
                    cachedBaseTapSlopPixels = Mathf.Max(TapSlopDp, TapSlopDp * (dpi / 160f));
                }

                return string.IsNullOrWhiteSpace(selectedCatalogItemId)
                    ? cachedBaseTapSlopPixels
                    : cachedBaseTapSlopPixels * PlacementArmedSlopMultiplier;
            }
        }
        private GameObject wholePreviewRoot;
        private Bounds? wholePreviewBounds;

        private void Start()
        {
            try
            {
                var sessionJson = UnityAndroidBridge.LoadSessionPayloadJson();
                if (string.IsNullOrWhiteSpace(sessionJson))
                {
                    ReturnError("Unity editor payload is missing.");
                    return;
                }

                session = JsonUtility.FromJson<UnityFurnitureEditorSessionPayload>(sessionJson);
                if (session?.property == null || session.layout == null)
                {
                    ReturnError("Unity editor payload could not be parsed.");
                    return;
                }

                foreach (var item in session.furnitureCatalog ?? new List<FurnitureCatalogItem>())
                {
                    if (!string.IsNullOrWhiteSpace(item.furnitureId))
                    {
                        catalogById[item.furnitureId] = item;
                    }
                }

                foreach (var floorLayout in session.layout.floors ?? new List<FloorLayoutDocument>())
                {
                    layoutByFloorId[floorLayout.floorId] = floorLayout;
                }

                // Unity on Android runs at 30 fps unless asked; dragging and easing need 60 to feel smooth.
                QualitySettings.vSyncCount = 0;
                Application.targetFrameRate = 60;

                SetupScene();
                BuildUi();
                BuildFloors();
                BuildExistingPlacements();

                activeFloorId = string.IsNullOrWhiteSpace(session.layout.lastActiveFloorId)
                    ? session.property.floors.FirstOrDefault()?.floorId ?? string.Empty
                    : session.layout.lastActiveFloorId;

                if (!floorsById.ContainsKey(activeFloorId))
                {
                    activeFloorId = floorsById.Keys.FirstOrDefault() ?? string.Empty;
                }

                // U3: with no floor resolved, Update() early-returns every frame, so orbit, pan,
                // pinch and tap-to-place are all dead while Save and Cancel keep working -- an
                // editor that looks alive and ignores every gesture. The Android host already
                // refuses to launch on an empty `floors` list, so this is defence in depth for the
                // payload arriving malformed or a future caller skipping that guard. Report it as
                // fatal rather than sitting there silently: the host then shows its own message and
                // still offers the fallback editor.
                if (string.IsNullOrWhiteSpace(activeFloorId))
                {
                    Debug.LogError(
                        "UnityFurnitureEditor: no editable floor resolved " +
                        $"(payload floors={session.property.floors?.Count ?? 0}, built={floorsById.Count})");
                    ReturnError("This property has no editable floor to open.");
                    return;
                }

                SetActiveFloor(activeFloorId);
                UpdateStatus($"Editing {session.property.propertyName}");
            }
            catch (Exception exception)
            {
                ReturnFatalError("Unity editor failed during startup.", exception);
            }
        }

        private void Update()
        {
            if (fatalErrorReported || sceneCamera == null || string.IsNullOrWhiteSpace(activeFloorId))
            {
                return;
            }

            try
            {
                HandleInput();
                UpdateContinuousRotation();
                UpdateEasing();
                TickStatusFade();
            }
            catch (Exception exception)
            {
                ReturnFatalError("Unity editor failed while handling input.", exception);
            }
        }

        private void OnDestroy()
        {
            DisposeLoadedModelImports();
        }

        private void ReturnError(string message)
        {
            UnityAndroidBridge.FinishWithResult(JsonUtility.ToJson(new UnityFurnitureEditorResultPayload
            {
                propertyId = session?.property?.propertyId ?? string.Empty,
                status = "Error",
                message = message
            }));
        }

        private void ReturnFatalError(string message, Exception exception)
        {
            if (fatalErrorReported)
            {
                return;
            }

            fatalErrorReported = true;
            Debug.LogException(exception);
            ReturnError($"{message}\n{exception.GetType().Name}: {exception.Message}");
        }

        private void SetActiveFloor(string floorId)
        {
            activeFloorId = floorId;
            session.layout.lastActiveFloorId = floorId;
            selectedPlacementId = string.Empty;
            selectedCatalogItemId = string.Empty;
            dragPlacementId = string.Empty;
            preDragPlacementId = string.Empty;
            rotateHoldDirection = 0;

            // U8: undo is scoped to a floor -- its entries reference placements on the floor being
            // left, so replaying them elsewhere would be incoherent and clearing is correct. What
            // was wrong is that it happened in SILENCE, so a customer who switched floors and came
            // back found Undo greyed out with no idea why. Only speak when something is actually
            // lost; at startup the stack is empty, so this stays quiet.
            var discardedUndoSteps = undoStack.Count;
            undoStack.Clear();
            UpdateUndoButton();
            if (discardedUndoSteps > 0)
            {
                ShowStatus(
                    StatusSeverity.Info,
                    discardedUndoSteps == 1
                        ? "Switched floor - 1 undo step cleared."
                        : $"Switched floor - {discardedUndoSteps} undo steps cleared.",
                    2.2f
                );
            }

            foreach (var floor in floorsById.Values)
            {
                floor.Root.SetActive(floor.Model.floorId == floorId);
            }

            // A floor whose model loaded while it was hidden could not be measured then (physics
            // ignores inactive colliders); measure it now that it is shown.
            if (floorsById.TryGetValue(floorId, out var shownFloor) && !shownFloor.WalkableLevelMeasured)
            {
                MeasureWalkableLevel(shownFloor);
            }

            foreach (var placement in placementsById.Values)
            {
                placement.Root.SetActive(placement.Placement.floorId == floorId);
            }

            UpdateSelectionUi();
            ResetCamera();
            UpdateChips();
            UpdateStatus($"Editing {GetActiveFloor()?.Model.floorName ?? floorId}");
        }

        private void ResetCamera()
        {
            var floor = GetActiveFloor();
            if (floor == null)
            {
                return;
            }

            if (sceneCamera == null)
            {
                return;
            }

            var perspectiveBounds = ResolvePerspectiveCameraBounds(floor);
            var topDownBounds = ResolveTopDownCameraBounds(floor);
            var worldCenter = perspectiveBounds.center;
            orbitTarget = worldCenter + Vector3.up * Mathf.Clamp(perspectiveBounds.extents.y * 0.2f, 0.25f, 1.2f);
            topViewTarget = topDownBounds.center;

            // Q42. The old formulas never looked at the screen at all.
            //
            // The original diagnosis blamed the upper clamps (34 and 24) for being tuned to the
            // 8x8x2.4 per-floor model and never revisited for the 42x30 whole-property one. That is
            // only the aggravating half, and worth stating correctly because it changes what this
            // fix is worth: the *per-floor* case was under-framed too, with no clamp involved at
            // all. An 8x8 floor took the old `max(x, z) * 0.65` to 5.2 -- comfortably between the
            // 4.5 and 24 bounds -- and covered 5.2 * 0.45 * 2 = 4.68 horizontally against a model
            // 8 wide, so 59% was visible. The 0.65 multiplier is about right for a viewport of
            // aspect ~0.77 and simply wrong for a 0.45 portrait phone.
            //
            // So the real bug is the missing aspect term, which under-frames EVERY model here; the
            // upper clamp then made the largest case worse (41.81 wide framed at 21.6 -> 52%).
            // Both bounds below are LOWER bounds only: a fixed upper bound caps how far the camera
            // can pull back regardless of how large the model actually is.
            var aspect = ResolveCameraAspect();

            // orthographicSize is a HALF-HEIGHT, so the horizontal requirement only becomes
            // comparable after dividing by the aspect ratio. On a portrait phone (aspect < 1) the
            // horizontal axis is the binding one, which is precisely what the old Max(x, z) missed.
            var halfX = topDownBounds.size.x * 0.5f;
            var halfZ = topDownBounds.size.z * 0.5f;
            topViewSize = Mathf.Max(4.5f, Mathf.Max(halfZ, halfX / aspect) * 1.10f);

            // Derive the orbit distance from the real frustum instead of a magic 1.35 multiplier,
            // for the same reason: the multiplier encoded an assumption about model size.
            var vFov = sceneCamera.fieldOfView * Mathf.Deg2Rad;
            var hFov = 2f * Mathf.Atan(Mathf.Tan(vFov * 0.5f) * aspect);
            var distV = (perspectiveBounds.extents.y + perspectiveBounds.extents.z) / Mathf.Tan(vFov * 0.5f);
            var distH = perspectiveBounds.extents.x / Mathf.Tan(hFov * 0.5f);
            orbitDistance = Mathf.Max(5f, Mathf.Max(distV, distH) * 1.15f);
            orbitYaw = 35f;
            orbitPitch = 42f;

            // Removing the upper clamps is what makes these two reachable for the first time, so
            // they are part of this fix rather than scope creep. The far plane was 200 while
            // orbitDistance could never exceed 34; it can now, and a model beyond the far plane
            // renders as nothing at all. Likewise the top-down camera sits a fixed 24 above the
            // bounds centre, which was safely above an 8x8x2.4 floor but is not guaranteed to
            // clear a tall model now that larger ones can be framed.
            topDownCameraHeight = Mathf.Max(24f, topDownBounds.extents.y + 12f);
            sceneCamera.farClipPlane = Mathf.Max(
                200f,
                (Mathf.Max(orbitDistance, topDownCameraHeight) + perspectiveBounds.size.magnitude) * 2f
            );

            Debug.Log(
                $"UnityFurnitureEditor: camera reset floor={floor.Model.floorId} " +
                $"perspectiveCenter={perspectiveBounds.center} perspectiveSize={perspectiveBounds.size} " +
                $"topCenter={topDownBounds.center} topSize={topDownBounds.size} " +
                // The measurement instrument for Q42: topCoverage is what must exceed topSize.x.
                $"aspect={aspect:0.###} topViewSize={topViewSize:0.##} " +
                $"topCoverage={(topViewSize * aspect * 2f):0.##}x{(topViewSize * 2f):0.##} " +
                $"orbitDistance={orbitDistance:0.##} farClip={sceneCamera.farClipPlane:0.##}"
            );
            RefreshCamera();
        }

        /// <summary>
        /// Width / height of what the scene camera actually renders to.
        /// </summary>
        /// <remarks>
        /// Prefers <c>Camera.aspect</c> over <c>Screen.width / Screen.height</c> because the camera
        /// value already accounts for a viewport rect, so this stays correct if the 3D view is ever
        /// inset behind the UI. Falls back to the screen, then to a portrait-phone default, because
        /// a zero here would divide into infinity in <see cref="ResetCamera"/>.
        /// </remarks>
        private float ResolveCameraAspect()
        {
            if (sceneCamera != null && sceneCamera.aspect > 0.01f)
            {
                return sceneCamera.aspect;
            }

            if (Screen.width > 0 && Screen.height > 0)
            {
                return (float)Screen.width / Screen.height;
            }

            return 1080f / 2400f;
        }

        private void RefreshCamera()
        {
            if (topViewEnabled)
            {
                sceneCamera.orthographic = true;
                sceneCamera.orthographicSize = topViewSize;
                sceneCamera.transform.position = topViewTarget + new Vector3(0f, topDownCameraHeight, 0f);
                sceneCamera.transform.rotation = Quaternion.Euler(90f, 0f, 0f);
                return;
            }

            sceneCamera.orthographic = false;
            var rotation = Quaternion.Euler(orbitPitch, orbitYaw, 0f);
            var direction = rotation * new Vector3(0f, 0f, -orbitDistance);
            sceneCamera.transform.position = orbitTarget + direction;
            sceneCamera.transform.LookAt(orbitTarget);
        }

        private Bounds ResolvePerspectiveCameraBounds(FloorRuntime floor)
        {
            if (floor.VisualBounds.HasValue)
            {
                var local = floor.VisualBounds.Value;
                return TransformLocalBounds(floor.Root.transform, local);
            }

            var bounds = floor.EditableBounds;
            return new Bounds(
                floor.Root.transform.TransformPoint(new Vector3(bounds.center.x, 0.1f, bounds.center.y)),
                new Vector3(
                    Mathf.Max(bounds.size.x, 6f),
                    2.4f,
                    Mathf.Max(bounds.size.y, 6f)
                )
            );
        }

        private Bounds ResolveTopDownCameraBounds(FloorRuntime floor)
        {
            var bounds = floor.EditableBounds;
            return new Bounds(
                floor.Root.transform.TransformPoint(new Vector3(bounds.center.x, 0f, bounds.center.y)),
                new Vector3(
                    Mathf.Max(bounds.size.x, 6f),
                    0.1f,
                    Mathf.Max(bounds.size.y, 6f)
                )
            );
        }

        private static Bounds TransformLocalBounds(Transform root, Bounds localBounds)
        {
            var corners = new[]
            {
                new Vector3(localBounds.min.x, localBounds.min.y, localBounds.min.z),
                new Vector3(localBounds.min.x, localBounds.min.y, localBounds.max.z),
                new Vector3(localBounds.min.x, localBounds.max.y, localBounds.min.z),
                new Vector3(localBounds.min.x, localBounds.max.y, localBounds.max.z),
                new Vector3(localBounds.max.x, localBounds.min.y, localBounds.min.z),
                new Vector3(localBounds.max.x, localBounds.min.y, localBounds.max.z),
                new Vector3(localBounds.max.x, localBounds.max.y, localBounds.min.z),
                new Vector3(localBounds.max.x, localBounds.max.y, localBounds.max.z)
            };

            var worldMin = Vector3.zero;
            var worldMax = Vector3.zero;
            var initialized = false;

            foreach (var corner in corners)
            {
                var world = root.TransformPoint(corner);
                if (!initialized)
                {
                    worldMin = world;
                    worldMax = world;
                    initialized = true;
                    continue;
                }

                worldMin = Vector3.Min(worldMin, world);
                worldMax = Vector3.Max(worldMax, world);
            }

            return new Bounds((worldMin + worldMax) * 0.5f, worldMax - worldMin);
        }

        private void SaveAndClose()
        {
            try
            {
                session.layout.floors = layoutByFloorId.Values.OrderBy(f => ResolveFloorIndex(f.floorId)).ToList();
                session.layout.updatedAtEpochMs = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds();
                session.layout.lastActiveFloorId = activeFloorId;
                hasUnsavedChanges = false;

                var resultJson = JsonUtility.ToJson(new UnityFurnitureEditorResultPayload
                {
                    propertyId = session.property.propertyId,
                    status = "Saved",
                    layout = session.layout,
                    message = "Saved furniture layout."
                });

                UnityAndroidBridge.FinishWithResult(resultJson);
            }
            catch (Exception exception)
            {
                Debug.LogException(exception);
                ShowStatus(StatusSeverity.Error, "Save failed — please try again.", 3.5f);
            }
        }

        private void CancelAndClose()
        {
            try
            {
                if (hasUnsavedChanges)
                {
                    ShowConfirm(
                        "Discard changes?",
                        "You have unsaved edits to this layout. Closing now will lose them.",
                        "Discard",
                        ButtonStyle.Danger,
                        () =>
                        {
                            try
                            {
                                UnityAndroidBridge.FinishCancelled(session?.property?.propertyId ?? string.Empty);
                            }
                            catch (Exception ex)
                            {
                                Debug.LogException(ex);
                            }
                        }
                    );
                    return;
                }

                UnityAndroidBridge.FinishCancelled(session?.property?.propertyId ?? string.Empty);
            }
            catch (Exception exception)
            {
                Debug.LogException(exception);
                ShowStatus(StatusSeverity.Error, "Could not close — please try again.", 3.5f);
            }
        }

        private FloorRuntime GetActiveFloor()
        {
            return floorsById.TryGetValue(activeFloorId, out var floor) ? floor : null;
        }

        private int ResolveFloorIndex(string floorId)
        {
            return session.property.floors.FindIndex(floor => floor.floorId == floorId);
        }

        private void UpdateStatus(string message)
        {
            ShowStatus(StatusSeverity.Info, message, StatusDefaultDurationSeconds);
        }

        private void ShowStatus(StatusSeverity severity, string message, float durationSeconds = StatusDefaultDurationSeconds)
        {
            if (statusText == null)
            {
                return;
            }

            statusText.text = message ?? string.Empty;

            if (statusBackground != null)
            {
                statusBackground.color = BackgroundForSeverity(severity);
            }

            if (statusCanvasGroup != null)
            {
                statusCanvasGroup.alpha = string.IsNullOrWhiteSpace(message) ? 0f : 1f;
            }

            statusHideAtRealtime = string.IsNullOrWhiteSpace(message)
                ? 0f
                : Time.unscaledTime + Mathf.Max(durationSeconds, 0.75f);
        }

        private void TickStatusFade()
        {
            if (statusCanvasGroup == null || statusHideAtRealtime <= 0f)
            {
                return;
            }

            var remaining = statusHideAtRealtime - Time.unscaledTime;
            if (remaining <= 0f)
            {
                statusCanvasGroup.alpha = 0f;
                statusHideAtRealtime = 0f;
                if (statusText != null) statusText.text = string.Empty;
                return;
            }

            // Fade out over the final 0.6 seconds.
            statusCanvasGroup.alpha = Mathf.Clamp01(remaining / 0.6f);
        }

        private static Color BackgroundForSeverity(StatusSeverity severity)
        {
            return severity switch
            {
                StatusSeverity.Success => new Color(0.16f, 0.52f, 0.34f, 0.94f),
                StatusSeverity.Warning => new Color(0.72f, 0.52f, 0.18f, 0.94f),
                StatusSeverity.Error => new Color(0.74f, 0.28f, 0.26f, 0.94f),
                _ => new Color(0.14f, 0.32f, 0.56f, 0.92f)
            };
        }

        private void MarkDirty()
        {
            hasUnsavedChanges = true;
            UpdateChips();
        }

        private void PushUndo(string description, Action undo)
        {
            if (undo == null)
            {
                return;
            }

            undoStack.Add((description, undo));
            if (undoStack.Count > MaxUndoEntries)
            {
                undoStack.RemoveRange(0, undoStack.Count - MaxUndoEntries);
            }

            UpdateUndoButton();
        }

        private void PerformUndo()
        {
            if (undoStack.Count == 0)
            {
                ShowStatus(StatusSeverity.Info, "Nothing to undo.", 1.5f);
                return;
            }

            var entry = undoStack[undoStack.Count - 1];
            undoStack.RemoveAt(undoStack.Count - 1);

            try
            {
                entry.undo?.Invoke();
                ShowStatus(StatusSeverity.Info, $"Undone: {entry.description}", 1.8f);
                MarkDirty();
            }
            catch (Exception exception)
            {
                Debug.LogException(exception);
                ShowStatus(StatusSeverity.Error, "Undo failed.", 2.2f);
            }

            UpdateUndoButton();
        }

        private void UpdateUndoButton()
        {
            if (undoButton == null)
            {
                return;
            }

            var enabled = undoStack.Count > 0;
            undoButton.interactable = enabled;
            if (undoButtonImage != null)
            {
                var c = undoButtonImage.color;
                c.a = enabled ? 0.92f : 0.45f;
                undoButtonImage.color = c;
            }
        }

        private void UpdateChips()
        {
            // The view-mode and snap chips were removed (F2) -- they restated the toggle pill and
            // the snap button sitting directly above them. Both controls carry their own state, so
            // this only has to keep the item count, which nothing else shows.
            if (countChipText != null)
            {
                var count = 0;
                foreach (var pair in placementsById)
                {
                    if (pair.Value.Placement.floorId == activeFloorId) count++;
                }
                var suffix = hasUnsavedChanges ? " • unsaved" : string.Empty;
                countChipText.text = $"{count} {(count == 1 ? "item" : "items")}{suffix}";
            }

            if (topViewButton != null)
            {
                // One circular toggle instead of a two-button pill. The glyph names the mode you
                // are IN, and the gold fill marks top-down as the non-default state.
                ApplyButtonStyle(topViewButton, topViewEnabled ? ButtonStyle.ToggleActive : ButtonStyle.Secondary);
                if (topViewButtonText != null)
                {
                    topViewButtonText.text = topViewEnabled ? "2D" : "3D";
                }
            }

            if (gridSnapButton != null)
            {
                ApplyButtonStyle(gridSnapButton, gridSnappingEnabled ? ButtonStyle.ToggleActive : ButtonStyle.ToggleInactive);
            }
        }

        private void ShowConfirm(string title, string body, string yesLabel, ButtonStyle yesStyle, Action onYes)
        {
            if (confirmOverlayRoot == null)
            {
                onYes?.Invoke();
                return;
            }

            if (confirmTitleText != null) confirmTitleText.text = title ?? string.Empty;
            if (confirmBodyText != null) confirmBodyText.text = body ?? string.Empty;
            if (confirmYesText != null) confirmYesText.text = yesLabel ?? "Confirm";
            if (confirmYesButton != null) ApplyButtonStyle(confirmYesButton, yesStyle);
            pendingConfirmAction = onYes;
            confirmOverlayRoot.SetActive(true);
        }

        private void HideConfirm()
        {
            if (confirmOverlayRoot != null)
            {
                confirmOverlayRoot.SetActive(false);
            }
            pendingConfirmAction = null;
        }

        private void AcceptConfirm()
        {
            var action = pendingConfirmAction;
            HideConfirm();
            action?.Invoke();
        }

        // Shown once per install rather than once per process. `hasShownGestureHint` alone is
        // instance-scoped, so it resets every launch; PlayerPrefs is what actually makes the
        // tour stop reappearing. This is the "use PlayerPrefs if re-enabling" the previous
        // comment here called for.
        private const string GestureHintSeenPrefKey = "philview.editor.gestureHintSeen";

        private void ShowGestureHint()
        {
            if (hintOverlayRoot == null)
            {
                return;
            }

            if (PlayerPrefs.GetInt(GestureHintSeenPrefKey, 0) == 1)
            {
                hasShownGestureHint = true;
                hintOverlayRoot.SetActive(false);
                return;
            }

            hintOverlayRoot.SetActive(true);
        }

        /// <summary>
        /// A customer-facing name for a catalog item. Falls back through name -> category -> id so a
        /// message can never read as a raw Firestore doc id, which is the leak `c0544df` fixed.
        /// </summary>
        private static string DescribeCatalogItem(FurnitureCatalogItem item)
        {
            if (item == null)
            {
                return "This item";
            }

            if (!string.IsNullOrWhiteSpace(item.name))
            {
                return item.name;
            }

            return string.IsNullOrWhiteSpace(item.category) ? "This item" : item.category;
        }

        /// <summary>
        /// U9: the tour was shown once per install and there was no way back to it, so pinch-to-zoom
        /// and two-finger pan were explained exactly once and never again. This deliberately ignores
        /// the PlayerPrefs flag -- the flag exists to stop it appearing UNINVITED, and this is an
        /// invitation. It does not clear the flag either, so reopening it once does not bring the
        /// overlay back on every future launch.
        /// </summary>
        private void ReopenGestureHint()
        {
            if (hintOverlayRoot == null)
            {
                return;
            }

            hintOverlayRoot.SetActive(true);
        }

        private void HideGestureHint()
        {
            hasShownGestureHint = true;
            PlayerPrefs.SetInt(GestureHintSeenPrefKey, 1);
            PlayerPrefs.Save();
            if (hintOverlayRoot != null)
            {
                hintOverlayRoot.SetActive(false);
            }
        }

        private void UpdateSelectionUi()
        {
            FurnitureRuntimeInstance selected = null;
            var hasSelectedFurniture = !string.IsNullOrWhiteSpace(selectedPlacementId) &&
                                       placementsById.TryGetValue(selectedPlacementId, out selected);

            if (selectionActionPanel != null)
            {
                selectionActionPanel.SetActive(hasSelectedFurniture);
            }

            if (selectionText == null)
            {
                return;
            }

            if (hasSelectedFurniture && selected != null)
            {
                var selectedName = string.IsNullOrWhiteSpace(selected.CatalogItem?.name)
                    ? selected.CatalogItem?.furnitureId ?? "Furniture"
                    : selected.CatalogItem.name;
                selectionText.text = $"Selected: {selectedName} | drag to move";
                if (wallMountButton != null)
                {
                    var canMove = FurnitureMount.CanMoveToWall(selected.CatalogItem?.furnitureId);
                    wallMountButton.gameObject.SetActive(canMove);
                    wallMountButtonText.text = canMove && MountOf(selected) == FurnitureMountKind.Wall ? "Floor" : "Wall";
                }

                return;
            }

            selectionText.text = string.Empty;
        }

        private void ToggleGridSnapping()
        {
            gridSnappingEnabled = !gridSnappingEnabled;
            UpdateGridSnapUi();
            UpdateChips();
            ShowStatus(
                gridSnappingEnabled ? StatusSeverity.Success : StatusSeverity.Info,
                gridSnappingEnabled
                    ? $"Grid snap on • {GridSnapStepMeters:0.##}m"
                    : "Grid snap off",
                1.8f
            );
        }

        private void ToggleCatalogCollapsed()
        {
            catalogCollapsed = !catalogCollapsed;
            UpdateCatalogLayout();
        }

        private void UpdateGridSnapUi()
        {
            if (gridSnapButtonText != null)
            {
                // The circular button cannot carry "Snap - 0.25m". The step is not lost:
                // ToggleGridSnapping raises a status toast naming it on every change.
                gridSnapButtonText.text = gridSnappingEnabled ? "Snap" : "Free";
            }
        }

        private void UpdateCatalogLayout()
        {
            if (catalogPanelRect == null)
            {
                return;
            }

            // Expanded shows search + grid; collapsed shows the horizontal strip, so furniture is
            // always one tap away and the room stays visible.
            if (catalogBody != null)
            {
                catalogBody.SetActive(!catalogCollapsed);
            }

            if (catalogStripRoot != null)
            {
                catalogStripRoot.SetActive(catalogCollapsed);
            }

            // Category filters belong with the searchable grid; the collapsed drawer has room
            // only for its header and the tile strip.
            if (categoryPillsRoot != null)
            {
                categoryPillsRoot.SetActive(!catalogCollapsed);
            }

            var height = catalogCollapsed ? catalogCollapsedHeight : catalogExpandedHeight;

            // The drawer stretches across the bottom (anchorMin (0,0), anchorMax (1,0)), so its
            // height is offsetMax.y - offsetMin.y. Writing sizeDelta.y here would fight the
            // horizontal stretch; offsetMax is the axis that actually owns the height.
            var offsetMax = catalogPanelRect.offsetMax;
            offsetMax.y = drawerBottomInset + height;
            catalogPanelRect.offsetMax = offsetMax;

            // Keep the floating cluster and the selection pill above the sheet rather than behind
            // it. Without this, expanding the drawer buries every view control.
            var liftedY = height + drawerBottomInset * 2f;
            if (floatingControlsRect != null)
            {
                var clusterPosition = floatingControlsRect.anchoredPosition;
                clusterPosition.y = liftedY;
                floatingControlsRect.anchoredPosition = clusterPosition;
            }

            if (selectionPillRect != null)
            {
                var pillPosition = selectionPillRect.anchoredPosition;
                pillPosition.y = liftedY;
                selectionPillRect.anchoredPosition = pillPosition;
            }

            if (catalogToggleButtonText != null)
            {
                catalogToggleButtonText.text = catalogCollapsed ? "Browse" : "Close";
            }

            // The strip and the grid are populated on demand, never both, so switching modes has
            // to refill whichever one just became visible.
            RefreshCatalogList();

            LayoutRebuilder.ForceRebuildLayoutImmediate(catalogPanelRect);
        }

        private void UpdateContinuousRotation()
        {
            if (rotateHoldDirection == 0 || string.IsNullOrWhiteSpace(selectedPlacementId) ||
                !EditorPlacementMath.IsHoldGesture(Time.unscaledTime - rotatePressStartTime, RotateHoldThresholdSeconds))
            {
                return;
            }

            RotateSelected(rotateHoldDirection * HoldRotateSpeedDegreesPerSecond * Time.unscaledDeltaTime, announce: false);
        }

        private void SetRotateHoldDirection(int direction)
        {
            rotateHoldDirection = direction;
        }

        private sealed class FloorRuntime
        {
            public FloorModel Model;
            public GameObject Root;
            public GameObject FloorSurface;
            public Renderer FloorSurfaceRenderer;
            public GameObject ModelRoot;
            public Rect EditableBounds;
            public Bounds? VisualBounds;
            public List<Polygon2D> EffectiveBlockedAreas = new();
            public GameObject GridObject;
            // Floor-root-local height furniture stands at; measured when the model loads.
            public float WalkableLevel;
            public bool WalkableLevelMeasured;
            public List<GameObject> BoundaryWalls = new();
        }

        private sealed class FurnitureRuntimeInstance
        {
            public GameObject Root;
            public Rigidbody RigidBody;
            public BoxCollider Collider;
            public FurniturePlacement Placement;
            public FurnitureCatalogItem CatalogItem;
            public FloorRuntime Floor;
            public Transform VisualRoot;
            public GameObject PlaceholderVisual;
            public Renderer PlaceholderRenderer;
            public GameObject SelectionVisual;
            public Renderer SelectionRenderer;
            // The logical pose. The root eases toward it (UpdateEasing); saving, undo and every
            // obstacle test read THIS, never the root, so a Save mid-ease saves where the item is going.
            public Vector3 TargetLocal;
            public float TargetYaw;
            // Where a new wall item was stuck, so the loaded model's real box can be seated there.
            public Vector3 MountPointLocal;
            public Vector3 MountNormalLocal;
            public bool RemountAfterLoad;
        }
    }

    public sealed class FurnitureInstanceView : MonoBehaviour
    {
        public string PlacementId;
    }
}
