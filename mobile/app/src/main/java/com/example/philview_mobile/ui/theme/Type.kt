package com.example.philview_mobile.ui.theme

import androidx.compose.material3.Typography
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.Font
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.sp
import com.example.philview_mobile.R

/**
 * IBM Plex, three cuts, bundled in `res/font/` (2026-09-14).
 *
 * **Bundled `.ttf` rather than Google downloadable fonts, and the reason is a
 * failure mode rather than a preference.** Downloadable fonts need Play Services
 * and a certificate config, and when the provider is unavailable Compose falls
 * back to the default face **silently** — the app renders in Roboto, nothing
 * errors, and it looks exactly like the change was never made. That is the same
 * "failure wearing a success costume" shape that cost this project a full day on
 * the web side, where `var(--font-mono)` resolved to nothing and every figure
 * rendered in the wrong face with a green test suite. Buyers also use this app
 * on site at Malolos Heights, where connectivity is not a given. Eight files,
 * ~1.5 MB, no dependency, no network: the right trade.
 *
 * Licence: SIL Open Font License 1.1, copy at `licenses/LICENSE-IBM-Plex.txt`.
 * It lives outside `res/font/` because that directory accepts only font
 * resources and XML — a stray `.txt` there fails the resource compiler.
 *
 * **Only the weights actually referenced below are bundled**, so adding a
 * `FontWeight` to a style means adding its file too, or Compose synthesises the
 * weight by smearing the nearest one and the result looks subtly wrong rather
 * than obviously missing.
 */
private val PlexSans = FontFamily(
    Font(R.font.ibm_plex_sans_regular, FontWeight.Normal),
    Font(R.font.ibm_plex_sans_medium, FontWeight.Medium),
    Font(R.font.ibm_plex_sans_semibold, FontWeight.SemiBold),
)

/**
 * The display cut, for the largest headings only — mirroring web, where
 * `font-display` is Plex Sans **Condensed** and has 29 call sites, all of them
 * page and section headings. Checked before assuming: `--font-display` is not
 * another `--font-mono`; it really renders.
 */
private val PlexCondensed = FontFamily(
    Font(R.font.ibm_plex_sans_condensed_semibold, FontWeight.SemiBold),
    Font(R.font.ibm_plex_sans_condensed_bold, FontWeight.Bold),
)

/**
 * **The load-bearing cut.** Malolos Heights is sold by block, lot, area and peso
 * rate, and Plex Mono is tabular, so columns of those figures line up the way
 * they do on an actual subdivision plan — which is the whole premise of the
 * survey-drawing direction and the reason this superfamily was chosen at all.
 *
 * Web applies it through a `figure` utility; here it is a public `FontFamily` so
 * a screen can put it on the figures it draws. `BalanceScreen` already sets
 * `fontFeatureSettings = "tnum"` on its amount style and was, until now, asking
 * Roboto for tabular figures it does not really have.
 */
val PhilviewMonoFamily = FontFamily(
    Font(R.font.ibm_plex_mono_regular, FontWeight.Normal),
    Font(R.font.ibm_plex_mono_medium, FontWeight.Medium),
    Font(R.font.ibm_plex_mono_semibold, FontWeight.SemiBold),
)

/**
 * The Philview type scale.
 *
 * **All fifteen Material 3 styles are defined here on purpose.** The previous
 * version set eight, so every `displayLarge`, `headlineMedium`, `bodySmall` and
 * so on fell through to Material's stock scale — which has different sizes,
 * different weights and, crucially, different letter-spacing. The app was
 * rendering two type systems at once and it read as sloppy without being
 * obviously broken.
 *
 * If a style is unused today, it is still defined, because the moment somebody
 * uses it the fallback reappears.
 *
 * ## The faces, as of 2026-09-14 — Roboto is gone
 *
 * This used to be Roboto (`FontFamily.Default`) throughout, with a note saying
 * the web app paired Space Grotesk with Fraunces and matching it was a worthwhile
 * later change. That note was doubly wrong by the time it was read: web had
 * already moved to IBM Plex, and "later" had become the next increment.
 *
 * **Every one of the fifteen styles now names a family explicitly**, and the
 * split mirrors web's rather than inventing a phone variant:
 *
 * | styles | family | web counterpart |
 * |---|---|---|
 * | `display*`, `headline*` | [PlexCondensed] | `font-display` (29 call sites) |
 * | `title*`, `body*`, `label*` | [PlexSans] | `font-sans`, i.e. `body` |
 * | figures, per surface | [PhilviewMonoFamily] | the `figure` utility |
 *
 * **Not one `FontFamily.Default` is left, and that is the invariant worth
 * keeping.** An unset family falls through to Roboto, and the result is an app
 * rendering two type systems at once — which is exactly the bug the fifteen-style
 * rewrite above was written to fix, one level down. If you add a style, name its
 * family.
 *
 * **The mono cut is the load-bearing one, not the body face.** Malolos Heights is
 * sold by block, lot, area and peso rate, and Plex Mono is tabular, so columns of
 * those figures line up the way they do on an actual subdivision plan. It is a
 * per-surface family rather than a scale entry because "figure" is a role a
 * particular `Text` plays, not a size step — the same reason web made it a
 * utility and not a token.
 *
 * Tighter negative tracking on the large sizes and slightly open tracking on the
 * small ones was tuned for a system font; **the sizes and tracking are otherwise
 * deliberately unchanged in this commit**, so any visual difference is the
 * typeface and nothing else. Plex is narrower than Roboto at the same size, so
 * re-tuning is a separate, judgeable pass.
 */
val Typography = Typography(
    displayLarge = TextStyle(
        fontFamily = PlexCondensed,
        fontWeight = FontWeight.Bold,
        fontSize = 40.sp,
        lineHeight = 48.sp,
        letterSpacing = (-0.5).sp
    ),
    displayMedium = TextStyle(
        fontFamily = PlexCondensed,
        fontWeight = FontWeight.Bold,
        fontSize = 34.sp,
        lineHeight = 42.sp,
        letterSpacing = (-0.4).sp
    ),
    displaySmall = TextStyle(
        fontFamily = PlexCondensed,
        fontWeight = FontWeight.Bold,
        fontSize = 30.sp,
        lineHeight = 38.sp,
        letterSpacing = (-0.3).sp
    ),

    headlineLarge = TextStyle(
        fontFamily = PlexCondensed,
        fontWeight = FontWeight.SemiBold,
        fontSize = 26.sp,
        lineHeight = 34.sp,
        letterSpacing = (-0.2).sp
    ),
    headlineMedium = TextStyle(
        fontFamily = PlexCondensed,
        fontWeight = FontWeight.SemiBold,
        fontSize = 22.sp,
        lineHeight = 30.sp,
        letterSpacing = (-0.1).sp
    ),
    headlineSmall = TextStyle(
        fontFamily = PlexCondensed,
        fontWeight = FontWeight.SemiBold,
        fontSize = 20.sp,
        lineHeight = 28.sp
    ),

    // Screen titles and card headings. titleLarge keeps its 24sp so existing
    // app bars do not jump, but gains SemiBold and a tighter line height —
    // 36sp leading on a 24sp title was loose enough to break the hierarchy.
    titleLarge = TextStyle(
        fontFamily = PlexSans,
        fontWeight = FontWeight.SemiBold,
        fontSize = 24.sp,
        lineHeight = 32.sp,
        letterSpacing = (-0.2).sp
    ),
    titleMedium = TextStyle(
        fontFamily = PlexSans,
        fontWeight = FontWeight.SemiBold,
        fontSize = 18.sp,
        lineHeight = 26.sp,
        letterSpacing = 0.sp
    ),
    titleSmall = TextStyle(
        fontFamily = PlexSans,
        fontWeight = FontWeight.SemiBold,
        fontSize = 16.sp,
        lineHeight = 22.sp,
        letterSpacing = 0.1.sp
    ),

    bodyLarge = TextStyle(
        fontFamily = PlexSans,
        fontWeight = FontWeight.Normal,
        fontSize = 16.sp,
        lineHeight = 24.sp,
        letterSpacing = 0.15.sp
    ),
    bodyMedium = TextStyle(
        fontFamily = PlexSans,
        fontWeight = FontWeight.Normal,
        fontSize = 14.sp,
        lineHeight = 21.sp,
        letterSpacing = 0.2.sp
    ),
    bodySmall = TextStyle(
        fontFamily = PlexSans,
        fontWeight = FontWeight.Normal,
        fontSize = 12.sp,
        lineHeight = 18.sp,
        letterSpacing = 0.3.sp
    ),

    labelLarge = TextStyle(
        fontFamily = PlexSans,
        fontWeight = FontWeight.SemiBold,
        fontSize = 15.sp,
        lineHeight = 20.sp,
        letterSpacing = 0.1.sp
    ),
    labelMedium = TextStyle(
        fontFamily = PlexSans,
        fontWeight = FontWeight.Medium,
        fontSize = 12.sp,
        lineHeight = 16.sp,
        letterSpacing = 0.4.sp
    ),
    // Bottom-nav labels and badge text. Medium rather than Normal so a 11sp
    // label still holds up against a coloured background.
    labelSmall = TextStyle(
        fontFamily = PlexSans,
        fontWeight = FontWeight.Medium,
        fontSize = 11.sp,
        lineHeight = 16.sp,
        letterSpacing = 0.5.sp
    )
)

/**
 * Turns any text style into a **figure**: the mono cut, with tabular digits.
 *
 * The Android counterpart of web's `figure` utility, and it exists for exactly the same reason
 * that one does — ONE LEVER. Before this, five sites in `BalanceScreen` each hand-wrote
 * `fontFamily = PhilviewMonoFamily, fontFeatureSettings = "tnum"`, which is two things to get
 * right per site and a full sweep for any later correction. Web learned this the expensive way:
 * `--font-mono` was defined and had zero authored callers for a day while every figure on the
 * site rendered in the proportional face, and vitest, tsc and eslint were all green throughout.
 *
 * **`tnum` is the half that actually aligns a column** — it forces every digit to one advance
 * width, so 1 and 8 occupy the same space and a column of peso totals lines up without a table
 * layout. Plex Mono is monospaced anyway, so it is belt-and-braces there; it is kept in the helper
 * because it also does real work on any surface that inherits a proportional face.
 *
 * Use it for anything a customer COMPARES against another number — a peso amount, an area, a
 * block or lot number, a date. Not for prose that happens to contain a digit.
 *
 * ```kotlin
 * Text(text = formatCurrency(property.price), style = MaterialTheme.typography.titleMedium.figure())
 * ```
 */
fun TextStyle.figure(): TextStyle = copy(
    fontFamily = PhilviewMonoFamily,
    fontFeatureSettings = "tnum"
)
