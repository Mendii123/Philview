using System;
using System.Collections.Generic;
using System.Linq;
using UnityEngine;
using UnityEngine.EventSystems;
using UnityEngine.UI;

namespace PhilView.UnityFurnitureEditor
{
    public sealed partial class UnityFurnitureEditorController
    {
        private void BuildUi()
        {
            if (FindObjectOfType<EventSystem>() == null)
            {
                new GameObject("EventSystem", typeof(EventSystem), typeof(StandaloneInputModule));
            }

            var canvasObject = new GameObject("Canvas", typeof(Canvas), typeof(CanvasScaler), typeof(GraphicRaycaster));
            var canvas = canvasObject.GetComponent<Canvas>();
            canvas.renderMode = RenderMode.ScreenSpaceOverlay;
            // Sized by PHYSICAL size, not pixels. ScaleWithScreenSize against a 1080x2400 reference
            // drew every 1080-wide phone at reference pixels whatever its density, so on a ~400 dpi
            // phone the 72-unit buttons came out ~29 dp, well under Android's 48 dp touch target.
            // Now one layout unit is UiDpPerUnit dp everywhere: 72 units = 48 dp. The canvas is
            // therefore narrower in units (about 540-660 on phones), and the rows below are fitted
            // to that. All sizes come from SafeAreaInUnits(), never raw Screen pixels.
            var scaler = canvasObject.GetComponent<CanvasScaler>();
            uiScaleFactor = EditorPlacementMath.UiScaleFactor(Screen.dpi, UiDpPerUnit);
            scaler.uiScaleMode = CanvasScaler.ScaleMode.ConstantPixelSize;
            scaler.scaleFactor = uiScaleFactor;

            var safeArea = SafeAreaInUnits();
            // Kept so the layout arithmetic below reads as before; physical sizing replaced it.
            const float controlScale = 1f;
            var portrait = safeArea.height >= safeArea.width;
            var edgeInset = Mathf.RoundToInt(18f * controlScale);
            var panelInset = Mathf.RoundToInt(18f * controlScale);
            var rowSpacing = 10f * controlScale;
            var chipSpacing = 10f * controlScale;
            var topButtonHeight = Mathf.Round(72f * controlScale);

            // ONE band of top chrome now, not three. The tools row moved into the floating cluster
            // and the chip bar is gone entirely, so the 3D view keeps noticeably more height.
            var topStripHeight = Mathf.Round(topButtonHeight + panelInset * 1.2f);
            var statusTopOffset = topStripHeight + edgeInset + 10f * controlScale;
            var statusHeight = Mathf.Round(58f * controlScale);

            var circleDiameter = 80f;
            // Portrait stacks the view tools down the right edge; landscape has no height for five
            // circles above the drawer, so they line up in a row instead.
            var clusterExtent = portrait ? circleDiameter * 5f + chipSpacing * 4f : circleDiameter;

            // Collapsed, the drawer is exactly its contents: handle, header (title, count, Clear,
            // expand) and the tile strip. A screen-fraction height squeezed the header to nothing
            // at physical size -- and with it the only control that expands the drawer.
            var drawerCollapsedHeight = Mathf.Round(
                DrawerHandleHeight + topButtonHeight + CatalogStripHeight + rowSpacing * 0.7f * 2f + panelInset * 1.6f);
            // Expanded, the drawer lifts the tools and the selection pill above it, so it may only
            // grow as far as still leaves room for them under the top bar.
            var roomAboveDrawer = safeArea.height - topStripHeight - edgeInset * 4f - Mathf.Max(clusterExtent, SelectionPillHeight);
            var drawerExpandedHeight = Mathf.Max(Mathf.Min(safeArea.height * 0.55f, roomAboveDrawer), drawerCollapsedHeight);

            var titleSize = Mathf.RoundToInt(28f * controlScale);
            var bodySize = Mathf.RoundToInt(22f * controlScale);
            var selectionSize = Mathf.RoundToInt(24f * controlScale);

            var root = CreatePanel("Root", canvas.transform, Color.clear, false);
            SetSafeAreaRect(root.GetComponent<RectTransform>());

            // ---------- Top bar: a single slim row ----------
            var topBar = CreateLayoutPanel<HorizontalLayoutGroup>("TopBar", root.transform, PhilviewNavy);
            SetTopStripRect(topBar.GetComponent<RectTransform>(), topInset: edgeInset, height: topStripHeight);
            topBar.padding = new RectOffset(
                panelInset,
                panelInset,
                Mathf.RoundToInt(panelInset * 0.45f),
                Mathf.RoundToInt(panelInset * 0.45f)
            );
            topBar.spacing = chipSpacing;
            topBar.childAlignment = TextAnchor.MiddleLeft;
            topBar.childControlWidth = true;
            topBar.childControlHeight = true;
            topBar.childForceExpandWidth = false;
            topBar.childForceExpandHeight = false;

            // The floor buttons scroll sideways: at physical size a three-storey property's buttons
            // plus Cancel and Save are wider than a phone, and a squeezed row clips its labels.
            // (CreateHorizontalStrip keeps childForceExpandWidth false, so a lone floor button
            // does not stretch across the row -- F5.)
            var floorStrip = CreateHorizontalStrip(
                topBar.transform,
                topButtonHeight,
                Mathf.Round(chipSpacing * 0.7f),
                out var floorBarContent
            );
            var floorStripLayout = floorStrip.GetComponent<LayoutElement>();
            floorStripLayout.flexibleWidth = 1f;
            floorStripLayout.minWidth = 0f;

            var floorButtonMinWidth = Mathf.Round(120f * controlScale);
            foreach (var floor in session.property.floors.OrderBy(f => f.levelIndex))
            {
                var floorButton = CreateStyledButton(
                    floorBarContent,
                    floor.floorName,
                    () => SetActiveFloor(floor.floorId),
                    ButtonStyle.Secondary,
                    0f,
                    topButtonHeight
                );

                // Turning off childForceExpandWidth exposes a trap: CreateButton only assigns
                // LayoutElement.preferredWidth when a non-zero width is passed, and these pass 0.
                // An unset preferredWidth reports -1, and a Button/Image contributes no layout
                // width of its own, so without this the buttons would size to nothing and vanish.
                var floorLabel = floorButton.GetComponentInChildren<Text>();
                var floorLayout = floorButton.GetComponent<LayoutElement>();
                var measured = floorLabel != null ? floorLabel.preferredWidth + panelInset * 2.4f : 0f;
                floorLayout.minWidth = floorButtonMinWidth;
                floorLayout.preferredWidth = Mathf.Round(Mathf.Max(measured, floorButtonMinWidth));
            }

            CreateStyledButton(
                topBar.transform,
                "✕",
                CancelAndClose,
                ButtonStyle.Secondary,
                topButtonHeight,
                topButtonHeight
            );
            CreateStyledButton(
                topBar.transform,
                "✓ Save",
                SaveAndClose,
                ButtonStyle.Success,
                Mathf.Round(170f * controlScale),
                topButtonHeight
            );

            // ---------- Floating control cluster (right edge, circular) ----------
            BuildFloatingControls(root.transform, circleDiameter, edgeInset, drawerCollapsedHeight, chipSpacing, portrait);

            // ---------- Status toast (severity-coded, auto-fade) ----------
            BuildStatusToast(
                root.transform,
                statusTopOffset,
                statusHeight,
                Mathf.RoundToInt(20f * controlScale),
                safeArea,
                edgeInset
            );

            // ---------- Inventory drawer (full-width bottom sheet) ----------
            BuildInventoryDrawer(
                root.transform,
                safeArea,
                controlScale,
                edgeInset,
                panelInset,
                rowSpacing,
                chipSpacing,
                topButtonHeight,
                titleSize,
                bodySize,
                drawerCollapsedHeight,
                drawerExpandedHeight
            );

            // ---------- Floating contextual selection pill ----------
            BuildSelectionPill(
                root.transform,
                controlScale,
                edgeInset,
                panelInset,
                chipSpacing,
                selectionSize,
                drawerCollapsedHeight
            );

            // ---------- Confirm modal (hidden until needed) ----------
            BuildConfirmOverlay(root.transform, controlScale);

            // ---------- First-launch gesture hint (dismissible) ----------
            BuildGestureHint(root.transform, controlScale);

            UpdateGridSnapUi();
            UpdateUndoButton();
            UpdateChips();

            if (!hasShownGestureHint)
            {
                ShowGestureHint();
            }
        }

        /// <summary>
        /// The four view tools as circular buttons hugging the right edge: 2D/3D, reset, snap, undo.
        /// Circular is the cheapest strong "game" signal available without art assets, and edge
        /// anchoring keeps them thumb-reachable while leaving the model unobstructed.
        ///
        /// The handlers are the originals verbatim (topViewEnabled + RefreshCamera, ResetCamera,
        /// ToggleGridSnapping, PerformUndo) and the same fields are assigned, so UpdateGridSnapUi()
        /// and UpdateUndoButton() keep working untouched.
        /// </summary>
        private void BuildFloatingControls(
            Transform parent,
            float diameter,
            float edgeInset,
            float drawerCollapsedHeight,
            float spacing,
            bool vertical)
        {
            var cluster = vertical
                ? (HorizontalOrVerticalLayoutGroup)CreateLayoutPanel<VerticalLayoutGroup>("FloatingControls", parent, Color.clear)
                : CreateLayoutPanel<HorizontalLayoutGroup>("FloatingControls", parent, Color.clear);
            var rect = cluster.GetComponent<RectTransform>();
            floatingControlsRect = rect;
            rect.anchorMin = new Vector2(1f, 0f);
            rect.anchorMax = new Vector2(1f, 0f);
            rect.pivot = new Vector2(1f, 0f);
            var length = diameter * 5f + spacing * 4f;
            rect.sizeDelta = vertical ? new Vector2(diameter, length) : new Vector2(length, diameter);
            rect.anchoredPosition = new Vector2(-edgeInset, drawerCollapsedHeight + edgeInset * 2f);
            cluster.padding = new RectOffset(0, 0, 0, 0);
            cluster.spacing = spacing;
            cluster.childControlWidth = true;
            cluster.childControlHeight = true;
            cluster.childForceExpandWidth = false;
            cluster.childForceExpandHeight = false;
            cluster.childAlignment = TextAnchor.LowerCenter;

            topViewButton = CreateCircleButton(
                cluster.transform,
                "3D",
                () =>
                {
                    topViewEnabled = !topViewEnabled;
                    RefreshCamera();
                    UpdateChips();
                    ShowStatus(StatusSeverity.Info, topViewEnabled ? "Top-down view" : "Perspective view", 1.4f);
                },
                diameter
            );
            topViewButtonImage = topViewButton.GetComponent<Image>();
            topViewButtonText = topViewButton.GetComponentInChildren<Text>();

            CreateCircleButton(
                cluster.transform,
                "⟳",
                () => { ResetCamera(); ShowStatus(StatusSeverity.Info, "Camera reset", 1.4f); },
                diameter
            );

            gridSnapButton = CreateCircleButton(cluster.transform, "Snap", ToggleGridSnapping, diameter);
            gridSnapButtonImage = gridSnapButton.GetComponent<Image>();
            gridSnapButtonText = gridSnapButton.GetComponentInChildren<Text>();

            undoButton = CreateCircleButton(cluster.transform, "↶", PerformUndo, diameter);
            undoButtonImage = undoButton.GetComponent<Image>();

            // U9: the Quick Tour was shown once per install with no way back, so pinch-to-zoom and
            // two-finger pan were explained exactly once. This is the way back.
            CreateCircleButton(
                cluster.transform,
                "?",
                () =>
                {
                    ReopenGestureHint();
                    ShowStatus(StatusSeverity.Info, "Gesture guide reopened.", 1.4f);
                },
                diameter
            );
        }
        /// <summary>
        /// The inventory drawer: a full-width bottom sheet replacing the old bottom-left catalog
        /// panel. Collapsed it shows a horizontal strip so furniture is always one tap away;
        /// expanded it shows search, category pills and a grid.
        ///
        /// This is where B61 dies. The old list used a VerticalLayoutGroup with
        /// childControlHeight = false while a ContentSizeFitter sized the container from
        /// preferredHeight -- the two disagreed and every row collapsed onto the first. A
        /// GridLayoutGroup sets child rect size directly, so that failure mode cannot occur.
        /// </summary>
        private void BuildInventoryDrawer(
            Transform parent,
            Rect safeArea,
            float controlScale,
            float edgeInset,
            float panelInset,
            float rowSpacing,
            float chipSpacing,
            float topButtonHeight,
            int titleSize,
            int bodySize,
            float collapsedHeight,
            float expandedHeight)
        {
            catalogCollapsedHeight = collapsedHeight;
            catalogExpandedHeight = expandedHeight;
            drawerBottomInset = edgeInset;
            // 72 units = 48 dp: a category pill is a touch target too.
            categoryPillHeight = Mathf.Round(72f * controlScale);

            // raycastTarget is true so the sheet absorbs its own taps. CreatePanel defaults it to
            // false, which is why taps used to fall through the catalog into the scene. The cost is
            // that IsPointerOverUi() treats the whole footprint as dead to orbit/place while it is
            // open, which is why the collapsed height is kept modest.
            var drawerObject = CreatePanel("InventoryDrawer", parent, PhilviewNavy, raycastTarget: true);
            var drawer = drawerObject.AddComponent<VerticalLayoutGroup>();
            catalogPanelRect = drawerObject.GetComponent<RectTransform>();
            catalogPanelRect.anchorMin = new Vector2(0f, 0f);
            catalogPanelRect.anchorMax = new Vector2(1f, 0f);
            catalogPanelRect.pivot = new Vector2(0.5f, 0f);
            catalogPanelRect.offsetMin = new Vector2(edgeInset, edgeInset);
            catalogPanelRect.offsetMax = new Vector2(-edgeInset, edgeInset + collapsedHeight);

            drawer.padding = new RectOffset(
                Mathf.RoundToInt(panelInset),
                Mathf.RoundToInt(panelInset),
                Mathf.RoundToInt(panelInset * 0.6f),
                Mathf.RoundToInt(panelInset)
            );
            drawer.spacing = rowSpacing * 0.7f;
            drawer.childControlWidth = true;
            drawer.childControlHeight = true;
            drawer.childForceExpandWidth = true;
            drawer.childForceExpandHeight = false;

            // ---- Grab handle: the affordance that says "this opens" ----
            var handle = CreatePanel("Handle", drawerObject.transform, new Color(1f, 1f, 1f, 0.28f));
            var handleLayout = handle.AddComponent<LayoutElement>();
            handleLayout.preferredHeight = DrawerHandleHeight;
            handleLayout.preferredWidth = Mathf.Round(110f * controlScale);
            handleLayout.flexibleWidth = 0f;
            var handleImage = handle.GetComponent<Image>();
            handleImage.sprite = GetRoundedSprite(4);
            handleImage.type = Image.Type.Sliced;

            // ---- Header: title | count | Clear | expand toggle ----
            var header = CreateLayoutPanel<HorizontalLayoutGroup>("DrawerHeader", drawerObject.transform, Color.clear);
            header.spacing = chipSpacing;
            header.childAlignment = TextAnchor.MiddleLeft;
            header.childControlWidth = true;
            header.childControlHeight = true;
            header.childForceExpandWidth = false;
            header.childForceExpandHeight = false;
            var headerLayout = header.gameObject.AddComponent<LayoutElement>();
            headerLayout.preferredHeight = topButtonHeight;

            var drawerTitle = CreateLabel(header.transform, "Furniture", titleSize, FontStyle.Bold);
            // A bare Text reports minWidth 0 and would absorb every bit of shrinkage, silently
            // losing its last glyph ("Catalog" -> "Catalo" on real hardware). Pin it.
            var drawerTitleLayout = drawerTitle.GetComponent<LayoutElement>();
            drawerTitleLayout.minWidth = drawerTitle.preferredWidth;

            // The item count lives here now rather than in its own chip band.
            countChipText = CreateLabel(header.transform, "0 items", bodySize, FontStyle.Normal);
            countChipText.color = new Color(1f, 1f, 1f, 0.72f);
            var countLayout = countChipText.GetComponent<LayoutElement>();
            countLayout.flexibleWidth = 1f;
            countLayout.minWidth = Mathf.Round(80f * controlScale);

            CreateStyledButton(
                header.transform,
                "Clear",
                () =>
                {
                    selectedCatalogItemId = string.Empty;
                    RefreshCatalogList();
                    UpdateSelectionUi();
                    ShowStatus(StatusSeverity.Info, "Placement cancelled.", 1.6f);
                },
                ButtonStyle.Secondary,
                Mathf.Round(110f * controlScale),
                topButtonHeight
            );

            var toggleButton = CreateStyledButton(
                header.transform,
                string.Empty,
                ToggleCatalogCollapsed,
                ButtonStyle.Secondary,
                Mathf.Round(110f * controlScale),
                topButtonHeight
            );
            catalogToggleButtonText = toggleButton.GetComponentInChildren<Text>();

            // ---- Category pills: built from the data, never hard-coded ----
            categoryPillsRoot = CreateHorizontalStrip(
                drawerObject.transform,
                Mathf.Round(84f * controlScale),
                chipSpacing * 0.6f,
                out categoryPillsContent
            );

            // ---- Collapsed: a horizontal strip so furniture is always one tap away ----
            var stripTileWidth = Mathf.Round(180f * controlScale);
            catalogStripRoot = CreateHorizontalStrip(
                drawerObject.transform,
                CatalogStripHeight,
                chipSpacing * 0.7f,
                out catalogStripContent
            );
            catalogStripTileSize = new Vector2(stripTileWidth, Mathf.Round(120f * controlScale));

            // ---- Expanded: search + grid ----
            catalogBody = CreatePanel("DrawerBody", drawerObject.transform, Color.clear);
            var bodyLayout = catalogBody.AddComponent<VerticalLayoutGroup>();
            bodyLayout.spacing = rowSpacing * 0.7f;
            bodyLayout.childAlignment = TextAnchor.UpperLeft;
            bodyLayout.childControlWidth = true;
            bodyLayout.childControlHeight = true;
            bodyLayout.childForceExpandWidth = true;
            bodyLayout.childForceExpandHeight = false;
            var bodyElement = catalogBody.AddComponent<LayoutElement>();
            bodyElement.flexibleHeight = 1f;

            CreateInputField(
                catalogBody.transform,
                "Search furniture",
                value =>
                {
                    catalogSearchQuery = value ?? string.Empty;
                    RefreshCatalogList();
                },
                topButtonHeight
            );

            const int columns = 3;
            var innerWidth = safeArea.width - edgeInset * 2f - panelInset * 2f;
            var cellWidth = Mathf.Floor((innerWidth - chipSpacing * (columns - 1)) / columns);
            catalogGridCellSize = new Vector2(cellWidth, Mathf.Round(cellWidth * 0.74f));

            catalogGridContent = CreateGridScroll(
                catalogBody.transform,
                expandedHeight - topButtonHeight * 3f - panelInset * 2f,
                catalogGridCellSize,
                chipSpacing,
                columns
            );

            RefreshCategoryPills();
            RefreshCatalogList();
            UpdateCatalogLayout();
        }

        /// <summary>
        /// A compact floating pill for the selected item.
        ///
        /// Rebuilding this was NOT optional: the old bar was anchored at
        /// left = catalogWidth + edgeInset, i.e. positioned relative to the catalog panel width, so
        /// a full-width drawer collides with it by construction.
        /// </summary>
        private void BuildSelectionPill(
            Transform parent,
            float controlScale,
            float edgeInset,
            float panelInset,
            float chipSpacing,
            int selectionSize,
            float drawerCollapsedHeight)
        {
            // Two rows: the item's name above, the four actions below. At physical size one row of
            // name + four buttons is wider than a phone once the view tools share its height, so
            // the name takes the buttons' width and wraps rather than widening the pill.
            var pillObject = CreatePanel("SelectionPill", parent, PhilviewNavyDeep, raycastTarget: true);
            var pill = pillObject.AddComponent<VerticalLayoutGroup>();
            selectionActionPanel = pillObject;

            var rect = pillObject.GetComponent<RectTransform>();
            selectionPillRect = rect;
            rect.anchorMin = new Vector2(0f, 0f);
            rect.anchorMax = new Vector2(0f, 0f);
            rect.pivot = new Vector2(0f, 0f);
            rect.sizeDelta = new Vector2(0f, SelectionPillHeight);
            rect.anchoredPosition = new Vector2(edgeInset, drawerCollapsedHeight + edgeInset * 2f);

            pill.padding = new RectOffset(10, 10, 8, 8);
            pill.spacing = 6f;
            pill.childAlignment = TextAnchor.UpperLeft;
            pill.childControlWidth = true;
            pill.childControlHeight = true;
            pill.childForceExpandWidth = true;
            pill.childForceExpandHeight = false;

            var fitter = pillObject.AddComponent<ContentSizeFitter>();
            fitter.horizontalFit = ContentSizeFitter.FitMode.PreferredSize;
            fitter.verticalFit = ContentSizeFitter.FitMode.Unconstrained;

            var actionHeight = SelectionActionHeight;

            selectionText = CreateLabel(pillObject.transform, "Nothing selected", selectionSize, FontStyle.Bold);
            selectionText.alignment = TextAnchor.MiddleLeft;
            selectionText.horizontalOverflow = HorizontalWrapMode.Wrap;
            selectionText.verticalOverflow = VerticalWrapMode.Truncate;
            var selectionLayout = selectionText.GetComponent<LayoutElement>();
            // A tiny preferred width with flexible growth: the label takes the button row's width
            // instead of stretching the pill to fit a long product name.
            selectionLayout.preferredWidth = 1f;
            selectionLayout.flexibleWidth = 1f;
            selectionLayout.minWidth = 0f;
            selectionLayout.preferredHeight = SelectionLabelHeight;

            var actions = CreateLayoutPanel<HorizontalLayoutGroup>("SelectionActions", pillObject.transform, Color.clear);
            actions.padding = new RectOffset(0, 0, 0, 0);
            actions.spacing = chipSpacing * 0.7f;
            actions.childAlignment = TextAnchor.MiddleLeft;
            actions.childControlWidth = true;
            actions.childControlHeight = true;
            actions.childForceExpandWidth = false;
            actions.childForceExpandHeight = false;
            actions.gameObject.AddComponent<LayoutElement>().preferredHeight = actionHeight;

            CreateStyledHoldButton(
                actions.transform,
                "↺",
                () => BeginRotateHold(-1),
                () => EndRotateHold(),
                ButtonStyle.Secondary,
                actionHeight,
                actionHeight
            );
            CreateStyledHoldButton(
                actions.transform,
                "↻",
                () => BeginRotateHold(1),
                () => EndRotateHold(),
                ButtonStyle.Secondary,
                actionHeight,
                actionHeight
            );
            wallMountButton = CreateStyledButton(
                actions.transform,
                "Wall",
                ToggleSelectedWallMount,
                ButtonStyle.Secondary,
                Mathf.Round(92f * controlScale),
                actionHeight
            );
            wallMountButtonText = wallMountButton.GetComponentInChildren<Text>();
            wallMountButton.gameObject.SetActive(false);
            CreateStyledButton(
                actions.transform,
                "Copy",
                DuplicateSelected,
                ButtonStyle.Primary,
                Mathf.Round(104f * controlScale),
                actionHeight
            );
            CreateStyledButton(
                actions.transform,
                "Delete",
                RequestDeleteSelected,
                ButtonStyle.Danger,
                Mathf.Round(112f * controlScale),
                actionHeight
            );

            selectionActionPanel.SetActive(false);
        }

        /// <summary>Category pills built from the categories actually present in the session.</summary>
        private void RefreshCategoryPills()
        {
            if (categoryPillsContent == null)
            {
                return;
            }

            foreach (Transform child in categoryPillsContent)
            {
                child.gameObject.SetActive(false);
                Destroy(child.gameObject);
            }

            var categories = (session.furnitureCatalog ?? Enumerable.Empty<FurnitureCatalogItem>())
                .Select(item => string.IsNullOrWhiteSpace(item.category) ? "general" : item.category.Trim())
                .Distinct(StringComparer.OrdinalIgnoreCase)
                .OrderBy(value => value, StringComparer.OrdinalIgnoreCase)
                .ToList();

            CreateCategoryPill(AllCategoriesFilter);
            foreach (var category in categories)
            {
                CreateCategoryPill(category);
            }
        }

        private void CreateCategoryPill(string category)
        {
            var isActive = string.Equals(category, activeCategoryFilter, StringComparison.OrdinalIgnoreCase);
            var button = CreateStyledButton(
                categoryPillsContent,
                category,
                () =>
                {
                    activeCategoryFilter = category;
                    RefreshCategoryPills();
                    RefreshCatalogList();
                },
                isActive ? ButtonStyle.ToggleActive : ButtonStyle.Secondary,
                0f,
                categoryPillHeight
            );

            // Same trap as the floor buttons: a zero preferredWidth in a strip that does not force
            // expansion collapses the button to nothing. Measure the label, floor the result.
            var label = button.GetComponentInChildren<Text>();
            var layout = button.GetComponent<LayoutElement>();
            var measured = label != null ? label.preferredWidth + categoryPillHeight : 0f;
            layout.minWidth = categoryPillHeight * 1.6f;
            layout.preferredWidth = Mathf.Round(Mathf.Max(measured, categoryPillHeight * 1.6f));
        }
        private Text CreateChipLabel(Transform parent, string initialText, int fontSize, float height)
        {
            var chip = new GameObject("Chip", typeof(RectTransform), typeof(Image), typeof(LayoutElement));
            chip.transform.SetParent(parent, false);
            chip.GetComponent<Image>().color = new Color(0.1f, 0.13f, 0.18f, 0.88f);
            var layout = chip.GetComponent<LayoutElement>();
            layout.preferredHeight = height;
            layout.minWidth = height * 2.4f;

            var textObject = new GameObject("Text", typeof(RectTransform), typeof(Text));
            textObject.transform.SetParent(chip.transform, false);
            var text = textObject.GetComponent<Text>();
            text.font = Resources.GetBuiltinResource<Font>("Arial.ttf");
            text.alignment = TextAnchor.MiddleCenter;
            text.fontSize = fontSize;
            text.color = new Color(0.94f, 0.96f, 0.99f, 1f);
            text.text = initialText;
            text.raycastTarget = false;
            // Chips are single-line by definition; wrapping just splits a word across two
            // lines and the second is then truncated away ("Perspe/ctive").
            text.horizontalOverflow = HorizontalWrapMode.Overflow;
            text.verticalOverflow = VerticalWrapMode.Overflow;

            var padding = Mathf.Round(height * 0.45f);
            var rect = text.rectTransform;
            rect.anchorMin = Vector2.zero;
            rect.anchorMax = Vector2.one;
            rect.offsetMin = new Vector2(padding, 0f);
            rect.offsetMax = new Vector2(-padding, 0f);

            var fitter = chip.AddComponent<ContentSizeFitter>();
            fitter.horizontalFit = ContentSizeFitter.FitMode.PreferredSize;
            fitter.verticalFit = ContentSizeFitter.FitMode.Unconstrained;

            SetChipText(text, initialText);
            return text;
        }

        // The ContentSizeFitter above reads the chip's own LayoutElement.preferredWidth, not
        // the width of the child Text - and that was never set, so every chip stayed pinned at
        // minWidth regardless of its label. Recompute it whenever the text changes, or a longer
        // string like "Perspective view" overflows its background.
        private static void SetChipText(Text chipText, string value)
        {
            if (chipText == null)
            {
                return;
            }

            chipText.text = value;

            var chipRect = chipText.transform.parent as RectTransform;
            if (chipRect == null)
            {
                return;
            }

            var chipLayout = chipRect.GetComponent<LayoutElement>();
            if (chipLayout == null)
            {
                return;
            }

            // The parent chip bar runs with childControlWidth = false, so the ContentSizeFitter
            // alone resolves a layout pass late and the text visibly overflows onto the next
            // chip in the meantime. Size the rect directly and request a rebuild so the width
            // is correct in the same frame the label changes.
            var padding = Mathf.Round(chipLayout.preferredHeight * 0.45f);
            var width = Mathf.Max(chipText.preferredWidth + padding * 2f, chipLayout.minWidth);
            chipLayout.preferredWidth = width;
            chipRect.sizeDelta = new Vector2(width, chipRect.sizeDelta.y);
            LayoutRebuilder.MarkLayoutForRebuild(chipRect);
        }

        private void BuildStatusToast(
            Transform parent,
            float topOffset,
            float height,
            int fontSize,
            Rect safeArea,
            float edgeInset
        )
        {
            var toast = new GameObject("StatusToast", typeof(RectTransform), typeof(Image), typeof(CanvasGroup));
            toast.transform.SetParent(parent, false);
            statusBackground = toast.GetComponent<Image>();
            statusBackground.color = new Color(0.14f, 0.32f, 0.56f, 0.92f);
            statusBackground.raycastTarget = false;
            statusCanvasGroup = toast.GetComponent<CanvasGroup>();
            statusCanvasGroup.alpha = 0f;
            statusCanvasGroup.blocksRaycasts = false;
            statusCanvasGroup.interactable = false;

            var toastRect = toast.GetComponent<RectTransform>();
            toastRect.anchorMin = new Vector2(0.5f, 1f);
            toastRect.anchorMax = new Vector2(0.5f, 1f);
            toastRect.pivot = new Vector2(0.5f, 1f);
            toastRect.sizeDelta = new Vector2(Mathf.Min(720f, safeArea.width - edgeInset * 2f), height);
            toastRect.anchoredPosition = new Vector2(0f, -topOffset);

            var textObject = new GameObject("Text", typeof(RectTransform), typeof(Text));
            textObject.transform.SetParent(toast.transform, false);
            statusText = textObject.GetComponent<Text>();
            statusText.font = Resources.GetBuiltinResource<Font>("Arial.ttf");
            statusText.alignment = TextAnchor.MiddleCenter;
            statusText.fontSize = fontSize + 2;
            statusText.color = Color.white;
            statusText.raycastTarget = false;
            statusText.text = string.Empty;

            var textRect = statusText.rectTransform;
            textRect.anchorMin = Vector2.zero;
            textRect.anchorMax = Vector2.one;
            textRect.offsetMin = new Vector2(24f, 0f);
            textRect.offsetMax = new Vector2(-24f, 0f);
        }

        private void BuildConfirmOverlay(Transform parent, float controlScale)
        {
            confirmOverlayRoot = new GameObject("ConfirmOverlay", typeof(RectTransform), typeof(Image));
            confirmOverlayRoot.transform.SetParent(parent, false);
            var backdrop = confirmOverlayRoot.GetComponent<Image>();
            backdrop.color = new Color(0f, 0f, 0f, 0.62f);
            backdrop.raycastTarget = true;
            SetStretchRect(confirmOverlayRoot.GetComponent<RectTransform>());
            confirmOverlayRoot.transform.SetAsLastSibling();

            var panel = new GameObject("ConfirmPanel", typeof(RectTransform), typeof(Image), typeof(VerticalLayoutGroup));
            panel.transform.SetParent(confirmOverlayRoot.transform, false);
            panel.GetComponent<Image>().color = new Color(0.11f, 0.14f, 0.19f, 0.98f);
            var panelRect = panel.GetComponent<RectTransform>();
            panelRect.anchorMin = new Vector2(0.5f, 0.5f);
            panelRect.anchorMax = new Vector2(0.5f, 0.5f);
            panelRect.pivot = new Vector2(0.5f, 0.5f);
            // U10: this was a flat 720x360 (times controlScale) with no reference to the safe area,
            // while BuildStatusToast forty lines below already clamps with Mathf.Min against
            // safeArea.width. Same file, two answers. Match the one that is right: on a narrow safe
            // area the unclamped panel runs under the cutout/rounded corners.
            var confirmSafeArea = SafeAreaInUnits();
            var confirmMaxWidth = Mathf.Max(320f, confirmSafeArea.width - 64f);
            panelRect.sizeDelta = new Vector2(
                Mathf.Min(Mathf.Round(720f * controlScale), confirmMaxWidth),
                Mathf.Round(360f * controlScale)
            );
            panelRect.anchoredPosition = Vector2.zero;

            var panelLayout = panel.GetComponent<VerticalLayoutGroup>();
            panelLayout.padding = new RectOffset(32, 32, 28, 28);
            panelLayout.spacing = 16f;
            panelLayout.childAlignment = TextAnchor.UpperCenter;
            panelLayout.childControlWidth = true;
            panelLayout.childControlHeight = false;
            panelLayout.childForceExpandWidth = true;
            panelLayout.childForceExpandHeight = false;

            confirmTitleText = CreateLabel(panel.transform, "Confirm", Mathf.RoundToInt(30f * controlScale), FontStyle.Bold);
            confirmTitleText.alignment = TextAnchor.MiddleLeft;
            confirmTitleText.GetComponent<LayoutElement>().preferredHeight = Mathf.Round(42f * controlScale);

            confirmBodyText = CreateLabel(panel.transform, "Are you sure?", Mathf.RoundToInt(22f * controlScale), FontStyle.Normal);
            confirmBodyText.alignment = TextAnchor.UpperLeft;
            confirmBodyText.GetComponent<LayoutElement>().preferredHeight = Mathf.Round(140f * controlScale);

            var buttonRow = CreateLayoutPanel<HorizontalLayoutGroup>("ConfirmButtons", panel.transform, Color.clear);
            buttonRow.spacing = 14f;
            buttonRow.childAlignment = TextAnchor.MiddleRight;
            buttonRow.childControlWidth = false;
            buttonRow.childControlHeight = true;
            buttonRow.childForceExpandWidth = false;
            buttonRow.childForceExpandHeight = false;
            var buttonRowLayout = buttonRow.gameObject.AddComponent<LayoutElement>();
            buttonRowLayout.preferredHeight = Mathf.Round(84f * controlScale);

            CreateStyledButton(
                buttonRow.transform,
                "Cancel",
                HideConfirm,
                ButtonStyle.Secondary,
                Mathf.Round(170f * controlScale),
                Mathf.Round(80f * controlScale)
            );
            confirmYesButton = CreateStyledButton(
                buttonRow.transform,
                "Confirm",
                AcceptConfirm,
                ButtonStyle.Danger,
                Mathf.Round(180f * controlScale),
                Mathf.Round(80f * controlScale)
            );
            confirmYesText = confirmYesButton.GetComponentInChildren<Text>();

            confirmOverlayRoot.SetActive(false);
        }

        private void BuildGestureHint(Transform parent, float controlScale)
        {
            hintOverlayRoot = new GameObject("GestureHintOverlay", typeof(RectTransform), typeof(Image));
            hintOverlayRoot.transform.SetParent(parent, false);
            var backdrop = hintOverlayRoot.GetComponent<Image>();
            backdrop.color = new Color(0f, 0f, 0f, 0.68f);
            backdrop.raycastTarget = true;
            SetStretchRect(hintOverlayRoot.GetComponent<RectTransform>());
            hintOverlayRoot.transform.SetAsLastSibling();

            var panel = new GameObject("HintPanel", typeof(RectTransform), typeof(Image), typeof(VerticalLayoutGroup));
            panel.transform.SetParent(hintOverlayRoot.transform, false);
            panel.GetComponent<Image>().color = new Color(0.11f, 0.14f, 0.19f, 0.98f);
            var panelRect = panel.GetComponent<RectTransform>();
            panelRect.anchorMin = new Vector2(0.5f, 0.5f);
            panelRect.anchorMax = new Vector2(0.5f, 0.5f);
            panelRect.pivot = new Vector2(0.5f, 0.5f);
            panelRect.anchoredPosition = Vector2.zero;

            // All spacing/padding scaled by controlScale for consistent proportions at any DPI.
            var hintPadTB = Mathf.RoundToInt(30f * controlScale);
            var hintPadLR = Mathf.RoundToInt(36f * controlScale);
            var hintSpacing = Mathf.Round(6f * controlScale);
            var titleH = Mathf.Round(46f * controlScale);
            var lineH = Mathf.Round(34f * controlScale);
            var btnH = Mathf.Round(90f * controlScale);
            // U10: the cap used to be the 1080-unit canvas reference (1036f), which is not the same
            // thing as the usable width -- a device with a wide cutout has a safe area narrower than
            // its canvas. Clamp against both.
            var hintSafeArea = SafeAreaInUnits();
            var hintMaxWidth = Mathf.Min(1036f, Mathf.Max(320f, hintSafeArea.width - 44f));
            var panelW = Mathf.Min(Mathf.Round(820f * controlScale), hintMaxWidth);
            // Derive height from actual content so there is no empty space below the button.
            var panelH = hintPadTB * 2f + titleH + 7f * lineH + btnH + 8f * hintSpacing;
            panelRect.sizeDelta = new Vector2(panelW, panelH);

            var panelLayout = panel.GetComponent<VerticalLayoutGroup>();
            panelLayout.padding = new RectOffset(hintPadLR, hintPadLR, hintPadTB, hintPadTB);
            panelLayout.spacing = hintSpacing;
            panelLayout.childAlignment = TextAnchor.UpperLeft;
            panelLayout.childControlWidth = true;
            panelLayout.childControlHeight = true;   // layout drives child heights from preferredHeight
            panelLayout.childForceExpandWidth = true;
            panelLayout.childForceExpandHeight = false;

            var title = CreateLabel(panel.transform, "Quick tour", Mathf.RoundToInt(34f * controlScale), FontStyle.Bold);
            title.alignment = TextAnchor.MiddleLeft;
            title.GetComponent<LayoutElement>().preferredHeight = titleH;

            // Short lines: at physical size the panel is ~500 units wide on a small phone, and a
            // line that wraps is cut off by its fixed row height.
            AddHintLine(panel.transform, "•  One finger: orbit (pan in top view)", controlScale);
            AddHintLine(panel.transform, "•  Two fingers: pan  ·  Pinch: zoom", controlScale);
            AddHintLine(panel.transform, "•  Drag furniture to move it anywhere", controlScale);
            AddHintLine(panel.transform, "•  Near a wall it snaps flush", controlScale);
            AddHintLine(panel.transform, "•  Pick furniture, then tap the floor", controlScale);
            AddHintLine(panel.transform, "•  Tap ↺ ↻ to turn 45°, hold to spin", controlScale);
            AddHintLine(panel.transform, "•  Undo reverses your last change", controlScale);

            var buttonRow = CreateLayoutPanel<HorizontalLayoutGroup>("HintButtons", panel.transform, Color.clear);
            buttonRow.spacing = hintSpacing;
            buttonRow.childAlignment = TextAnchor.MiddleRight;
            buttonRow.childControlWidth = false;
            buttonRow.childControlHeight = true;
            buttonRow.childForceExpandWidth = false;
            buttonRow.childForceExpandHeight = false;
            var buttonRowLayout = buttonRow.gameObject.AddComponent<LayoutElement>();
            buttonRowLayout.preferredHeight = btnH;

            CreateStyledButton(
                buttonRow.transform,
                "Got it",
                HideGestureHint,
                ButtonStyle.Primary,
                Mathf.Round(240f * controlScale),
                Mathf.Round(80f * controlScale)
            );

            // Born hidden. This overlay is a full-screen modal backdrop, so leaving it active
            // at construction put it up on every single launch and swallowed taps on Save and
            // Cancel until "Got it" was pressed (confirmed on real hardware 2026-08-08).
            // A previous attempt fixed this by emptying ShowGestureHint(), which changed
            // nothing - that method was never what made the overlay visible.
            hintOverlayRoot.SetActive(false);
        }

        private void AddHintLine(Transform parent, string text, float controlScale)
        {
            var label = CreateLabel(parent, text, Mathf.RoundToInt(22f * controlScale), FontStyle.Normal);
            label.alignment = TextAnchor.MiddleLeft;
            label.GetComponent<LayoutElement>().preferredHeight = Mathf.Round(34f * controlScale);
        }

        private Button CreateStyledButton(Transform parent, string label, Action onClick, ButtonStyle style, float preferredWidth, float preferredHeight = 72f)
        {
            var button = CreateButton(parent, label, onClick, preferredWidth, preferredHeight);
            ApplyButtonStyle(button, style);
            return button;
        }

        private Button CreateStyledHoldButton(Transform parent, string label, Action onPress, Action onRelease, ButtonStyle style, float preferredWidth, float preferredHeight = 72f)
        {
            var button = CreateHoldButton(parent, label, onPress, onRelease, preferredWidth, preferredHeight);
            ApplyButtonStyle(button, style);
            return button;
        }

        private void ApplyButtonStyle(Button button, ButtonStyle style)
        {
            if (button == null) return;
            var image = button.GetComponent<Image>();
            var fill = BaseColorFor(style);
            if (image != null)
            {
                image.color = fill;
            }

            var label = button.GetComponentInChildren<Text>();
            if (label != null)
            {
                label.color = ForegroundFor(fill);
            }

            var colors = button.colors;
            colors.normalColor = Color.white;
            colors.highlightedColor = new Color(1.12f, 1.12f, 1.12f, 1f);
            colors.pressedColor = new Color(0.72f, 0.72f, 0.72f, 1f);
            colors.selectedColor = Color.white;
            colors.disabledColor = new Color(0.55f, 0.55f, 0.55f, 0.55f);
            colors.colorMultiplier = 1f;
            colors.fadeDuration = 0.08f;
            button.colors = colors;
            button.transition = Selectable.Transition.ColorTint;
        }

        private static Color BaseColorFor(ButtonStyle style)
        {
            return style switch
            {
                ButtonStyle.Primary => PhilviewBlue,
                ButtonStyle.Secondary => PhilviewSlate,
                ButtonStyle.Success => PhilviewGreen,
                ButtonStyle.Danger => PhilviewRed,
                ButtonStyle.ToggleActive => PhilviewGold,
                ButtonStyle.ToggleInactive => new Color(0.157f, 0.235f, 0.361f, 0.62f),
                _ => PhilviewBlue
            };
        }

        /// <summary>
        /// Foreground derived from the fill, not passed in.
        ///
        /// Gold is a FILL in this palette, never a text colour: white on #F4C542 sits near 1.7:1.
        /// Deriving it here fixes every gold control at once, which is the same reasoning
        /// StatusBadge uses on the Compose side.
        /// </summary>
        private static Color ForegroundFor(Color background)
        {
            var luminance = 0.2126f * background.r + 0.7152f * background.g + 0.0722f * background.b;
            return luminance > 0.6f ? PhilviewInk : Color.white;
        }

        private static void SetStretchRect(RectTransform rect)
        {
            rect.anchorMin = Vector2.zero;
            rect.anchorMax = Vector2.one;
            rect.offsetMin = Vector2.zero;
            rect.offsetMax = Vector2.zero;
        }

        private static void SetSafeAreaRect(RectTransform rect)
        {
            var safeArea = Screen.safeArea;
            rect.anchorMin = new Vector2(safeArea.xMin / Screen.width, safeArea.yMin / Screen.height);
            rect.anchorMax = new Vector2(safeArea.xMax / Screen.width, safeArea.yMax / Screen.height);
            rect.offsetMin = Vector2.zero;
            rect.offsetMax = Vector2.zero;
        }

        private static void SetTopStripRect(RectTransform rect, float topInset, float height)
        {
            rect.anchorMin = new Vector2(0f, 1f);
            rect.anchorMax = new Vector2(1f, 1f);
            rect.pivot = new Vector2(0.5f, 1f);
            rect.offsetMin = new Vector2(16f, -topInset - height);
            rect.offsetMax = new Vector2(-16f, -topInset);
        }

        private static void SetBottomLeftRect(RectTransform rect, float left, float bottom, float width, float height)
        {
            rect.anchorMin = new Vector2(0f, 0f);
            rect.anchorMax = new Vector2(0f, 0f);
            rect.pivot = new Vector2(0f, 0f);
            rect.sizeDelta = new Vector2(width, height);
            rect.anchoredPosition = new Vector2(left, bottom);
        }

        private static void SetBottomRightStretchRect(RectTransform rect, float left, float right, float bottom, float height)
        {
            rect.anchorMin = new Vector2(0f, 0f);
            rect.anchorMax = new Vector2(1f, 0f);
            rect.pivot = new Vector2(0.5f, 0f);
            rect.offsetMin = new Vector2(left, bottom);
            rect.offsetMax = new Vector2(-right, bottom + height);
        }

        private GameObject CreatePanel(string name, Transform parent, Color color, bool raycastTarget = false, int cornerRadius = 24)
        {
            var panel = new GameObject(name, typeof(RectTransform), typeof(Image));
            panel.transform.SetParent(parent, false);
            var image = panel.GetComponent<Image>();
            image.color = color;
            image.raycastTarget = raycastTarget;
            // Rounding every panel here is what removes the hard 90-degree corners everywhere at
            // once, without touching a single call site. A transparent panel renders the same
            // either way, so layout-only containers are unaffected.
            if (cornerRadius > 0)
            {
                image.sprite = GetRoundedSprite(cornerRadius);
                image.type = Image.Type.Sliced;
            }
            return panel;
        }

        private T CreateLayoutPanel<T>(string name, Transform parent, Color color)
            where T : LayoutGroup
        {
            var panel = CreatePanel(name, parent, color);
            return panel.AddComponent<T>();
        }

        private Button CreateButton(Transform parent, string label, Action onClick, float preferredWidth, float preferredHeight = 72f)
        {
            var buttonObject = new GameObject(label + "Button", typeof(RectTransform), typeof(Image), typeof(Button), typeof(LayoutElement));
            buttonObject.transform.SetParent(parent, false);
            var buttonImage = buttonObject.GetComponent<Image>();
            buttonImage.color = PhilviewBlue;
            buttonImage.sprite = GetRoundedSprite(18);
            buttonImage.type = Image.Type.Sliced;

            var layout = buttonObject.GetComponent<LayoutElement>();
            layout.preferredHeight = preferredHeight;
            if (preferredWidth > 0f)
            {
                layout.preferredWidth = preferredWidth;
            }

            var button = buttonObject.GetComponent<Button>();
            button.onClick.AddListener(() => onClick?.Invoke());

            var textObject = new GameObject("Label", typeof(RectTransform), typeof(Text));
            textObject.transform.SetParent(buttonObject.transform, false);
            var text = textObject.GetComponent<Text>();
            text.font = Resources.GetBuiltinResource<Font>("Arial.ttf");
            text.alignment = TextAnchor.MiddleCenter;
            text.text = label;
            text.fontSize = Mathf.RoundToInt(Mathf.Clamp(preferredHeight * 0.34f, 18f, 30f));
            text.resizeTextForBestFit = true;
            text.resizeTextMinSize = Mathf.Max(16, text.fontSize - 6);
            text.resizeTextMaxSize = text.fontSize;
            text.color = Color.white;
            text.raycastTarget = false;

            var textRect = text.rectTransform;
            textRect.anchorMin = Vector2.zero;
            textRect.anchorMax = Vector2.one;
            textRect.offsetMin = Vector2.zero;
            textRect.offsetMax = Vector2.zero;
            return button;
        }

        private Button CreateHoldButton(Transform parent, string label, Action onPress, Action onRelease, float preferredWidth, float preferredHeight = 72f)
        {
            var button = CreateButton(parent, label, null, preferredWidth, preferredHeight);
            var holdHandler = button.gameObject.AddComponent<PointerHoldRelay>();
            holdHandler.OnPressStart = onPress;
            holdHandler.OnPressEnd = onRelease;
            return button;
        }

        private InputField CreateInputField(Transform parent, string placeholder, Action<string> onValueChanged, float preferredHeight)
        {
            var inputRoot = new GameObject("SearchInput", typeof(RectTransform), typeof(Image), typeof(InputField), typeof(LayoutElement));
            inputRoot.transform.SetParent(parent, false);
            inputRoot.GetComponent<Image>().color = new Color(0.12f, 0.15f, 0.2f, 0.96f);

            var layout = inputRoot.GetComponent<LayoutElement>();
            layout.preferredHeight = preferredHeight;

            var textObject = new GameObject("Text", typeof(RectTransform), typeof(Text));
            textObject.transform.SetParent(inputRoot.transform, false);
            var text = textObject.GetComponent<Text>();
            text.font = Resources.GetBuiltinResource<Font>("Arial.ttf");
            text.fontSize = Mathf.RoundToInt(Mathf.Clamp(preferredHeight * 0.32f, 18f, 28f));
            text.alignment = TextAnchor.MiddleLeft;
            text.color = Color.white;
            text.supportRichText = false;

            var placeholderObject = new GameObject("Placeholder", typeof(RectTransform), typeof(Text));
            placeholderObject.transform.SetParent(inputRoot.transform, false);
            var placeholderText = placeholderObject.GetComponent<Text>();
            placeholderText.font = text.font;
            placeholderText.fontSize = text.fontSize;
            placeholderText.alignment = TextAnchor.MiddleLeft;
            placeholderText.text = placeholder;
            placeholderText.color = new Color(1f, 1f, 1f, 0.42f);
            placeholderText.fontStyle = FontStyle.Italic;

            var input = inputRoot.GetComponent<InputField>();
            input.targetGraphic = inputRoot.GetComponent<Image>();
            input.textComponent = text;
            input.placeholder = placeholderText;
            input.lineType = InputField.LineType.SingleLine;
            input.text = catalogSearchQuery ?? string.Empty;
            input.onValueChanged.AddListener(value => onValueChanged?.Invoke(value));

            var textRect = text.rectTransform;
            textRect.anchorMin = Vector2.zero;
            textRect.anchorMax = Vector2.one;
            textRect.offsetMin = new Vector2(18f, 10f);
            textRect.offsetMax = new Vector2(-18f, -10f);

            var placeholderRect = placeholderText.rectTransform;
            placeholderRect.anchorMin = Vector2.zero;
            placeholderRect.anchorMax = Vector2.one;
            placeholderRect.offsetMin = textRect.offsetMin;
            placeholderRect.offsetMax = textRect.offsetMax;
            return input;
        }

        private Transform CreateScrollableList(Transform parent, float preferredHeight)
        {
            var scrollRoot = new GameObject("CatalogScroll", typeof(RectTransform), typeof(Image), typeof(LayoutElement), typeof(ScrollRect));
            scrollRoot.transform.SetParent(parent, false);
            scrollRoot.GetComponent<Image>().color = new Color(0.07f, 0.09f, 0.12f, 0.8f);
            var layout = scrollRoot.GetComponent<LayoutElement>();
            layout.preferredHeight = preferredHeight;
            layout.flexibleHeight = 1f;

            var viewport = new GameObject("Viewport", typeof(RectTransform), typeof(Image), typeof(RectMask2D));
            viewport.transform.SetParent(scrollRoot.transform, false);
            viewport.GetComponent<Image>().color = Color.clear;
            viewport.GetComponent<Image>().raycastTarget = true;
            SetStretchRect(viewport.GetComponent<RectTransform>());

            var content = new GameObject("Content", typeof(RectTransform), typeof(VerticalLayoutGroup), typeof(ContentSizeFitter));
            content.transform.SetParent(viewport.transform, false);
            var contentRect = content.GetComponent<RectTransform>();
            contentRect.anchorMin = new Vector2(0f, 1f);
            contentRect.anchorMax = new Vector2(1f, 1f);
            contentRect.pivot = new Vector2(0.5f, 1f);
            contentRect.anchoredPosition = Vector2.zero;
            contentRect.sizeDelta = new Vector2(0f, 0f);

            var contentLayout = content.GetComponent<VerticalLayoutGroup>();
            contentLayout.padding = new RectOffset(12, 12, 12, 12);
            contentLayout.spacing = 8f;
            contentLayout.childControlWidth = true;
            contentLayout.childControlHeight = false;
            contentLayout.childForceExpandWidth = true;
            contentLayout.childForceExpandHeight = false;

            var fitter = content.GetComponent<ContentSizeFitter>();
            fitter.verticalFit = ContentSizeFitter.FitMode.PreferredSize;
            fitter.horizontalFit = ContentSizeFitter.FitMode.Unconstrained;

            var scrollRect = scrollRoot.GetComponent<ScrollRect>();
            scrollRect.viewport = viewport.GetComponent<RectTransform>();
            scrollRect.content = contentRect;
            scrollRect.horizontal = false;
            scrollRect.vertical = true;
            scrollRect.movementType = ScrollRect.MovementType.Clamped;
            scrollRect.scrollSensitivity = 24f;
            scrollRect.inertia = true;

            return content.transform;
        }

        private void CreateSpacer(Transform parent, float preferredWidth, float preferredHeight)
        {
            var spacer = new GameObject("Spacer", typeof(RectTransform), typeof(LayoutElement));
            spacer.transform.SetParent(parent, false);
            var layout = spacer.GetComponent<LayoutElement>();
            layout.preferredWidth = preferredWidth;
            layout.preferredHeight = preferredHeight;
        }

        private Text CreateLabel(Transform parent, string value, int fontSize, FontStyle fontStyle, float preferredWidth = 0f)
        {
            var labelObject = new GameObject("Label", typeof(RectTransform), typeof(Text), typeof(LayoutElement));
            labelObject.transform.SetParent(parent, false);
            var text = labelObject.GetComponent<Text>();
            text.font = Resources.GetBuiltinResource<Font>("Arial.ttf");
            text.text = value;
            text.fontSize = fontSize;
            text.fontStyle = fontStyle;
            text.color = Color.white;
            text.alignment = TextAnchor.MiddleLeft;
            text.horizontalOverflow = HorizontalWrapMode.Wrap;
            text.verticalOverflow = VerticalWrapMode.Truncate;
            text.raycastTarget = false;

            var layout = labelObject.GetComponent<LayoutElement>();
            layout.preferredHeight = 52f;
            if (preferredWidth > 0f)
            {
                layout.preferredWidth = preferredWidth;
            }

            return text;
        }

        // ---------------------------------------------------------------------------------------
        // Philview palette. Mirrors app/src/main/java/com/example/philview_mobile/ui/theme/Color.kt
        // so the editor reads as the same product as the screen the customer just left. The old
        // cold #14181F is what made it feel like a different app.
        // Gold is a FILL, never a text colour -- ApplyButtonStyle derives a dark label for it, the
        // same rule StatusBadge follows on the Compose side.
        // ---------------------------------------------------------------------------------------
        private static readonly Color PhilviewNavy = new Color(0.106f, 0.173f, 0.282f, 1f);
        private static readonly Color PhilviewNavyDeep = new Color(0.071f, 0.118f, 0.196f, 1f);
        private static readonly Color PhilviewSlate = new Color(0.157f, 0.235f, 0.361f, 1f);
        private static readonly Color PhilviewBlue = new Color(0.180f, 0.365f, 0.624f, 0.98f);
        private static readonly Color PhilviewGold = new Color(0.957f, 0.773f, 0.259f, 1f);
        private static readonly Color PhilviewGreen = new Color(0.231f, 0.682f, 0.290f, 0.98f);
        private static readonly Color PhilviewRed = new Color(0.808f, 0.306f, 0.278f, 0.96f);
        private static readonly Color PhilviewInk = new Color(0.055f, 0.094f, 0.157f, 1f);

        private static readonly Dictionary<int, Sprite> RoundedSpriteCache = new Dictionary<int, Sprite>();
        private static Sprite circleSpriteCache;

        /// <summary>
        /// Builds a 9-sliced rounded-rectangle sprite at runtime.
        ///
        /// Deliberately NOT Resources.GetBuiltinResource&lt;Sprite&gt;("UI/Skin/UISprite.psd"): that
        /// returns null in some player builds and the Image then renders as a flat rectangle -- i.e.
        /// indistinguishable from "the change did not take". Generating the texture is deterministic.
        ///
        /// pixelsPerUnit MUST match Canvas.referencePixelsPerUnit (100) -- see the call to
        /// Sprite.Create below for why. It was 1 in the first export and every panel rendered as an
        /// ellipse; do not "simplify" it back on the reasoning that one texture pixel should be one
        /// UI unit.
        /// </summary>
        private static Sprite GetRoundedSprite(int radius)
        {
            radius = Mathf.Clamp(radius, 2, 64);
            if (RoundedSpriteCache.TryGetValue(radius, out var cached) && cached != null)
            {
                return cached;
            }

            var size = radius * 2 + 4;
            var texture = new Texture2D(size, size, TextureFormat.ARGB32, false)
            {
                wrapMode = TextureWrapMode.Clamp,
                filterMode = FilterMode.Bilinear,
                hideFlags = HideFlags.HideAndDontSave
            };

            var pixels = new Color32[size * size];
            for (var y = 0; y < size; y++)
            {
                for (var x = 0; x < size; x++)
                {
                    // Nearest point on the inner rectangle whose corners are the arc centres.
                    var cx = Mathf.Clamp(x, radius, size - 1 - radius);
                    var cy = Mathf.Clamp(y, radius, size - 1 - radius);
                    var distance = Mathf.Sqrt((x - cx) * (x - cx) + (y - cy) * (y - cy));
                    var alpha = Mathf.Clamp01(radius - distance + 0.5f);
                    pixels[y * size + x] = new Color32(255, 255, 255, (byte)Mathf.RoundToInt(alpha * 255f));
                }
            }

            texture.SetPixels32(pixels);
            texture.Apply();

            var sprite = Sprite.Create(
                texture,
                new Rect(0f, 0f, size, size),
                new Vector2(0.5f, 0.5f),
                // MUST match Canvas.referencePixelsPerUnit (100). Image divides the sliced border by
                // sprite.pixelsPerUnit / referencePixelsPerUnit, so creating this at 1 PPU multiplies
                // every corner by 100; Unity then shrinks the whole 9-slice to fit and the panel
                // renders as an ELLIPSE rather than a rounded rectangle. Verified on device.
                100f,
                0,
                SpriteMeshType.FullRect,
                new Vector4(radius, radius, radius, radius)
            );
            sprite.hideFlags = HideFlags.HideAndDontSave;
            RoundedSpriteCache[radius] = sprite;
            return sprite;
        }

        /// <summary>A filled circle, for the floating control cluster.</summary>
        private static Sprite GetCircleSprite()
        {
            if (circleSpriteCache != null)
            {
                return circleSpriteCache;
            }

            const int size = 128;
            const float centre = (size - 1) * 0.5f;
            var texture = new Texture2D(size, size, TextureFormat.ARGB32, false)
            {
                wrapMode = TextureWrapMode.Clamp,
                filterMode = FilterMode.Bilinear,
                hideFlags = HideFlags.HideAndDontSave
            };

            var pixels = new Color32[size * size];
            for (var y = 0; y < size; y++)
            {
                for (var x = 0; x < size; x++)
                {
                    var distance = Mathf.Sqrt((x - centre) * (x - centre) + (y - centre) * (y - centre));
                    var alpha = Mathf.Clamp01(centre - distance + 0.5f);
                    pixels[y * size + x] = new Color32(255, 255, 255, (byte)Mathf.RoundToInt(alpha * 255f));
                }
            }

            texture.SetPixels32(pixels);
            texture.Apply();

            circleSpriteCache = Sprite.Create(
                texture,
                new Rect(0f, 0f, size, size),
                new Vector2(0.5f, 0.5f),
                1f,
                0,
                SpriteMeshType.FullRect
            );
            circleSpriteCache.hideFlags = HideFlags.HideAndDontSave;
            return circleSpriteCache;
        }

        /// <summary>
        /// A stable per-category tint so the drawer reads as a set of things rather than a list of
        /// words. String.GetHashCode is not stable across runtimes, so the hash is computed here.
        /// </summary>
        private static Color CategoryColor(string category)
        {
            var key = string.IsNullOrWhiteSpace(category) ? "general" : category.Trim().ToLowerInvariant();
            var hash = 17;
            foreach (var ch in key)
            {
                hash = unchecked(hash * 31 + ch);
            }

            var hue = Mathf.Abs(hash % 360) / 360f;
            var color = Color.HSVToRGB(hue, 0.38f, 0.58f);
            color.a = 0.96f;
            return color;
        }
        /// <summary>
        /// A circular button for the floating cluster. The circle sprite is Simple, not Sliced, so
        /// it stays a circle at any diameter, and the LayoutElement pins both axes because a
        /// VerticalLayoutGroup with childControlWidth would otherwise stretch it into an ellipse.
        /// </summary>
        private Button CreateCircleButton(Transform parent, string glyph, Action onClick, float diameter)
        {
            var button = CreateButton(parent, glyph, onClick, diameter, diameter);
            var image = button.GetComponent<Image>();
            image.sprite = GetCircleSprite();
            image.type = Image.Type.Simple;

            var layout = button.GetComponent<LayoutElement>();
            layout.preferredWidth = diameter;
            layout.preferredHeight = diameter;
            layout.minWidth = diameter;
            layout.minHeight = diameter;
            layout.flexibleWidth = 0f;
            layout.flexibleHeight = 0f;

            ApplyButtonStyle(button, ButtonStyle.Secondary);
            return button;
        }

        /// <summary>A horizontally scrolling strip. Used for the category pills and the collapsed tiles.</summary>
        private GameObject CreateHorizontalStrip(Transform parent, float height, float spacing, out Transform content)
        {
            var scrollRoot = new GameObject("Strip", typeof(RectTransform), typeof(Image), typeof(LayoutElement), typeof(ScrollRect));
            scrollRoot.transform.SetParent(parent, false);
            var background = scrollRoot.GetComponent<Image>();
            background.color = Color.clear;
            background.raycastTarget = true;

            var layout = scrollRoot.GetComponent<LayoutElement>();
            layout.preferredHeight = height;
            layout.minHeight = height;
            layout.flexibleHeight = 0f;

            var viewport = new GameObject("Viewport", typeof(RectTransform), typeof(Image), typeof(RectMask2D));
            viewport.transform.SetParent(scrollRoot.transform, false);
            var viewportImage = viewport.GetComponent<Image>();
            viewportImage.color = Color.clear;
            viewportImage.raycastTarget = true;
            SetStretchRect(viewport.GetComponent<RectTransform>());

            var contentObject = new GameObject("Content", typeof(RectTransform), typeof(HorizontalLayoutGroup), typeof(ContentSizeFitter));
            contentObject.transform.SetParent(viewport.transform, false);
            var contentRect = contentObject.GetComponent<RectTransform>();
            contentRect.anchorMin = new Vector2(0f, 0f);
            contentRect.anchorMax = new Vector2(0f, 1f);
            contentRect.pivot = new Vector2(0f, 0.5f);
            contentRect.anchoredPosition = Vector2.zero;
            contentRect.sizeDelta = Vector2.zero;

            var contentLayout = contentObject.GetComponent<HorizontalLayoutGroup>();
            contentLayout.padding = new RectOffset(4, 4, 2, 2);
            contentLayout.spacing = spacing;
            contentLayout.childAlignment = TextAnchor.MiddleLeft;
            contentLayout.childControlWidth = true;
            // childControlHeight stays TRUE. Setting it false here is the exact shape that produced
            // B61 in the old catalog list.
            contentLayout.childControlHeight = true;
            contentLayout.childForceExpandWidth = false;
            contentLayout.childForceExpandHeight = true;

            var fitter = contentObject.GetComponent<ContentSizeFitter>();
            fitter.horizontalFit = ContentSizeFitter.FitMode.PreferredSize;
            fitter.verticalFit = ContentSizeFitter.FitMode.Unconstrained;

            var scrollRect = scrollRoot.GetComponent<ScrollRect>();
            scrollRect.viewport = viewport.GetComponent<RectTransform>();
            scrollRect.content = contentRect;
            scrollRect.horizontal = true;
            scrollRect.vertical = false;
            scrollRect.movementType = ScrollRect.MovementType.Clamped;
            scrollRect.scrollSensitivity = 24f;
            scrollRect.inertia = true;

            content = contentObject.transform;
            return scrollRoot;
        }

        /// <summary>
        /// A vertically scrolling grid.
        ///
        /// GridLayoutGroup sets each child rect size directly from cellSize, which is precisely why
        /// it is used here: the VerticalLayoutGroup + childControlHeight=false + ContentSizeFitter
        /// combination that the old catalog used could disagree with itself and stack every row on
        /// top of the first (B61). A grid has no such failure mode.
        /// </summary>
        private Transform CreateGridScroll(
            Transform parent,
            float preferredHeight,
            Vector2 cellSize,
            float spacing,
            int columns)
        {
            var scrollRoot = new GameObject("CatalogGrid", typeof(RectTransform), typeof(Image), typeof(LayoutElement), typeof(ScrollRect));
            scrollRoot.transform.SetParent(parent, false);
            var background = scrollRoot.GetComponent<Image>();
            background.color = new Color(0f, 0f, 0f, 0.22f);
            background.raycastTarget = true;
            background.sprite = GetRoundedSprite(18);
            background.type = Image.Type.Sliced;

            var layout = scrollRoot.GetComponent<LayoutElement>();
            layout.preferredHeight = Mathf.Max(120f, preferredHeight);
            layout.flexibleHeight = 1f;

            var viewport = new GameObject("Viewport", typeof(RectTransform), typeof(Image), typeof(RectMask2D));
            viewport.transform.SetParent(scrollRoot.transform, false);
            var viewportImage = viewport.GetComponent<Image>();
            viewportImage.color = Color.clear;
            viewportImage.raycastTarget = true;
            SetStretchRect(viewport.GetComponent<RectTransform>());

            var contentObject = new GameObject("Content", typeof(RectTransform), typeof(GridLayoutGroup), typeof(ContentSizeFitter));
            contentObject.transform.SetParent(viewport.transform, false);
            var contentRect = contentObject.GetComponent<RectTransform>();
            contentRect.anchorMin = new Vector2(0f, 1f);
            contentRect.anchorMax = new Vector2(1f, 1f);
            contentRect.pivot = new Vector2(0.5f, 1f);
            contentRect.anchoredPosition = Vector2.zero;
            contentRect.sizeDelta = Vector2.zero;

            var grid = contentObject.GetComponent<GridLayoutGroup>();
            grid.cellSize = cellSize;
            grid.spacing = new Vector2(spacing, spacing);
            grid.padding = new RectOffset(
                Mathf.RoundToInt(spacing),
                Mathf.RoundToInt(spacing),
                Mathf.RoundToInt(spacing),
                Mathf.RoundToInt(spacing)
            );
            grid.startCorner = GridLayoutGroup.Corner.UpperLeft;
            grid.startAxis = GridLayoutGroup.Axis.Horizontal;
            grid.childAlignment = TextAnchor.UpperLeft;
            grid.constraint = GridLayoutGroup.Constraint.FixedColumnCount;
            grid.constraintCount = Mathf.Max(1, columns);

            var fitter = contentObject.GetComponent<ContentSizeFitter>();
            fitter.verticalFit = ContentSizeFitter.FitMode.PreferredSize;
            fitter.horizontalFit = ContentSizeFitter.FitMode.Unconstrained;

            var scrollRect = scrollRoot.GetComponent<ScrollRect>();
            scrollRect.viewport = viewport.GetComponent<RectTransform>();
            scrollRect.content = contentRect;
            scrollRect.horizontal = false;
            scrollRect.vertical = true;
            scrollRect.movementType = ScrollRect.MovementType.Clamped;
            scrollRect.scrollSensitivity = 28f;
            scrollRect.inertia = true;

            return contentObject.transform;
        }

        /// <summary>One catalog tile: a category-tinted card carrying the item name.</summary>
        private void CreateCatalogTile(Transform parent, FurnitureCatalogItem item, Vector2 size, bool fixedSize)
        {
            var label = string.IsNullOrWhiteSpace(item.name) ? item.furnitureId : item.name;
            var isSelected = item.furnitureId == selectedCatalogItemId;

            var button = CreateButton(
                parent,
                label,
                () =>
                {
                    selectedCatalogItemId = item.furnitureId;
                    RefreshCatalogList();
                    UpdateSelectionUi();
                    ShowStatus(StatusSeverity.Info, $"Tap the floor to place {label}.", 2.4f);
                },
                fixedSize ? size.x : 0f,
                size.y
            );

            var image = button.GetComponent<Image>();
            image.sprite = GetRoundedSprite(16);
            image.type = Image.Type.Sliced;
            image.color = isSelected ? PhilviewGold : CategoryColor(item.category);

            var text = button.GetComponentInChildren<Text>();
            if (text != null)
            {
                // Selected tiles go gold, and gold is a fill -- a white label on it sits near 1.7:1.
                text.color = isSelected ? PhilviewInk : Color.white;
                text.horizontalOverflow = HorizontalWrapMode.Wrap;
                text.verticalOverflow = VerticalWrapMode.Truncate;
                text.alignment = TextAnchor.MiddleCenter;
                var textRect = text.rectTransform;
                textRect.offsetMin = new Vector2(10f, 8f);
                textRect.offsetMax = new Vector2(-10f, -8f);
            }

            if (fixedSize)
            {
                var layout = button.GetComponent<LayoutElement>();
                layout.preferredWidth = size.x;
                layout.minWidth = size.x;
                layout.flexibleWidth = 0f;
            }
        }

        /// <summary>
        /// Fills whichever container is currently visible -- the collapsed strip or the expanded
        /// grid. Only one is populated, so a 217-item catalog never builds two sets of tiles.
        /// </summary>
        private void RefreshCatalogList()
        {
            var target = catalogCollapsed ? catalogStripContent : catalogGridContent;
            if (target == null)
            {
                return;
            }

            ClearChildren(catalogStripContent);
            ClearChildren(catalogGridContent);

            var query = (catalogSearchQuery ?? string.Empty).Trim();
            var filteringByCategory = !string.IsNullOrWhiteSpace(activeCategoryFilter) &&
                                      !string.Equals(activeCategoryFilter, AllCategoriesFilter, StringComparison.OrdinalIgnoreCase);

            var filteredItems = (session.furnitureCatalog ?? Enumerable.Empty<FurnitureCatalogItem>())
                .Where(item =>
                {
                    if (filteringByCategory)
                    {
                        var itemCategory = string.IsNullOrWhiteSpace(item.category) ? "general" : item.category.Trim();
                        if (!string.Equals(itemCategory, activeCategoryFilter, StringComparison.OrdinalIgnoreCase))
                        {
                            return false;
                        }
                    }

                    if (string.IsNullOrWhiteSpace(query))
                    {
                        return true;
                    }

                    var name = item.name ?? string.Empty;
                    var id = item.furnitureId ?? string.Empty;
                    var category = item.category ?? string.Empty;
                    return name.IndexOf(query, StringComparison.OrdinalIgnoreCase) >= 0 ||
                           id.IndexOf(query, StringComparison.OrdinalIgnoreCase) >= 0 ||
                           category.IndexOf(query, StringComparison.OrdinalIgnoreCase) >= 0;
                })
                .OrderBy(item => string.IsNullOrWhiteSpace(item.name) ? item.furnitureId : item.name)
                .ToList();

            if (filteredItems.Count == 0)
            {
                var empty = CreateLabel(target, "No furniture matches your search.", 20, FontStyle.Italic);
                empty.alignment = TextAnchor.MiddleLeft;
                return;
            }

            var collapsed = catalogCollapsed;
            foreach (var item in filteredItems)
            {
                CreateCatalogTile(
                    target,
                    item,
                    collapsed ? catalogStripTileSize : catalogGridCellSize,
                    fixedSize: collapsed
                );
            }
        }

        private void ClearChildren(Transform container)
        {
            if (container == null) return;
            foreach (Transform child in container)
            {
                child.gameObject.SetActive(false);
                Destroy(child.gameObject);
            }
        }

    }

    internal sealed class PointerHoldRelay : MonoBehaviour, IPointerDownHandler, IPointerUpHandler, IPointerExitHandler
    {
        public Action OnPressStart;
        public Action OnPressEnd;

        public void OnPointerDown(PointerEventData eventData)
        {
            OnPressStart?.Invoke();
        }

        public void OnPointerUp(PointerEventData eventData)
        {
            OnPressEnd?.Invoke();
        }

        public void OnPointerExit(PointerEventData eventData)
        {
            OnPressEnd?.Invoke();
        }

        private void OnDisable()
        {
            OnPressEnd?.Invoke();
        }
    }
}
