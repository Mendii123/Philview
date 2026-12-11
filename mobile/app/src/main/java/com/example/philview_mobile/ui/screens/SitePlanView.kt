package com.example.philview_mobile.ui.screens

import androidx.compose.ui.graphics.RectangleShape

import com.example.philview_mobile.util.TAKEN_LISTING_NOTICE
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.gestures.detectTransformGestures
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Favorite
import androidx.compose.material.icons.outlined.FavoriteBorder
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import com.example.philview_mobile.ui.components.SquareIconButton as IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.clipToBounds
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.clipPath
import androidx.compose.ui.graphics.nativeCanvas
import androidx.compose.ui.graphics.toArgb
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.example.philview_mobile.R
import com.example.philview_mobile.data.FirestoreRepository
import com.example.philview_mobile.model.Lot
import com.example.philview_mobile.model.LotPoint
import com.example.philview_mobile.model.LotStatus
import com.example.philview_mobile.ui.components.ListErrorBanner
import com.example.philview_mobile.ui.theme.PhilviewRadius
import com.example.philview_mobile.util.ESTATE_DEFAULT_PRICE_PER_SQM
import com.example.philview_mobile.util.centroid
import com.example.philview_mobile.util.formatLotArea
import com.example.philview_mobile.util.formatCurrency
import com.example.philview_mobile.util.isPointInPolygon
import com.example.philview_mobile.util.lotContentDescription
import com.example.philview_mobile.util.lotLabel
import com.example.philview_mobile.util.lotTotalPrice
import com.example.philview_mobile.util.isStatusShown
import kotlin.math.max

/**
 * The Malolos Heights Estate site plan — the Android half of web's `LotMapView.tsx` (C34).
 *
 * **The same Firestore documents, the same normalised shapes, the same background artwork.**
 * `lots/` is `allow read: if true` (the site plan is marketing material and a prospective buyer
 * must see which parcels are free before signing up), so this renders signed out as well.
 *
 * **What differs from web, and why:** web draws an SVG overlay in a `0 0 100 100` viewBox and
 * relies on a wide screen. A phone cannot show a 17-block subdivision plan legibly at 400dp, so
 * this adds **pinch-zoom and pan** and is the reason the geometry was normalised rather than
 * stored as an SVG path string in the first place. Everything else is deliberately identical:
 * the palette, the hatch on available parcels, the centroid labels, the legend wording, and the
 * rule that an unresolvable shape is *counted and reported*, never silently dropped.
 */

/**
 * Green available / Yellow reserved / Red sold — the convention written down in the thesis backlog,
 * matching web's `STATUS_STYLE` value for value on purpose so the two platforms cannot drift into
 * a fifth palette (Gap Register **Q54** already tracks four).
 *
 * **Deliberately NOT `StatusColors.kt`.** That file supplies opaque badge fills; these are
 * translucent map fills paired with an opaque stroke, a different job with different contrast
 * requirements. Reusing the badge colours here would have quietly changed the map's palette the
 * next time a badge was retuned.
 *
 * **Colour is never the only signal.** Every parcel also carries its lot number as a drawn label
 * and a TalkBack description spelling the status out in words, and available parcels additionally
 * carry a hatch — this palette otherwise asks the reader to tell red from green, which is exactly
 * the deficiency it has to survive.
 */
/** Promoted from file-private to `internal` so the georeferenced map layers in
 *  `SitePlanMapLayers.kt` share this exact palette rather than declaring a second one. Q54 already
 *  tracks enough colour conventions in this system; a fourth would be self-inflicted. */
internal data class LotStyle(val fill: Color, val stroke: Color)

internal val LOT_STYLES: Map<LotStatus, LotStyle> = mapOf(
    LotStatus.Available to LotStyle(Color(0x8C16A34A), Color(0xFF15803D)),
    LotStatus.Reserved to LotStyle(Color(0x8CEAB308), Color(0xFFA16207)),
    LotStatus.Sold to LotStyle(Color(0x8CDC2626), Color(0xFFB91C1C)),
    LotStatus.NotAvailable to LotStyle(Color(0x73647488), Color(0xFF475569))
)

private val LEGEND_ORDER = listOf(
    LotStatus.Available,
    LotStatus.Reserved,
    LotStatus.Sold,
    LotStatus.NotAvailable
)

/** The plan's aspect ratio, so the box reserves the right height before the image decodes and the
 *  overlay never lands on a shifting layout. Matches web's `PLAN_ASPECT`. */
private const val PLAN_ASPECT = 2048f / 1448f

private const val MIN_ZOOM = 1f
private const val MAX_ZOOM = 6f

@Composable
fun SitePlanView(
    modifier: Modifier = Modifier,
    /**
     * Optional, and currently **not supplied by any caller — deliberately**, exactly as web's
     * `LotMapView` renders `LotDetailPanel` without an `onEnquire` prop. The hook exists on both
     * platforms and is wired on neither; wiring it on one alone would be a per-platform capability
     * difference, which is the thing this project guards hardest against. Wire both together.
     */
    onEnquire: ((Lot) -> Unit)? = null,
    /** Saved parcels (web Q87 L12). The heart renders only when [onToggleSaveLot] is supplied. */
    savedLotIds: Set<String> = emptySet(),
    onToggleSaveLot: ((Lot) -> Unit)? = null,
    /** Team QA 2026-10-26: the statuses the map's filter shows (`util/MapStatusFilter.kt`). Null = all. */
    visibleStatuses: Set<String>? = null
) {
    var lots by remember { mutableStateOf<List<Lot>>(emptyList()) }
    var selectedId by remember { mutableStateOf<String?>(null) }
    var loadError by remember { mutableStateOf<String?>(null) }
    var isLoading by remember { mutableStateOf(true) }

    var zoom by remember { mutableStateOf(1f) }
    var offset by remember { mutableStateOf(Offset.Zero) }

    DisposableEffect(Unit) {
        val registration = FirestoreRepository.listenLots(
            onUpdate = { next ->
                lots = next
                // Cleared in BOTH callbacks. A failed listener that only clears on success is a
                // spinner that never stops -- the Q25 shape, and web's LotMapView notes the same.
                isLoading = false
                loadError = null
            },
            onError = { error ->
                loadError = error.message ?: "Could not load the site plan."
                isLoading = false
            }
        )
        onDispose { registration.remove() }
    }

    val drawable = lots.filter { it.isRenderable }
    val unrenderable = lots.size - drawable.size
    val renderable = drawable.filter { visibleStatuses == null || isStatusShown(it.status.wire, visibleStatuses) }
    val selected = renderable.firstOrNull { it.id == selectedId }

    Column(modifier = modifier.fillMaxWidth()) {

        ListErrorBanner(message = loadError)

        Box(
            modifier = Modifier
                .fillMaxWidth()
                .aspectRatio(PLAN_ASPECT)
                // Was a raw `RoundedCornerShape(12.dp)`. This Box frames the Malolos Heights
                // subdivision plan itself -- the artefact the whole design direction is taken
                // from -- so rounding its corners contradicted the premise more directly than
                // anything else in the app. A plat sheet has square corners.
                .clip(RoundedCornerShape(PhilviewRadius.md))
                .background(MaterialTheme.colorScheme.surfaceVariant)
                .clipToBounds()
        ) {
            Box(
                modifier = Modifier
                    .fillMaxSize()
                    // Gestures live on the OUTER, untransformed box so a pan is measured in
                    // screen pixels regardless of the current zoom. The transform is applied to
                    // the inner content instead, which keeps tap coordinates in plan space.
                    .pointerInput(Unit) {
                        detectTransformGestures { _, pan, gestureZoom, _ ->
                            val newZoom = (zoom * gestureZoom).coerceIn(MIN_ZOOM, MAX_ZOOM)
                            val maxX = size.width * (newZoom - 1f) / 2f
                            val maxY = size.height * (newZoom - 1f) / 2f
                            val scaled = offset * (newZoom / zoom)
                            zoom = newZoom
                            offset = Offset(
                                x = (scaled.x + pan.x).coerceIn(-maxX, maxX),
                                y = (scaled.y + pan.y).coerceIn(-maxY, maxY)
                            )
                        }
                    }
                    .pointerInput(renderable, zoom, offset) {
                        detectTapGestures { tap ->
                            // Undo the visual transform to land back in plan space, then
                            // normalise to 0..1 so the SAME ray-cast web uses can run here.
                            val cx = size.width / 2f
                            val cy = size.height / 2f
                            val planX = (tap.x - cx - offset.x) / zoom + cx
                            val planY = (tap.y - cy - offset.y) / zoom + cy
                            val point = LotPoint(planX / size.width, planY / size.height)
                            // Last match wins: parcels are drawn in sorted order, so the one
                            // painted on top is the one a tap should select.
                            val hit = renderable.lastOrNull { isPointInPolygon(point, it.shape) }
                            selectedId = if (hit == null || hit.id == selectedId) null else hit.id
                        }
                    }
            ) {
                Box(
                    modifier = Modifier
                        .fillMaxSize()
                        .graphicsLayerZoom(zoom, offset)
                ) {
                    Image(
                        painter = painterResource(id = R.drawable.lot_plan),
                        contentDescription = "Malolos Heights Estate subdivision plan",
                        contentScale = ContentScale.FillBounds,
                        modifier = Modifier.fillMaxSize()
                    )

                    LotOverlay(
                        lots = renderable,
                        selectedId = selectedId,
                        zoom = zoom,
                        modifier = Modifier.fillMaxSize()
                    )
                }
            }

            if (isLoading && loadError == null) {
                Box(
                    modifier = Modifier
                        .fillMaxSize()
                        .background(MaterialTheme.colorScheme.surface.copy(alpha = 0.8f)),
                    contentAlignment = Alignment.Center
                ) {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        CircularProgressIndicator(modifier = Modifier.size(20.dp))
                        Spacer(modifier = Modifier.width(12.dp))
                        Text(text = "Loading lots...", style = MaterialTheme.typography.bodyMedium)
                    }
                }
            }
        }

        if (zoom > MIN_ZOOM) {
            TextButton(onClick = { zoom = MIN_ZOOM; offset = Offset.Zero }, shape = RectangleShape) {
                Text(text = "Reset zoom")
            }
        } else {
            Spacer(modifier = Modifier.height(4.dp))
        }

        LotLegend()

        // Counted and shown, never silently dropped -- the rule `planArReplay()`/B35 set for AR
        // and web's LotMapView repeats. A parcel missing from the plan with no explanation is
        // indistinguishable from a parcel that was never for sale.
        if (unrenderable > 0) {
            Text(
                text = if (unrenderable == 1) {
                    "1 lot could not be drawn (its outline is incomplete)."
                } else {
                    "$unrenderable lots could not be drawn (their outlines are incomplete)."
                },
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                modifier = Modifier.padding(horizontal = 4.dp, vertical = 6.dp)
            )
        }

        if (selected != null) {
            Spacer(modifier = Modifier.height(8.dp))
            LotDetailCard(
                lot = selected,
                onClose = { selectedId = null },
                onEnquire = onEnquire,
                isSaved = selected.id in savedLotIds,
                onToggleSave = onToggleSaveLot?.let { toggle -> { toggle(selected) } }
            )
        } else if (!isLoading && loadError == null && renderable.isNotEmpty()) {
            Text(
                text = "Tap a parcel for its area, rate and status. Pinch to zoom.",
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                modifier = Modifier.padding(horizontal = 4.dp, vertical = 6.dp)
            )
        }
    }
}

/** Zoom/pan as a graphics layer. Extracted so the gesture maths above reads in one screen. */
private fun Modifier.graphicsLayerZoom(zoom: Float, offset: Offset): Modifier =
    this.graphicsLayer(
        scaleX = zoom,
        scaleY = zoom,
        translationX = offset.x,
        translationY = offset.y
    )

/**
 * The polygons themselves.
 *
 * Stroke widths and label size are divided by [zoom] so they stay a constant *visual* thickness
 * as the plan is magnified — without that, a 6x zoom would draw a 6x-thick outline and swallow
 * the small parcels it exists to reveal.
 */
@Composable
private fun LotOverlay(
    lots: List<Lot>,
    selectedId: String?,
    zoom: Float,
    modifier: Modifier = Modifier
) {
    val density = LocalDensity.current
    val descriptions = remember(lots) { lots.joinToString(". ") { lotContentDescription(it) } }

    Canvas(
        modifier = modifier.semantics {
            contentDescription = if (lots.isEmpty()) {
                "Estate lots"
            } else {
                "Estate lots. $descriptions"
            }
        }
    ) {
        lots.forEach { lot ->
            val style = LOT_STYLES[lot.status] ?: LOT_STYLES.getValue(LotStatus.NotAvailable)
            val path = lot.shape.toPath(size.width, size.height)

            drawPath(path = path, color = style.fill)

            if (lot.status == LotStatus.Available) {
                drawAvailableHatch(path, zoom)
            }

            drawPath(
                path = path,
                color = style.stroke,
                style = Stroke(width = (if (lot.id == selectedId) 3.5f else 1.4f) / zoom)
            )

            val anchor = centroid(lot.shape)
            val labelPx = with(density) { (11.sp.toPx()) } / zoom
            drawIntoCanvasText(
                text = lot.number,
                x = anchor.x * size.width,
                y = anchor.y * size.height,
                sizePx = labelPx
            )
        }
    }
}

/** Build a closed Compose [Path] from the normalised shape at a given render size. */
private fun com.example.philview_mobile.model.LotShape.toPath(width: Float, height: Float): Path {
    val path = Path()
    points.forEachIndexed { index, point ->
        val x = point.x * width
        val y = point.y * height
        if (index == 0) path.moveTo(x, y) else path.lineTo(x, y)
    }
    path.close()
    return path
}

/**
 * Diagonal hatch inside an available parcel.
 *
 * **Not decoration.** The backlog's palette asks the reader to distinguish red from green, which
 * is the single most common colour-vision deficiency; the hatch is what carries "available"
 * when that distinction is unavailable, and it survives greyscale printing too. Web draws the
 * same thing with an SVG `<pattern>`.
 */
private fun DrawScope.drawAvailableHatch(path: Path, zoom: Float) {
    val spacing = 14f / zoom
    val strokeWidth = 1.6f / zoom
    clipPath(path) {
        val span = size.width + size.height
        var x = -size.height
        while (x < span) {
            drawLine(
                color = Color(0x8C14532D),
                start = Offset(x, 0f),
                end = Offset(x + size.height, size.height),
                strokeWidth = strokeWidth
            )
            x += spacing
        }
    }
}

/**
 * The lot number, centred on the parcel.
 *
 * Drawn straight onto the native canvas rather than through a `TextMeasurer` because it needs a
 * dark outline *behind* a white fill — two passes of the same glyphs — which is what keeps the
 * label readable over both a pale road lot and a saturated green parcel. Matches web's
 * `fill="#ffffff" stroke="#0f172a"`.
 */
private fun DrawScope.drawIntoCanvasText(text: String, x: Float, y: Float, sizePx: Float) {
    if (text.isBlank()) return
    drawContext.canvas.nativeCanvas.apply {
        val outline = android.graphics.Paint().apply {
            isAntiAlias = true
            textAlign = android.graphics.Paint.Align.CENTER
            textSize = sizePx
            color = Color(0xFF0F172A).toArgb()
            style = android.graphics.Paint.Style.STROKE
            strokeWidth = max(1f, sizePx * 0.18f)
            typeface = android.graphics.Typeface.DEFAULT_BOLD
        }
        val fill = android.graphics.Paint().apply {
            isAntiAlias = true
            textAlign = android.graphics.Paint.Align.CENTER
            textSize = sizePx
            color = android.graphics.Color.WHITE
            style = android.graphics.Paint.Style.FILL
            typeface = android.graphics.Typeface.DEFAULT_BOLD
        }
        // Centre vertically on the centroid rather than sitting the baseline on it.
        val baseline = y - (fill.descent() + fill.ascent()) / 2f
        drawText(text, x, baseline, outline)
        drawText(text, x, baseline, fill)
    }
}

/** Every swatch paired with its word — colour is a shortcut, never the message. */
@Composable
private fun LotLegend(modifier: Modifier = Modifier) {
    Row(
        modifier = modifier
            .fillMaxWidth()
            .padding(vertical = 8.dp),
        horizontalArrangement = Arrangement.spacedBy(14.dp)
    ) {
        LEGEND_ORDER.forEach { status ->
            val style = LOT_STYLES.getValue(status)
            Row(verticalAlignment = Alignment.CenterVertically) {
                // Square swatches, on the token. The direction calls for the status key to read
                // as a plan legend rather than a set of chips, and these sat on a raw 3.dp.
                Box(
                    modifier = Modifier
                        .size(13.dp)
                        .clip(RoundedCornerShape(PhilviewRadius.xs))
                        .background(style.fill)
                        .border(1.dp, style.stroke, RoundedCornerShape(PhilviewRadius.xs))
                )
                Spacer(modifier = Modifier.width(5.dp))
                Text(
                    text = status.label,
                    style = MaterialTheme.typography.labelSmall,
                    color = MaterialTheme.colorScheme.onSurface
                )
            }
        }
    }
}

/**
 * Details for the selected parcel.
 *
 * **Enquire is offered only for an available lot.** The thesis forbids online payments, so enquiry
 * is the action a customer can take — and offering it on a sold parcel would promise something the
 * business cannot deliver. Same rule as web's `LotDetailPanel`.
 */
// Promoted from file-private to `internal` so the georeferenced map in PropertiesScreen shows
// the SAME card for a tapped parcel. A second lot card would drift on wording, on the rate
// fallback and on the enquire rule, and the enquire rule is a thesis-scope constraint rather
// than a UI preference.
@Composable
internal fun LotDetailCard(
    lot: Lot,
    /** Null on the Saved screen, where the card is a list row and has nothing to close. */
    onClose: (() -> Unit)?,
    onEnquire: ((Lot) -> Unit)?,
    modifier: Modifier = Modifier,
    /**
     * The house design offered on this parcel, resolved by the CALLER from [Lot.propertyId].
     *
     * Resolved by the caller rather than fetched here because the map already holds the property
     * list, and a card that fetched per selection would issue a read every time a buyer taps a
     * different parcel. Null means no link, or a caller with no list -- both render as nothing,
     * never as an error.
     *
     * `lot.propertyId` is written ONLY by web's /api/approve-pending, after a property listing is
     * actually approved. So a design shown here means a real, approved property exists on that
     * parcel -- never a pending submission.
     */
    linkedPropertyName: String? = null,
    /** Saved state (web Q87 L12). The heart renders only when [onToggleSave] is present. */
    isSaved: Boolean = false,
    onToggleSave: (() -> Unit)? = null
) {
    val total = lotTotalPrice(lot)
    val rate = lot.pricePerSqm ?: ESTATE_DEFAULT_PRICE_PER_SQM

    Card(
        modifier = modifier
            .fillMaxWidth()
            .semantics { contentDescription = lotContentDescription(lot) },
        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface)
    ) {
        Column(modifier = Modifier.padding(16.dp)) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.Top
            ) {
                Column(modifier = Modifier.weight(1f)) {
                    Text(
                        text = lotLabel(lot),
                        style = MaterialTheme.typography.titleMedium,
                        fontWeight = FontWeight.SemiBold
                    )
                    Text(
                        text = "Malolos Heights Estate, Malolos, Bulacan",
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant
                    )
                }
                if (onToggleSave != null) {
                    // The same control as a listing card's heart (PropertyCard): the ICON changes
                    // with the state, not only its tint.
                    IconButton(onClick = onToggleSave) {
                        Icon(
                            imageVector = if (isSaved) Icons.Filled.Favorite else Icons.Outlined.FavoriteBorder,
                            contentDescription = if (isSaved) {
                                "Remove ${lotLabel(lot)} from your saved lots"
                            } else {
                                "Save ${lotLabel(lot)} to your saved lots"
                            },
                            tint = if (isSaved) MaterialTheme.colorScheme.error else MaterialTheme.colorScheme.onSurface
                        )
                    }
                }
                if (onClose != null) {
                    TextButton(onClick = onClose, shape = RectangleShape) { Text(text = "Close") }
                }
            }

            Spacer(modifier = Modifier.height(10.dp))

            LotDetailRow(label = "Status", value = lot.label)
            // One buyer per house: a parcel that is not available shows its status only.
            if (lot.status != LotStatus.Available) {
                Spacer(modifier = Modifier.height(10.dp))
                Text(text = TAKEN_LISTING_NOTICE, style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
                return@Column
            }
            if (!linkedPropertyName.isNullOrBlank()) {
                LotDetailRow(label = "House design", value = linkedPropertyName)
            }
            LotDetailRow(label = "Lot area", value = formatLotArea(lot.areaSqm))
            LotDetailRow(label = "Rate", value = "${formatCurrency(rate)} / sqm")
            LotDetailRow(
                label = "Indicative total",
                // Indicative, and said so. Philip must never fabricate prices and neither may a
                // panel: this is area x rate, not a quotation, and the wording has to carry that.
                value = if (total == null) "—" else formatCurrency(total)
            )

            // Enquire is offered ONLY for an available lot, and only when a caller supplies the
            // handler. Offering it on a sold parcel would promise something the business cannot
            // deliver, and the thesis forbids online payments, so enquiry is the only action a
            // customer could take here in the first place.
            if (lot.status == LotStatus.Available && onEnquire != null) {
                Spacer(modifier = Modifier.height(12.dp))
                OutlinedButton(onClick = { onEnquire(lot) }, shape = RectangleShape) {
                    Text(text = "Inquire about this lot")
                }
            }
        }
    }
}

@Composable
private fun LotDetailRow(label: String, value: String) {
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .padding(vertical = 3.dp),
        horizontalArrangement = Arrangement.SpaceBetween
    ) {
        Text(
            text = label,
            style = MaterialTheme.typography.bodySmall,
            color = MaterialTheme.colorScheme.onSurfaceVariant
        )
        Text(
            text = value,
            style = MaterialTheme.typography.bodyMedium,
            fontWeight = FontWeight.Medium
        )
    }
}
