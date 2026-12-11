package com.example.philview_mobile.ui.components

import androidx.compose.foundation.Image
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.luminance
import androidx.compose.ui.res.painterResource
import com.example.philview_mobile.R

/**
 * The Philview lockup, in whichever ink is legible on [onBackground].
 *
 * The shipped asset had a white background baked in, so it rendered as a white
 * slab on the navy app bar. Deleting that white is only half the fix: the
 * wordmark ink is `(24,72,120)` and the light-theme app bar is `(46,93,159)`,
 * which is **1.42:1** — the mark would have been invisible rather than boxed.
 * So there are two assets, both with a real alpha channel:
 *
 * + `philview_logo` — the original navy wordmark, for light surfaces (9.39:1)
 * + `philview_logo_light` — the reverse lockup, wordmark in white, for dark
 *   and brand-coloured surfaces (6.60:1). Only the wordmark is recoloured; the
 *   tile, its swoosh and the gold star keep their brand colours, which read
 *   fine on navy.
 *
 * Picking by luminance rather than by theme is deliberate. Three different
 * surfaces host this mark and they do not move together: the Dashboard sits on
 * `appBar` (dark in **both** themes), Auth and the Philip header sit on
 * `primary` (dark in light theme, a *light* accent in dark theme), and the
 * Profile footer sits on `background` (light in light theme, dark in dark).
 * A `if (isDark)` switch would be wrong on two of the three. Same derivation
 * idea as `readableOn` and `elevationFor` in `PhilviewCards.kt`.
 */
@Composable
fun PhilviewLogo(
    onBackground: Color,
    modifier: Modifier = Modifier,
    contentDescription: String? = "Philview logo"
) {
    val resId = if (onBackground.luminance() > 0.45f) {
        R.drawable.philview_logo
    } else {
        R.drawable.philview_logo_light
    }
    Image(
        painter = painterResource(id = resId),
        contentDescription = contentDescription,
        modifier = modifier
    )
}
