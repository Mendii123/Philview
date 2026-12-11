package com.example.philview_mobile.ui.components

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.luminance
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import com.example.philview_mobile.ui.theme.Neutral10
import com.example.philview_mobile.ui.theme.PhilviewElevation
import com.example.philview_mobile.ui.theme.PhilviewRadius
import com.example.philview_mobile.ui.theme.PhilviewRule

/**
 * Picks a foreground that is actually readable on [background].
 *
 * `StatusBadge` used to hard-code white text, which meant a gold "Pending"
 * badge sat at roughly 1.7:1 and a light-grey "Sold" badge at about 1.1:1 —
 * white on `#D9D9D9`, effectively invisible. Deriving the foreground fixes
 * every badge at once rather than per call site.
 */
private fun readableOn(background: Color): Color =
    if (background.luminance() > 0.45f) Neutral10 else Color.White

/**
 * Rules, not blur — and B44 goes from *handled* to *unreachable* (2026-09-14).
 *
 * The survey direction separates surfaces with hairline rules rather than drop
 * shadows, so every `PhilviewCard` now draws a 1px outline and sits at zero
 * elevation. This is the Android half of web's shadow-scale edit, where all
 * seven Tailwind shadow steps were redefined as a 1px ring; both platforms had
 * the same problem and it had to move on both at once or they would diverge.
 *
 * **WHAT B44 WAS, because deleting the guard without the reasoning would invite
 * it straight back.** An elevated `Card` draws its shadow *behind* the
 * container. Opaque, only the edges show — the intent. Translucent, the whole
 * shadow silhouette shows **through** the surface, so an intended pale tint
 * rendered as a muddy grey slab with a lighter box inside it. Worse the lower
 * the alpha, and light-mode only — against a dark background the shadow is
 * invisible, which is how it survived the redesign's dark-mode pass. It hit the
 * unread-notification highlight, both staff-note blocks, the FAQ chips and help
 * card, and the AR/Image Search overlays.
 *
 * `elevationFor()` fixed that by deriving elevation from `backgroundColor.alpha`
 * — zero for translucent, `level1` for opaque. **That branch is gone because it
 * no longer has two answers: every card is at `level0` now.** A translucent card
 * cannot show a shadow through itself when nothing casts one, so the bug class
 * is eliminated rather than avoided. The `elevation` parameter is kept so a
 * caller can still opt in deliberately — and if one ever does, on a translucent
 * background, B44 is exactly what it will look like.
 *
 * **Separation now comes from the outline**, which is why it is added in the
 * same edit and not after: an opaque card that loses `level1` and gains nothing
 * has no edge at all against `surface`, and would read as broken rather than as
 * flat. `outlineVariant` is the Material role for exactly this — a divider-weight
 * line — rather than `outline`, which is button-border weight and would fight
 * the content at card scale.
 */
@Composable
fun PhilviewCard(
    modifier: Modifier = Modifier,
    backgroundColor: Color = MaterialTheme.colorScheme.surface,
    // Zero by default now, for the reason above. A caller passing an explicit
    // value still wins -- see the B44 note before passing one on a translucent
    // background.
    elevation: Dp = PhilviewElevation.level0,
    content: @Composable ColumnScope.() -> Unit
) {
    Card(
        modifier = modifier,
        shape = RoundedCornerShape(PhilviewRadius.md),
        colors = CardDefaults.cardColors(containerColor = backgroundColor),
        border = BorderStroke(PhilviewRule.width, MaterialTheme.colorScheme.outlineVariant),
        elevation = CardDefaults.cardElevation(defaultElevation = elevation)
    ) {
        Column(content = content)
    }
}

/**
 * A status mark: a solid square swatch in the status hue, then the label in plain surface ink.
 *
 * ## What this replaced, and why
 *
 * It used to be a FILLED badge -- a `Surface` tinted with the status colour and a `readableOn()`
 * foreground derived from it. That was never the shadcn tinted pill web had (a pale wash under a
 * matching outline), so nothing here was wrong. But on 2026-09-15 web moved its own status badge
 * to a swatch, and a filled chip on the phone against a swatch on the web is **a second legend for
 * one fact** -- exactly what Q54 argued against when it unified four palettes.
 *
 * The swatch is also what the site plan already draws: `SitePlanView` keys parcels with a filled
 * square and a legend. Badge and legend are now the same mark on both platforms.
 *
 * ## The consequence worth knowing
 *
 * The filled badge is why `StatusColors.kt` picked DARK tones -- `Green40` at `#1B7C33` rather
 * than the `#16A34A` the site plan uses -- because a white label had to stay legible on top of
 * them. **A swatch carries no text**, so that constraint is gone, and `propertyStatusColor` has
 * converged on the site plan's (and web's) brighter values. The other vocabularies have not, and
 * deliberately: the constraint has lapsed for them too, but they have no web counterpart to
 * converge on, so new values would be invention rather than reconciliation.
 *
 * `readableOn()` consequently has no caller from here any more. It is kept because it is a general
 * contrast helper, not a badge detail.
 *
 * The label is always rendered, so the swatch is redundant encoding and carries no content
 * description: status must never depend on hue alone.
 */
@Composable
fun StatusBadge(
    text: String,
    hue: Color,
    modifier: Modifier = Modifier
) {
    Row(
        modifier = modifier,
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(6.dp)
    ) {
        Box(
            modifier = Modifier
                .size(10.dp)
                .background(hue)
        )
        Text(
            text = text,
            style = MaterialTheme.typography.labelSmall,
            color = MaterialTheme.colorScheme.onSurface
        )
    }
}
