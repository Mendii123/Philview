package com.example.philview_mobile.util

import com.example.philview_mobile.model.Property

fun Property.hasAnyArModel(): Boolean {
    return arModelUrl.isNotBlank() || arModels.values.any { it.url.isNotBlank() }
}

/**
 * Whether this property can open the 3D furniture editor at all.
 *
 * **Use this at every entry point — do not hand-write the condition again (B59).** Until 2026-08-20
 * there were three different answers across three call sites: `PropertiesScreen` checked a spec or a
 * model, `ArViewerScreen`'s in-session button required a placed model, and `ArViewerScreen`'s
 * pre-session button checked **neither** — so it stayed enabled for properties the editor cannot
 * open, while the "Start Property AR" button directly beside it was correctly gated. The failure
 * only surfaced later, inside the ViewModel's `floors.isEmpty()` check, as an error screen.
 *
 * An editor spec is sufficient on its own: a spec-driven property needs no AR model, which is why
 * this is not simply [hasAnyArModel].
 */
fun Property.hasEditorEntry(): Boolean {
    return editorSpecUrl.isNotBlank() || hasAnyArModel()
}

