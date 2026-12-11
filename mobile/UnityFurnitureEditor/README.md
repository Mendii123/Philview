# Unity Furniture Editor

This Unity project is the source-side implementation for PhilView's dedicated furniture layout editor.

Implemented:

- Android bridge contract matching the native app
- `UnityFurniturePlayerActivity` Android plugin class
- session payload parsing from native JSON
- generated runtime scene with floor surfaces, boundary blockers, blocked zones, and rigidbody furniture placeholders
- floor switching
- selection
- touch or click placement
- arrow-button movement with Unity physics casts
- rotate, duplicate, delete
- save or cancel result flow back to Android

Current limitation:

- Unity Android Build Support is not installed on this machine, so this project cannot yet export `unityLibrary`.
- The runtime currently builds placeholder floor and furniture geometry from metadata instead of loading external GLB assets.

Local editor testing:

- Open the project in Unity 2022.3.
- Press Play.
- The runtime uses `Assets/StreamingAssets/unity_furniture_editor_session.json` when it is not launched from Android.
