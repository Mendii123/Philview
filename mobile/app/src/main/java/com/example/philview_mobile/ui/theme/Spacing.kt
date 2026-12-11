package com.example.philview_mobile.ui.theme

import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Shapes
import androidx.compose.ui.unit.dp

object PhilviewSpacing {
    val xs = 4.dp
    val sm = 8.dp
    val md = 12.dp
    val lg = 16.dp
    val xl = 24.dp
    val xxl = 32.dp
    val section = 20.dp
}

object AvatarSize {
    val sm = 36.dp
    val md = 48.dp
    val lg = 72.dp
}

/**
 * Corner radii.
 *
 * There was no radius token before, so every card, button, chip and dialog
 * picked its own number and the app had at least four different corner
 * treatments visible at once. Radius consistency is most of what separates a
 * "crisp" interface from a busy one.
 *
 * ## Square, as of 2026-09-14 — the survey-drawing direction
 *
 * All five rectangle radii are now `0.dp`. This is the Android half of web's
 * commit `348e8e0`, and it is deliberately the same *shape* of change: edit the
 * tokens, touch no component. Web squared ~180 sites by moving two CSS custom
 * properties; this moves five values and reaches 24 direct call sites across
 * ten files **plus every Material component in the app**, because
 * `PhilviewShapes` below is wired into `MaterialTheme.shapes` — Card, Button,
 * Menu, AlertDialog, Chip and friends all inherit from here.
 *
 * The reason is not taste. The design identity is taken from the Malolos
 * Heights subdivision plan PMDI already owns: a plat has edges, not cards.
 * Rounded surfaces were the loudest remaining default-component tell on both
 * platforms, and Android has to carry the same vocabulary as web rather than a
 * phone-flavoured variant of it — only hit targets differ (44dp floor).
 *
 * **The five steps are kept rather than collapsed into one `square` value.**
 * They still encode a hierarchy (a chip is not a dialog), every call site reads
 * exactly as it did before, and if the direction is ever softened it is again a
 * five-value edit rather than an archaeology exercise across ten files.
 *
 * All control and avatar containers are square, including chips and badges
 * (Bench, 2026-11-03). Map geometry and illustration glyphs keep their own shapes.
 */
object PhilviewRadius {
    val xs = 0.dp
    val sm = 0.dp
    val md = 0.dp
    val lg = 0.dp
    val xl = 0.dp
    val pill = 0.dp
}

/**
 * Wired into `MaterialTheme.shapes`, so any Material component that does not
 * override its shape picks these up automatically — Card, Button, Menu,
 * AlertDialog, Chip and friends.
 */
val PhilviewShapes = Shapes(
    extraSmall = RoundedCornerShape(PhilviewRadius.xs),
    small = RoundedCornerShape(PhilviewRadius.sm),
    medium = RoundedCornerShape(PhilviewRadius.md),
    large = RoundedCornerShape(PhilviewRadius.lg),
    extraLarge = RoundedCornerShape(PhilviewRadius.xl)
)

/**
 * Elevation steps.
 *
 * Kept deliberately low from the start: the institutional look leans on surface
 * tone and outlines for separation rather than drop shadows, and heavy elevation
 * on a light theme reads as consumer-app rather than considered.
 *
 * ## Zero, as of 2026-09-14 — rules, not blur
 *
 * That sentence above was already the argument; the survey direction just
 * finishes it. **All four steps are now `0.dp`.** Separation comes from a 1px
 * rule, everywhere, with no blur anywhere — a plat separates things with lines.
 * Web made the matching edit in the same pass, redefining all seven Tailwind
 * shadow steps as a 1px ring; this had to move on both platforms together or
 * they would have drifted apart on the most visible property in the app.
 *
 * **Zeroing this is only half the change, and shipping it alone would look like
 * a bug rather than a direction.** A card that loses its shadow and gains
 * nothing has no edge at all against `surface`. So `PhilviewCard` grew a
 * `BorderStroke` in the same commit, and the four hand-rolled `Card(...)` call
 * sites that bypass it were given the same outline. **If you add a new surface
 * that used to want elevation, give it an outline instead — not a shadow.**
 *
 * **The four steps are kept rather than collapsed to a single `none`**, the same
 * reasoning as [PhilviewRadius]: every call site reads exactly as before, the
 * names still record which surfaces were considered to sit above which, and
 * softening the direction later is a four-value edit rather than archaeology.
 *
 * Note this governs **drop shadows only**. Material's `tonalElevation` tints a
 * surface's colour and casts nothing, so the `tonalElevation` call sites were
 * deliberately left alone — surface tone was always part of the strategy here.
 */
object PhilviewElevation {
    val level0 = 0.dp
    val level1 = 0.dp
    val level2 = 0.dp
    val level3 = 0.dp
}

/**
 * The width of a rule -- every border in the app, one number.
 *
 * ## Why this exists at all
 *
 * [PhilviewElevation] zeroed the drop shadows and replaced them with outlines, which made the
 * BORDER the load-bearing element of the whole survey direction. It was then written as a literal
 * `1.dp` at **seven** hand-rolled call sites with nothing tying them together -- so "make the rules
 * heavier" was a seven-file edit that a single missed site would break silently, and the miss would
 * read as a rendering fault rather than as a typo.
 *
 * Web hit exactly this and solved it the same way, with a `--rule-width` custom property that drives
 * both its borders and its shadow rings. **This is the Kotlin half of that token.** No build-time
 * link between the two, as ever -- the tests on each side are the link.
 *
 * ## Why 2.dp and not 1.dp
 *
 * Bench's call, 2026-09-15: the drawing wants a heavier line. **On web this was a real constraint
 * and not a preference** -- Chrome FLOORS a used `border-width` to whole device pixels, so every
 * value from 0.5px to 1.9px computes to exactly 1px and the canvas's own 1.5px was byte-identical
 * to doing nothing. 2 was the nearest value that renders at both 1x and 2x.
 *
 * **That constraint does not exist here** -- `dp` is density-independent and Compose scales it, so
 * 1.5.dp would have rendered fine on Android. **The two platforms are on 2 because the DESIGN says
 * 2, not because of the browser.** Do not "fix" this back to 1.5 on the grounds that Android can
 * take it: it would put the two platforms on visibly different line weights for the same drawing.
 *
 * There is no shadow-ring half to keep in step here the way web has, because elevation is already
 * `0.dp` everywhere -- on Android a border is the only rule there is.
 */
object PhilviewRule {
    /** Every `BorderStroke` in the app. Mirrors web's `--rule-width`. */
    val width = 2.dp
}
