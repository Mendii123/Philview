package com.example.philview_mobile.ui.theme

import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color

/**
 * Both schemes define the **complete** Material 3 role set on purpose.
 *
 * Previously only about 14 of ~30 roles were set, so every unset role — all the
 * `*Container`s, the `surfaceContainer*` levels, `outlineVariant`, `scrim`,
 * `inverse*` — silently fell back to Material's stock baseline palette. Any
 * component reaching for one of those (Badge, assist chips, tonal buttons,
 * bottom sheets) rendered stock purple in an otherwise navy-and-gold app.
 *
 * If a role is added to Material 3 in a future version, set it here rather than
 * letting it default.
 */
private val LightColorScheme = lightColorScheme(
    primary = Blue40,
    onPrimary = Neutral99,
    primaryContainer = Blue90,
    onPrimaryContainer = Blue20,
    inversePrimary = Blue70,

    // Gold is a foreground here, so it has to be a dark tone. The brand gold
    // lives on as `secondaryContainer` where it is a fill, not text.
    secondary = Gold40,
    onSecondary = Neutral99,
    secondaryContainer = Gold90,
    onSecondaryContainer = Gold20,

    tertiary = Amber50,
    onTertiary = Neutral99,
    tertiaryContainer = Amber90,
    onTertiaryContainer = Amber20,

    error = Red40,
    onError = Neutral99,
    errorContainer = Red90,
    onErrorContainer = Red20,

    background = Neutral97,
    onBackground = PhilviewNavy,
    surface = Neutral99,
    onSurface = PhilviewNavy,
    surfaceVariant = Neutral90,
    onSurfaceVariant = Neutral50,
    surfaceTint = Blue40,
    // Q35: both were unset in both schemes, against this file's own "define the complete role
    // set" rule. No consumer today, which is exactly why it was worth closing now — an unset
    // role does not fail, it silently renders Material's stock purple-tinted baseline inside a
    // navy-and-gold app, and it is found by whoever first uses the component that reads it.
    // They bracket the surface ramp: brightest and dimmest plane in each scheme.
    surfaceBright = Neutral99,
    surfaceDim = Neutral90,

    // Elevation by surface tone rather than by shadow — the institutional look
    // depends on flat, crisply separated planes.
    surfaceContainerLowest = Neutral99,
    surfaceContainerLow = Neutral97,
    surfaceContainer = Neutral95,
    surfaceContainerHigh = Color(0xFFEBEFF6),
    surfaceContainerHighest = Neutral90,

    inverseSurface = Neutral30,
    inverseOnSurface = Neutral95,

    outline = Neutral60,
    outlineVariant = Neutral80,
    scrim = Color(0xFF000000)
)

private val DarkColorScheme = darkColorScheme(
    primary = Blue70,
    onPrimary = Blue20,
    primaryContainer = Blue30,
    onPrimaryContainer = Blue90,
    inversePrimary = Blue40,

    secondary = Gold70,
    onSecondary = Gold20,
    secondaryContainer = Gold30,
    onSecondaryContainer = Gold90,

    tertiary = Amber80,
    onTertiary = Amber30,
    tertiaryContainer = Amber40,
    onTertiaryContainer = Amber90,

    error = Red80,
    onError = Red20,
    errorContainer = Red30,
    onErrorContainer = Red90,

    background = Neutral10,
    onBackground = Neutral90,
    surface = Neutral15,
    onSurface = Neutral90,
    surfaceVariant = Neutral40,
    onSurfaceVariant = Neutral80,
    surfaceTint = Blue70,
    // Q35, dark half. The ramp inverts: the brightest plane is the top of the container scale.
    surfaceBright = Neutral30,
    surfaceDim = Neutral05,

    surfaceContainerLowest = Neutral05,
    surfaceContainerLow = Neutral15,
    surfaceContainer = Neutral20,
    surfaceContainerHigh = Neutral25,
    surfaceContainerHighest = Neutral30,

    inverseSurface = Neutral90,
    inverseOnSurface = Neutral30,

    outline = Neutral70,
    outlineVariant = Neutral40,
    scrim = Color(0xFF000000)
)

/**
 * Success has no Material 3 role, so it is exposed separately rather than
 * smuggled in as `tertiary` — which is how `error` and `tertiary` collided in
 * the first place. `util/StatusColors.kt` is the only place that should need it.
 */
data class PhilviewStatusPalette(
    val success: Color,
    val onSuccess: Color,
    val successContainer: Color,
    val onSuccessContainer: Color,
    /**
     * App-bar and header chrome.
     *
     * Deliberately **not** `primary`. In a Material 3 dark scheme `primary` is a
     * light tone intended for accents and small fills, so painting a whole top
     * bar with it produces a pale blue header floating above a near-black app —
     * which is exactly what happened when this was first mapped to `primary`
     * and only showed up on device.
     *
     * Light keeps the brand blue, because that header is the app's identity.
     * Dark uses a raised neutral surface, which is the M3 convention.
     */
    val appBar: Color,
    val onAppBar: Color
)

val LightStatusPalette = PhilviewStatusPalette(
    success = Green40,
    onSuccess = Neutral99,
    successContainer = Green90,
    onSuccessContainer = Green20,
    appBar = Blue40,
    onAppBar = Neutral99
)

val DarkStatusPalette = PhilviewStatusPalette(
    success = Green80,
    onSuccess = Green20,
    successContainer = Green30,
    onSuccessContainer = Green90,
    appBar = Neutral20,
    onAppBar = Neutral90
)

private val LocalPhilviewStatusPalette = staticCompositionLocalOf { LightStatusPalette }

/**
 * Theme-aware status colours, alongside `MaterialTheme.colorScheme`.
 *
 * Use `PhilviewStatus.success` where a screen means "this went well" — a
 * credited payment, a delivered document. Reaching for `tertiary` or a raw
 * `PhilviewGreen` instead is how the palette drifted in the first place.
 */
object PhilviewStatus {
    val colors: PhilviewStatusPalette
        @Composable get() = LocalPhilviewStatusPalette.current
}

/**
 * Light is the default. Property photography is the app's main content and the
 * old dark navy background fought it; dark remains a first-class opt-in via the
 * toggle in Profile, persisted through `AppPreferences`.
 *
 * `darkTheme` is passed in by `MainActivity` from that stored preference, so it
 * is a real user choice rather than a system follow. The `isSystemInDarkTheme()`
 * default only applies to previews and any caller that omits the argument.
 */
@Composable
fun PhilViewMobileTheme(
    darkTheme: Boolean = isSystemInDarkTheme(),
    content: @Composable () -> Unit
) {
    val colorScheme = if (darkTheme) DarkColorScheme else LightColorScheme
    val statusPalette = if (darkTheme) DarkStatusPalette else LightStatusPalette

    CompositionLocalProvider(LocalPhilviewStatusPalette provides statusPalette) {
        MaterialTheme(
            colorScheme = colorScheme,
            typography = Typography,
            shapes = PhilviewShapes
        ) {
            Surface(
                modifier = Modifier.fillMaxSize(),
                color = MaterialTheme.colorScheme.background
            ) {
                content()
            }
        }
    }
}
