# Unity Furniture Editor Setup

This repo now includes:

- the Android-side bridge for a dedicated Unity furniture layout editor
- a Unity source project at `UnityFurnitureEditor/`

The native app remains the source of truth for property data, furniture catalog data, and saved layout JSON.

## What Exists In Android

- Launcher activity: `com.example.philview_mobile.ui.unityeditor.UnityFurnitureEditorActivity`
- Session/result models:
  - `UnityFurnitureEditorSessionPayload`
  - `UnityFurnitureEditorResultPayload`
- JSON codec: `UnityFurnitureEditorIntentCodec`
- Fallback behavior: if the Unity module is not bundled, the app offers the current native editor instead of crashing

## Required Unity Android Entry

The native bridge looks for this activity class:

```text
com.example.philview_mobile.unity.UnityFurniturePlayerActivity
```

That class should be part of the exported Unity Android module and must be reachable from the app package at runtime.

## Unity Source Project

The Unity source project now lives here:

```text
UnityFurnitureEditor/
```

It already includes:

- payload/result models matching the Android app
- runtime bootstrap code
- placeholder floor and furniture generation from metadata
- rigidbody-based selection and arrow movement
- Android plugin source for `UnityFurniturePlayerActivity`

Android Build Support is now installed and the Unity source project has been exported to:

```text
UnityFurnitureEditor/Build/AndroidExport/
```

The Android app now includes the exported `unityLibrary` module directly from that path.
During export, the Unity editor script post-processes the generated Android project so `unityLibrary` already contains:

- the custom `com.example.philview_mobile.unity.UnityFurniturePlayerActivity`
- the patched manifest without a launcher activity
- an AGP-compatible `build.gradle`

## Intent Contract

### Native Android -> Unity

Intent extra key:

```text
unityFurnitureEditor.sessionPayload
```

Payload type:

```json
{
  "property": { "...": "PropertyModel" },
  "furnitureCatalog": [{ "...": "FurnitureCatalogItem" }],
  "layout": { "...": "PropertyLayoutDocument" },
  "entrySource": "properties_list"
}
```

The payload is a single JSON string encoded by `UnityFurnitureEditorIntentCodec.encodeSession(...)`.

### Unity -> Native Android

Unity should finish its activity with an intent extra:

```text
unityFurnitureEditor.resultPayload
```

Payload shape:

```json
{
  "propertyId": "property_123",
  "status": "Saved",
  "layout": { "...": "PropertyLayoutDocument" },
  "message": "Saved furniture layout."
}
```

Allowed `status` values:

- `Saved`
- `Cancelled`
- `Error`

If `status` is `Saved`, `layout` must be present.

## Recommended Unity Runtime Behavior

- Use Unity as a dedicated, full-screen editor surface.
- Keep Firebase, repository access, and persistence in the native app.
- Treat the incoming layout JSON as the session state.
- Return the full updated `PropertyLayoutDocument` on save.
- Keep the editor scoped to furniture layout only; do not mix Unity with the current Filament editor surface.

## Android Integration Notes

- Current launch points already route through `UnityFurnitureEditorActivity`.
- If the Unity module is absent, users can still open the existing native editor from the fallback screen.
- The app root now includes the exported `unityLibrary` module directly from `UnityFurnitureEditor/Build/AndroidExport/`.
- If you re-export Unity, keep the custom player activity in `unityLibrary` and verify the generated Gradle files still match the app's AGP setup.

## Next Unity Export Steps

1. Re-export the Unity project when Unity-side changes are made.
2. Verify the exported `unityLibrary` manifest does not reintroduce a launcher activity.
3. Keep `com.example.philview_mobile.unity.UnityFurniturePlayerActivity`.
4. Read `unityFurnitureEditor.sessionPayload` on launch.
5. Return `unityFurnitureEditor.resultPayload` before finishing.
