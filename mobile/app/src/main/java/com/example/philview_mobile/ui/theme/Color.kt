package com.example.philview_mobile.ui.theme

import androidx.compose.ui.graphics.Color

// ---------------------------------------------------------------------------
// Brand constants (original names, unchanged values)
//
// Kept because 14 files still reference them directly. Screens migrate to the
// MaterialTheme.colorScheme roles below in the Phase 4 consistency pass; until
// then these must keep resolving or the app stops compiling.
//
// Prefer a colorScheme role over these in any new code. A literal brand colour
// cannot respond to light/dark, which is how the app ended up with hardcoded
// navy text that disappears against a dark surface.
// ---------------------------------------------------------------------------
val PhilviewBlue = Color(0xFF2E5D9F)
val PhilviewNavy = Color(0xFF1B2C48)
val PhilviewYellow = Color(0xFFF4C542)
val PhilviewOrange = Color(0xFFE67E22)
val PhilviewGreen = Color(0xFF3BAE4A)
val PhilviewGray = Color(0xFFD9D9D9)
val PhilviewWhite = Color(0xFFFFFFFF)
val PhilviewBackground = Color(0xFFF9FAFB)
val PhilviewMutedText = Color(0xFF6B7280)

// ---------------------------------------------------------------------------
// Tonal ramps
//
// The old palette was nine flat colours with no tones between them, so every
// surface had to be either the brand colour or white. These ramps give the
// containers, hovers and dividers somewhere to sit.
//
// Anchored on the existing brand: Blue40 is PhilviewBlue and Navy is the
// darkest neutral, so the app still reads as Philview.
// ---------------------------------------------------------------------------

// Primary — Philview blue
val Blue10 = Color(0xFF091A30)
val Blue20 = Color(0xFF12294B)
val Blue30 = Color(0xFF1D3E6E)
val Blue40 = Color(0xFF2E5D9F) // brand
val Blue50 = Color(0xFF3E72BC)
val Blue60 = Color(0xFF6191D0)
val Blue70 = Color(0xFF8AAFDE)
val Blue80 = Color(0xFFB3CCEA)
val Blue90 = Color(0xFFD9E5F4)
val Blue95 = Color(0xFFECF2FA)

// Secondary — gold. Deliberately darkened for foreground use: the brand gold
// (#F4C542) against white is roughly 1.7:1, so it can carry a badge fill but
// never text or an icon. Gold60 and darker are the readable ones.
val Gold20 = Color(0xFF3F3000)
val Gold30 = Color(0xFF5C4700)
val Gold40 = Color(0xFF7A5F00)
val Gold60 = Color(0xFFAD8709)
val Gold70 = Color(0xFFDCB434)
val Gold80 = Color(0xFFF4C542) // brand
val Gold90 = Color(0xFFFBE7A8)
val Gold95 = Color(0xFFFDF3D4)

// Tertiary — amber, for "in progress" states. Distinct from error, which is
// the whole point: these used to be the same colour.
val Amber20 = Color(0xFF3A1A00)
val Amber30 = Color(0xFF5A2A00)
val Amber40 = Color(0xFF8A4200)
val Amber50 = Color(0xFFB85C00)
val Amber80 = Color(0xFFFFB77C)
val Amber90 = Color(0xFFFFDCC2)

// Error — an actual red. Previously `error` was PhilviewOrange, byte-identical
// to `tertiary`, so a destructive action and an accent looked the same.
val Red20 = Color(0xFF601410)
val Red30 = Color(0xFF8C1D18)
val Red40 = Color(0xFFB3261E)
val Red80 = Color(0xFFF2B8B5)
val Red90 = Color(0xFFF9DEDC)

// Success — kept as a ramp because status badges need a readable green, and
// PhilviewGreen alone is too light for text on white.
val Green20 = Color(0xFF06280E)
val Green30 = Color(0xFF0E5320)
val Green40 = Color(0xFF1B7C33)
val Green80 = Color(0xFF8CD79B)
val Green90 = Color(0xFFC7EDCF)

// Neutrals — blue-leaning greys so they sit with the brand rather than
// fighting it with a flat, cool grey.
val Neutral05 = Color(0xFF0B1119)
val Neutral10 = Color(0xFF0F1622)
val Neutral15 = Color(0xFF141C2A)
val Neutral20 = Color(0xFF182233)
val Neutral25 = Color(0xFF222D40)
val Neutral30 = Color(0xFF2D394D)
val Neutral40 = Color(0xFF414A59)
val Neutral50 = Color(0xFF545F70)
val Neutral60 = Color(0xFF75808F)
val Neutral70 = Color(0xFF8B94A3)
val Neutral80 = Color(0xFFC1C8D6)
val Neutral90 = Color(0xFFE4E9F1)
val Neutral95 = Color(0xFFF1F4F9)
val Neutral97 = Color(0xFFF7F9FC)
val Neutral99 = Color(0xFFFFFFFF)
