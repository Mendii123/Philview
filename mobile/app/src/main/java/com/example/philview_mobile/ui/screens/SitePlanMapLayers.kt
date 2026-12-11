package com.example.philview_mobile.ui.screens

import androidx.compose.runtime.Composable
import androidx.compose.runtime.derivedStateOf
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateMapOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.withFrameNanos
import androidx.compose.ui.platform.LocalContext
import androidx.core.graphics.PathParser
import android.graphics.Matrix
import android.graphics.Path
import com.example.philview_mobile.util.AmenityIcons
import androidx.compose.ui.graphics.Color
import com.example.philview_mobile.R
import com.example.philview_mobile.model.Lot
import com.example.philview_mobile.model.LotStatus
import com.example.philview_mobile.util.AMENITIES
import com.example.philview_mobile.util.Amenity
import com.example.philview_mobile.util.LotPlanGeoref
import com.example.philview_mobile.util.amenityLabel
import com.example.philview_mobile.util.amenityStyle
import com.example.philview_mobile.util.lotContentDescription
import com.example.philview_mobile.util.isStatusShown
import com.example.philview_mobile.util.showsEstateLabel
import com.example.philview_mobile.util.parcelVisibilityBatches
import com.example.philview_mobile.util.toGroundPath
import com.example.philview_mobile.util.toLatLng
import com.example.philview_mobile.util.toLatLngBounds
import com.google.android.gms.maps.model.BitmapDescriptorFactory
import com.google.android.gms.maps.model.LatLng
import com.google.maps.android.compose.GroundOverlay
import com.google.maps.android.compose.GroundOverlayPosition
import com.google.maps.android.compose.CameraPositionState
import com.google.maps.android.compose.Marker
import com.google.maps.android.compose.MarkerState
import com.google.maps.android.compose.Polygon
import android.content.Context
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Paint
import android.graphics.RectF
import android.graphics.Typeface
import androidx.core.graphics.createBitmap
import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.runtime.getValue
import androidx.compose.ui.graphics.toArgb
import com.google.maps.android.compose.Circle
import android.graphics.Color as AndroidColor
import androidx.compose.ui.geometry.Offset
import kotlin.math.cos
import kotlin.math.pow

/**
 * The subdivision plan drawn on the live map, with every for-sale parcel tappable on it.
 *
 * **Mirror of web's `SitePlanOverlay.tsx`.** These are `@Composable` children of a `GoogleMap` —
 * they have no layout of their own and must be called inside its content lambda.
 *
 * **The ground overlay is bounds-only, and the bearing is deliberately absent.** Android's
 * `GroundOverlay` *can* rotate; web's `google.maps.GroundOverlay` cannot rotate at all. The plan's
 * rotation was measured at ~0.1°, i.e. zero, precisely so a bounds-only overlay works on both
 * platforms — see `LotPlanGeoref`. **Do not add a bearing here**: it would render correctly on this
 * platform and nowhere else.
 *
 * **The polygons are NOT drawn from the image.** They are the same normalised `lots/` shapes the
 * flat [SitePlanView] uses, projected by `toGroundPath()`. So the clickable geometry and the
 * picture are independent representations of the same data: if the overlay is ever nudged, the
 * polygons move with it because both derive from `LotPlanGeoref`, and a lot the user taps is always
 * the lot they see.
 *
 * **Anything without a `lots/` document is plain plan artwork: drawn, never interactive.** The
 * parks, the clubhouse, the road lots and every parcel not currently for sale fall into that case
 * by absence rather than by a rule.
 */
@Composable
fun SitePlanMapLayers(
    lots: List<Lot>,
    selectedLotId: String?,
    onSelectLot: (Lot?) -> Unit,
    cameraPositionState: CameraPositionState,
    showPlan: Boolean = true,
    visibleStatuses: Set<String>? = null,
    onZoomToEstate: () -> Unit = {}
) {
    val context = LocalContext.current
    // BitmapDescriptor has identity equality. Recreating it on a camera/selection update makes
    // Maps Compose call GroundOverlay.setImage again with the entire 1600 x 1485 plan.
    val planImage = remember { BitmapDescriptorFactory.fromResource(R.drawable.lot_plan_estate) }
    // Only the two visibility thresholds affect these layers. Reading raw camera position here
    // would invalidate every parcel and bitmap on every frame of a pan or pinch.
    val detailed by remember(cameraPositionState) {
        derivedStateOf { cameraPositionState.position.zoom >= ESTATE_DETAIL_MIN_ZOOM }
    }
    val showEstateLabel by remember(cameraPositionState) {
        derivedStateOf { showsEstateLabel(cameraPositionState.position.zoom) }
    }
    val renderable = remember(lots) { lots.filter { it.isRenderable } }
    val onSelectState = rememberUpdatedState(onSelectLot)
    val selectLot = remember { { lot: Lot? -> onSelectState.value(lot) } }
    val requestedVisibility = remember(renderable, visibleStatuses, detailed) {
        renderable.associate { lot ->
            lot.id to (detailed && (visibleStatuses == null || isStatusShown(lot.status.wire, visibleStatuses)))
        }
    }
    val paintedVisibility = remember(renderable) {
        mutableStateMapOf<String, Boolean>().apply { putAll(requestedVisibility) }
    }
    // Cancel an unfinished update on the next request and re-plan from what was actually painted.
    // Click handlers consult the requested filter immediately, even while SDK paint catches up.
    LaunchedEffect(renderable, requestedVisibility) {
        for (batch in parcelVisibilityBatches(paintedVisibility.toMap(), requestedVisibility)) {
            batch.forEach { paintedVisibility[it.id] = it.shown }
            withFrameNanos { }
        }
    }
    val planPosition = remember {
        GroundOverlayPosition.create(LotPlanGeoref.estateBounds.toLatLngBounds())
    }

    // **The locator frame is drawn at every zoom, and it is what makes the estate findable.**
    // Mirrors web's `ESTATE_LOCATOR_PATH`, including the caveat: this is the rectangle the ground
    // overlay occupies, **not a surveyed boundary** -- the estate's real outline is irregular, so it
    // is styled as a highlight rather than a property line and must not be read as a legal edge.
    //
    // Its styling flips with `detailed`: over a legible plan it is a thin frame that must not
    // compete with the drawing; zoomed out it becomes the drawing, because nothing else is left.
    Polygon(
        points = ESTATE_LOCATOR_PATH,
        fillColor = if (detailed) Color.Transparent else ESTATE_ACCENT.copy(alpha = 0.18f),
        strokeColor = if (detailed) ESTATE_ACCENT.copy(alpha = 0.85f) else ESTATE_ACCENT,
        strokeWidth = if (detailed) 4f else 8f,
        // Never steals a tap: at detailed zoom the parcels underneath are the interaction.
        clickable = false,
        zIndex = 0.1f
    )

    if (!detailed) {
        // Zoomed out: the pulse plus a tappable badge, and no plan or parcels -- at this scale they
        // are a smudge rather than information. The pulse is an animated `Circle` rather than an
        // animated marker because a marker bitmap cannot be tweened; radius and alpha both move, so
        // it reads as a pulse rather than a blinking dot.
        EstatePulse(cameraPositionState)
        val visibleCount = renderable.count {
            visibleStatuses == null || isStatusShown(it.status.wire, visibleStatuses)
        }
        Marker(
            state = remember { MarkerState(position = ESTATE_LOCATOR_CENTRE) },
            icon = remember { BitmapDescriptorFactory.fromBitmap(estateBadgeBitmap(context)) },
            anchor = Offset(ESTATE_LABEL_ANCHOR_X, ESTATE_LABEL_ANCHOR_Y),
            title = "Malolos Heights Estate",
            snippet = if (visibleCount == 0) "Tap to zoom in" else "$visibleCount lots — tap to zoom in",
            zIndex = 5f,
            onClick = {
                onZoomToEstate()
                true
            }
        )
    }

    // The estate's name, only until you have zoomed in on it (util/SitePlanZoom.kt, = web): close in,
    // the caption covers the parcels it is naming. Non-interactive and understated.
    if (detailed && showEstateLabel) {
        Marker(
            state = remember { MarkerState(position = ESTATE_LOCATOR_CENTRE) },
            icon = remember { BitmapDescriptorFactory.fromBitmap(estateLabelBitmap(context)) },
            anchor = Offset(ESTATE_LABEL_ANCHOR_X, ESTATE_LABEL_ANCHOR_Y),
            zIndex = 4f,
            onClick = { true }
        )
    }

    GroundOverlay(
        position = planPosition,
        image = planImage,
        visible = detailed && showPlan,
        // Below the parcel polygons, which are drawn after it, so live status always wins over
        // the drawing underneath.
        zIndex = 0f,
        // **0.15 -> 0.03 on 2026-09-14** (Bench: make the embedded plan much more visible).
        // Matches web's ground overlay going 0.85 -> 0.97 opacity in the same pass. The plan was
        // being kept translucent so the satellite read as ground, but the line work is thin
        // white on a busy aerial photo and it was losing that fight; the locator frame above now
        // does the "this is a drawing over real ground" job instead.
        transparency = 0.03f
    )

    renderable.forEach { lot ->
        key(lot.id) {
            ParcelMapLayer(
                lot = lot,
                isSelected = lot.id == selectedLotId,
                requested = requestedVisibility[lot.id] == true,
                painted = paintedVisibility[lot.id] == true,
                onSelectLot = selectLot
            )
        }
    }
}

/** An unchanged parcel can skip both composition and SDK updater work when its neighbor changes. */
@Composable
private fun ParcelMapLayer(
    lot: Lot,
    isSelected: Boolean,
    requested: Boolean,
    painted: Boolean,
    onSelectLot: (Lot?) -> Unit
) {
    // Keep geometry and the native node across filtering/zoom. SDK isVisible previously broke
    // restored hit testing, so hidden parcels use transparent paint and disabled hit testing.
    val path = remember(lot.shape) { lot.shape.toGroundPath().map { it.toLatLng() } }
    val style = LOT_STYLES[lot.status] ?: LOT_STYLES.getValue(LotStatus.NotAvailable)
    Polygon(
        points = path,
        fillColor = if (painted) style.fill else Color.Transparent,
        strokeColor = if (painted) style.stroke else Color.Transparent,
        strokeWidth = if (isSelected) 9f else 4f,
        zIndex = if (isSelected) 2f else 1f,
        clickable = painted,
        // A queued tap on an excluded parcel behaves like tapping the empty map.
        onClick = { onSelectLot(if (requested && painted) lot else null) }
    )
}

/**
 * Below this zoom the plan image and the parcels stop being drawn; the locator frame, the label and
 * the pulsing badge carry the estate instead.
 *
 * **Kept equal to web's `ESTATE_DETAIL_MIN_ZOOM`** (`SitePlanOverlay.tsx`) -- no build-time link,
 * the usual arrangement. The arithmetic behind 14, at this latitude: a ~360 m estate is about 78 px
 * across at zoom 15, 39 px at 14 and 19 px at 13. At 14 the coloured parcels still read as a cluster
 * of availability even though the line work is no longer legible; at 13 they would be sub-pixel.
 */
const val ESTATE_DETAIL_MIN_ZOOM = 14f

/** Philview's yellow. Same accent web's locator and badge use. */
private val ESTATE_ACCENT = Color(0xFFF4C542)
private val ESTATE_NAVY = Color(0xFF1B2C48)

private val ESTATE_LOCATOR_PATH: List<LatLng> = LotPlanGeoref.estateBounds.let { b ->
    listOf(
        LatLng(b.north, b.west),
        LatLng(b.north, b.east),
        LatLng(b.south, b.east),
        LatLng(b.south, b.west)
    )
}

private val ESTATE_LOCATOR_CENTRE: LatLng = LotPlanGeoref.estateBounds.let { b ->
    LatLng((b.north + b.south) / 2, (b.east + b.west) / 2)
}

/** Centre the label bitmap on the point rather than hanging it below like a pin. */
private const val ESTATE_LABEL_ANCHOR_X = 0.5f
private const val ESTATE_LABEL_ANCHOR_Y = 0.5f

/**
 * The far-zoom pulse.
 *
 * A `Circle` whose radius and alpha are animated together, rather than an animated marker: a
 * `BitmapDescriptor` is a still image and cannot be tweened, so anything marker-based would blink
 * instead of pulse. Sized from the estate's own diagonal so it always frames the estate rather than
 * a fixed metre count that would be wrong at a different latitude or a different estate.
 *
 * Honest limitation, stated because it differs from web: there is no `prefers-reduced-motion`
 * equivalent consulted here. Web's pulse degrades to a static ring; this one does not, and wiring
 * Android's `Settings.Global.ANIMATOR_DURATION_SCALE` through is the fix if it is ever wanted.
 */
@Composable
private fun EstatePulse(cameraPositionState: CameraPositionState) {
    // The pulse alone needs continuous zoom to keep its screen radius constant.
    val zoom = cameraPositionState.position.zoom
    val transition = rememberInfiniteTransition(label = "estate-pulse")
    val progress by transition.animateFloat(
        initialValue = 0f,
        targetValue = 1f,
        animationSpec = infiniteRepeatable(
            animation = tween(durationMillis = 2000, easing = LinearEasing),
            repeatMode = RepeatMode.Restart
        ),
        label = "estate-pulse-progress"
    )
    Circle(
        center = ESTATE_LOCATOR_CENTRE,
        radius = pulseBaseRadiusMeters(zoom) * (1.0 + progress * 0.9),
        strokeColor = ESTATE_ACCENT.copy(alpha = (1f - progress) * 0.9f),
        strokeWidth = 6f,
        fillColor = Color.Transparent,
        clickable = false,
        zIndex = 0.2f
    )
}

/**
 * The pulse's starting radius, in metres, sized so it is **constant on screen at any zoom**.
 *
 * The first version used half the estate's real span, which is the obvious thing and is wrong here:
 * a `Circle` radius is in metres, so a ring tied to the estate shrinks exactly as fast as the estate
 * does. Zoomed out far enough to actually need the pulse, it was smaller than the badge sitting on
 * top of it and therefore invisible -- caught on the emulator, not in review.
 *
 * `156543 * cos(lat) / 2^zoom` is the standard Web Mercator metres-per-pixel at this latitude, so
 * multiplying by a pixel count gives a ring that always renders at roughly that many pixels.
 */
private fun pulseBaseRadiusMeters(zoom: Float): Double {
    val metresPerPixel = 156_543.03392 * cos(Math.toRadians(ESTATE_LOCATOR_CENTRE.latitude)) /
        2.0.pow(zoom.toDouble())
    return metresPerPixel * ESTATE_PULSE_RADIUS_PX
}

/** Ring radius in pixels before it grows. Large enough to frame the badge, small enough not to fill
 *  a phone screen at far zoom. */
private const val ESTATE_PULSE_RADIUS_PX = 46.0

/**
 * PMDI's nearby establishments, as markers around the estate.
 *
 * **Known divergence from web, recorded rather than hidden.** Web draws each of these as a coloured
 * pill carrying a short glyph (`MALL`, `HOSP`) specifically so a buyer can tell PMDI's list apart
 * from whatever Google happens to label on the same tile. Android currently uses a marker tinted by
 * the shared category hue with the glyph in the title, because a custom pill bitmap is real work
 * and this ships the information first. The colour-to-category mapping is shared data
 * (`util/Amenities.kt`), so the two platforms cannot drift on *which* colour means what — only on
 * the shape of the pin.
 *
 * `activeCategory == null` means show everything.
 */
@Composable
fun AmenityMapMarkers(
    activeCategory: String? = null,
    amenities: List<Amenity> = AMENITIES,
    onSelect: (Amenity) -> Unit = {}
) {
    val context = LocalContext.current
    val icons = remember(context, amenities) {
        amenities.map { it.category }.distinct().associateWith { category ->
            BitmapDescriptorFactory.fromBitmap(amenityIconBitmap(context, category))
        }
    }
    amenities
        .filter { activeCategory == null || it.category == activeCategory }
        .forEach { amenity ->
            key(amenity.name) {
                val style = amenityStyle(amenity.category)
                // The pictogram replaces the plain tinted pin, matching web's marker. The glyph stays
                // in the title: an icon alone is a guess at this size, so meaning must not depend on
                // the picture alone -- the same rule the status swatch follows.
                val icon = icons.getValue(amenity.category)
                Marker(
                    state = remember(amenity.latitude, amenity.longitude) {
                        MarkerState(position = LatLng(amenity.latitude, amenity.longitude))
                    },
                    title = "${style.glyph} · ${amenity.name}",
                    snippet = amenityLabel(amenity),
                    icon = icon,
                    // Below property pins and parcels: these are context, not the product.
                    zIndex = 0.5f,
                    onClick = {
                        onSelect(amenity)
                        false
                    }
                )
            }
        }
}

/** Colour for a lot's legend swatch, so the map legend cannot drift from the flat plan's. */
internal fun lotLegendFill(status: LotStatus): Color =
    (LOT_STYLES[status] ?: LOT_STYLES.getValue(LotStatus.NotAvailable)).fill

/** TalkBack text for a parcel on the map — the same wording the flat plan uses. */
internal fun lotMapDescription(lot: Lot): String = lotContentDescription(lot)

/**
 * The "Malolos Heights" caption over the detailed plan, rendered to a bitmap. Since 2026-10-03 it
 * is drawn only until you zoom in on the estate ([showsEstateLabel]).
 *
 * **Android has no text-on-marker primitive**, so unlike web -- where the same label is a styled DOM
 * node handed to an `AdvancedMarker` -- the only way to put words on the map without an info window
 * is to draw them. That is the whole reason this function exists; it is not a stylistic choice.
 *
 * Bench asked for the label to carry "the same theme of texts" as the rest of the app. Web uses
 * `--font-display` (Fraunces); the closest honest equivalent here is the app's own display
 * typeface, so it goes through [estateLabelTypeface] rather than hardcoding a system face.
 */
private fun estateLabelBitmap(context: Context): Bitmap =
    pillBitmap(
        context = context,
        title = "Malolos Heights",
        subtitle = null,
        titleSizeSp = 13f
    )

/**
 * The far-zoom badge: the same pill plus a call to action, because at this zoom it is the only
 * thing representing the estate and it is tappable.
 *
 * Deliberately a separate builder from [estateLabelBitmap] for the reason web keeps two: a caption
 * over a plan you can already read must not compete with it, while a stand-in for a plan you cannot
 * see has to invite the tap that brings it back.
 */
private fun estateBadgeBitmap(context: Context): Bitmap =
    pillBitmap(
        context = context,
        title = "Malolos Heights",
        subtitle = "tap to zoom in",
        titleSizeSp = 14f
    )

/**
 * Navy pill, yellow border, white text -- the same map furniture language as web's badge and the
 * amenity pills, so a customer can tell Philview's own annotations from Google's labels.
 */
private fun pillBitmap(
    context: Context,
    title: String,
    subtitle: String?,
    titleSizeSp: Float
): Bitmap {
    val density = context.resources.displayMetrics.density
    fun dp(value: Float) = value * density
    fun sp(value: Float) = value * context.resources.displayMetrics.scaledDensity

    val titlePaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        color = AndroidColor.WHITE
        textSize = sp(titleSizeSp)
        typeface = estateLabelTypeface(context)
    }
    val subtitlePaint = subtitle?.let {
        Paint(Paint.ANTI_ALIAS_FLAG).apply {
            color = AndroidColor.argb(220, 255, 255, 255)
            textSize = sp(10f)
            typeface = Typeface.DEFAULT
        }
    }

    val padH = dp(10f)
    val padV = dp(6f)
    val titleWidth = titlePaint.measureText(title)
    val subtitleWidth = subtitlePaint?.measureText(subtitle) ?: 0f
    val contentWidth = maxOf(titleWidth, subtitleWidth)

    val titleHeight = titlePaint.fontMetrics.let { it.descent - it.ascent }
    val subtitleHeight = subtitlePaint?.fontMetrics?.let { it.descent - it.ascent } ?: 0f
    val gap = if (subtitlePaint != null) dp(2f) else 0f

    val width = (contentWidth + padH * 2).toInt().coerceAtLeast(1)
    val height = (titleHeight + gap + subtitleHeight + padV * 2).toInt().coerceAtLeast(1)

    val bitmap = createBitmap(width, height)
    val canvas = Canvas(bitmap)
    val rect = RectF(dp(1f), dp(1f), width - dp(1f), height - dp(1f))
    val radius = height / 2f

    canvas.drawRoundRect(
        rect,
        radius,
        radius,
        Paint(Paint.ANTI_ALIAS_FLAG).apply { color = ESTATE_NAVY.copy(alpha = 0.92f).toArgb() }
    )
    canvas.drawRoundRect(
        rect,
        radius,
        radius,
        Paint(Paint.ANTI_ALIAS_FLAG).apply {
            style = Paint.Style.STROKE
            strokeWidth = dp(1.5f)
            color = ESTATE_ACCENT.toArgb()
        }
    )

    var baseline = padV - titlePaint.fontMetrics.ascent
    canvas.drawText(title, (width - titleWidth) / 2f, baseline, titlePaint)
    if (subtitlePaint != null && subtitle != null) {
        baseline += titlePaint.fontMetrics.descent + gap - subtitlePaint.fontMetrics.ascent
        canvas.drawText(subtitle, (width - subtitleWidth) / 2f, baseline, subtitlePaint)
    }
    return bitmap
}

/**
 * The face the label is drawn in.
 *
 * Bench asked for "the same theme of texts" as the rest of the app, and on Android that is
 * **Roboto**, not web's Fraunces. `ui/theme/Type.kt` chooses `FontFamily.Default` deliberately and
 * says so in its own comment -- there is no `res/font/` directory in this app at all. So matching
 * the app's theme here means `Typeface.DEFAULT_BOLD`; pulling web's display face across would make
 * this one label the only non-Roboto text on the platform, which is the opposite of what was asked.
 *
 * If Android ever adopts a display font, this is one of the places that has to follow it, and
 * `Type.kt` is the other.
 */
@Suppress("UNUSED_PARAMETER")
private fun estateLabelTypeface(context: Context): Typeface = Typeface.DEFAULT_BOLD


/**
 * A category pictogram on a coloured rounded square -- the same mark web draws in its marker pill.
 *
 * **Android has no icon-on-marker primitive**, exactly as it has no text-on-marker primitive (see
 * [pillBitmap]); the only way to put a shape on a marker is to draw it. The geometry comes from
 * [AmenityIcons], which holds the SAME 24x24 SVG path data web uses, so the two platforms can be
 * checked to draw the same mark rather than merely described as similar.
 *
 * The path is parsed once per category and scaled from the 24-unit viewport to the drawn size, with
 * the stroke width scaled to match -- a stroke set before the matrix would be scaled twice and the
 * thin icons (the plane, the cart) would go muddy.
 */
private fun amenityIconBitmap(context: Context, category: String): Bitmap {
    val density = context.resources.displayMetrics.density
    fun dp(value: Float) = value * density

    val box = dp(26f)
    val pad = dp(5f)
    val iconSize = box - pad * 2
    val radius = dp(5f)

    val bitmap = createBitmap(box.toInt(), box.toInt())
    val canvas = Canvas(bitmap)

    val fill = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        color = android.graphics.Color.parseColor(amenityStyle(category).colorHex)
        style = Paint.Style.FILL
    }
    canvas.drawRoundRect(RectF(0f, 0f, box, box), radius, radius, fill)

    val path: Path = PathParser.createPathFromPathData(AmenityIcons.pathData(category))
    val scale = iconSize / AmenityIcons.VIEWPORT
    path.transform(Matrix().apply {
        setScale(scale, scale)
        postTranslate(pad, pad)
    })

    val stroke = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        color = android.graphics.Color.WHITE
        style = Paint.Style.STROKE
        // Web draws these at stroke-width 2 in the same 24-unit viewport.
        strokeWidth = 2f * scale
        strokeCap = Paint.Cap.ROUND
        strokeJoin = Paint.Join.ROUND
    }
    canvas.drawPath(path, stroke)
    return bitmap
}
