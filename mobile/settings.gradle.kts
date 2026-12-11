pluginManagement {
    repositories {
        google {
            content {
                includeGroupByRegex("com\\.android.*")
                includeGroupByRegex("com\\.google.*")
                includeGroupByRegex("androidx.*")
            }
        }
        mavenCentral()
        gradlePluginPortal()
    }
}

// `-PphilviewUnityEmulator` swaps in the x86_64 Unity export so the furniture editor runs on an x86_64
// emulator. That export is written by UnityAndroidExport.ExportUnityLibraryForEmulator() into the
// gitignored Build/AndroidExportEmulator/ and must never be the published APK -- the shipped export
// stays ARM-only, and app/build.gradle.kts renames this build's APK so it cannot pass for one.
val unityExportRoot = if (providers.gradleProperty("philviewUnityEmulator").isPresent) {
    "UnityFurnitureEditor/Build/AndroidExportEmulator"
} else {
    "UnityFurnitureEditor/Build/AndroidExport"
}

dependencyResolutionManagement {
    repositoriesMode.set(RepositoriesMode.FAIL_ON_PROJECT_REPOS)
    repositories {
        google()
        mavenCentral()
        flatDir {
            dirs("$unityExportRoot/unityLibrary/libs")
        }
    }
}

rootProject.name = "PhilView-Mobile"
include(":app")
include(":unityLibrary")
project(":unityLibrary").projectDir = file("$unityExportRoot/unityLibrary")
include(":unityLibrary:unity-editor-bridge.androidlib")
project(":unityLibrary:unity-editor-bridge.androidlib").projectDir =
    file("$unityExportRoot/unityLibrary/unity-editor-bridge.androidlib")
