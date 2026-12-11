using System;
using System.IO;
using System.Linq;
using System.Reflection;
using System.Text.RegularExpressions;
using UnityEditor;
using UnityEditor.Android;
using UnityEditor.Build.Reporting;
using UnityEditor.SceneManagement;
using UnityEngine;

namespace PhilView.UnityFurnitureEditor.Editor
{
    public static class UnityAndroidExport
    {
        private const string SceneDirectory = "Assets/Scenes";
        private const string ScenePath = SceneDirectory + "/Bootstrap.unity";
        private const string UnityLibraryRelativePath = "unityLibrary";
        private const string UnityLibraryBuildGradle = @"apply plugin: 'com.android.library'

dependencies {
    implementation fileTree(dir: 'libs', include: ['*.jar'])
}

android {
    namespace ""com.unity3d.player""
    ndkPath ""C:/Program Files/Unity/Hub/Editor/2022.3.62f3/Editor/Data/PlaybackEngines/AndroidPlayer/NDK""
    ndkVersion '23.1.7779620'
    compileSdkVersion 36
    buildToolsVersion '34.0.0'

    compileOptions {
        sourceCompatibility JavaVersion.VERSION_11
        targetCompatibility JavaVersion.VERSION_11
    }

    defaultConfig {
        minSdkVersion 22
        targetSdkVersion 36
        ndk {
            abiFilters 'armeabi-v7a', 'arm64-v8a'
        }
        versionCode 1
        versionName '1.0'
        consumerProguardFiles 'proguard-unity.txt'
    }

    lintOptions {
        abortOnError false
    }

    aaptOptions {
        noCompress = ['.unity3d', '.ress', '.resource', '.obb', '.bundle', '.unityexp'] + unityStreamingAssets.tokenize(', ')
        ignoreAssetsPattern = ""!.svn:!.git:!.ds_store:!*.scc:!CVS:!thumbs.db:!picasa.ini:!*~""
    }

    packagingOptions {
        doNotStrip '*/armeabi-v7a/*.so'
        doNotStrip '*/arm64-v8a/*.so'
        jniLibs {
            useLegacyPackaging true
        }
    }
}

def getSdkDir() {
    Properties local = new Properties()
    local.load(new FileInputStream(""${rootDir}/local.properties""))
    return local.getProperty('sdk.dir')
}

def BuildIl2Cpp(String workingDir, String configuration, String architecture, String abi, String[] staticLibraries) {
    def commandLineArgs = []
    commandLineArgs.add(""--compile-cpp"")
    commandLineArgs.add(""--platform=Android"")
    commandLineArgs.add(""--architecture="" + architecture)
    commandLineArgs.add(""--outputpath="" + workingDir + ""/src/main/jniLibs/"" + abi + ""/libil2cpp.so"")
    commandLineArgs.add(""--baselib-directory="" + workingDir + ""/src/main/jniStaticLibs/"" + abi)
    commandLineArgs.add(""--incremental-g-c-time-slice=3"")
    commandLineArgs.add(""--configuration="" + configuration)
    commandLineArgs.add(""--dotnetprofile=unityaot-linux"")
    commandLineArgs.add(""--profiler-report"")
    commandLineArgs.add(""--profiler-output-file="" + workingDir + ""/build/il2cpp_"" + abi + ""_"" + configuration + ""/il2cpp_conv.traceevents"")
    commandLineArgs.add(""--print-command-line"")
    commandLineArgs.add(""--data-folder="" + workingDir + ""/src/main/Il2CppOutputProject/Source/il2cppOutput/data"")
    commandLineArgs.add(""--generatedcppdir="" + workingDir + ""/src/main/Il2CppOutputProject/Source/il2cppOutput"")
    commandLineArgs.add(""--cachedirectory="" + workingDir + ""/build/il2cpp_"" + abi + ""_"" + configuration + ""/il2cpp_cache"")
    commandLineArgs.add(""--tool-chain-path="" + android.ndkDirectory)
    staticLibraries.eachWithIndex { fileName, i ->
        commandLineArgs.add(""--additional-libraries="" + workingDir + ""/src/main/jniStaticLibs/"" + abi + ""/"" + fileName)
    }
    def executableExtension = """"
    if (org.gradle.internal.os.OperatingSystem.current().isWindows()) {
        executableExtension = "".exe""
        commandLineArgs = commandLineArgs*.replace('\""', '\\\\\""')
    }
    exec {
        executable workingDir + ""/src/main/Il2CppOutputProject/IL2CPP/build/deploy/il2cpp"" + executableExtension
        args commandLineArgs
        environment ""ANDROID_SDK_ROOT"", getSdkDir()
    }
    delete workingDir + ""/src/main/jniLibs/"" + abi + ""/libil2cpp.sym.so""
    ant.move(file: workingDir + ""/src/main/jniLibs/"" + abi + ""/libil2cpp.dbg.so"", tofile: workingDir + ""/symbols/"" + abi + ""/libil2cpp.so"")
}

android {
    task BuildIl2CppTask {
        doLast {
            BuildIl2Cpp(projectDir.toString().replaceAll('\\\\\\\\', '/'), 'Release', 'armv7', 'armeabi-v7a', [  ] as String[])
            BuildIl2Cpp(projectDir.toString().replaceAll('\\\\\\\\', '/'), 'Release', 'arm64', 'arm64-v8a', [  ] as String[])
        }
    }
    afterEvaluate {
        if (project(':unityLibrary').tasks.findByName('mergeDebugJniLibFolders'))
            project(':unityLibrary').mergeDebugJniLibFolders.dependsOn BuildIl2CppTask
        if (project(':unityLibrary').tasks.findByName('mergeReleaseJniLibFolders'))
            project(':unityLibrary').mergeReleaseJniLibFolders.dependsOn BuildIl2CppTask
    }
    sourceSets {
        main {
            jni.srcDirs = ['src/main/Il2CppOutputProject']
        }
    }
}
";
        private const string UnityPlayerManifest = @"<?xml version=""1.0"" encoding=""utf-8""?>
<manifest xmlns:android=""http://schemas.android.com/apk/res/android"">
  <uses-feature android:glEsVersion=""0x00030000"" />
  <uses-feature android:name=""android.hardware.vulkan.version"" android:required=""false"" />
  <uses-feature android:name=""android.hardware.touchscreen"" android:required=""false"" />
  <uses-feature android:name=""android.hardware.touchscreen.multitouch"" android:required=""false"" />
  <uses-feature android:name=""android.hardware.touchscreen.multitouch.distinct"" android:required=""false"" />
  <application android:enableOnBackInvokedCallback=""true"" android:extractNativeLibs=""true"">
    <meta-data android:name=""unity.splash-mode"" android:value=""0"" />
    <meta-data android:name=""unity.splash-enable"" android:value=""False"" />
    <meta-data android:name=""unity.launch-fullscreen"" android:value=""True"" />
    <meta-data android:name=""unity.render-outside-safearea"" android:value=""True"" />
    <meta-data android:name=""notch.config"" android:value=""portrait|landscape"" />
    <meta-data android:name=""unity.auto-report-fully-drawn"" android:value=""true"" />
    <activity android:name=""com.example.philview_mobile.unity.UnityFurniturePlayerActivity"" android:label=""@string/unity_editor_activity_name"" android:theme=""@style/UnityThemeSelector.Translucent"" android:screenOrientation=""fullUser"" android:launchMode=""singleTop"" android:process="":unity"" android:configChanges=""mcc|mnc|locale|touchscreen|keyboard|keyboardHidden|navigation|orientation|screenLayout|uiMode|screenSize|smallestScreenSize|fontScale|layoutDirection|density"" android:resizeableActivity=""false"" android:hardwareAccelerated=""true"" android:exported=""false"">
      <meta-data android:name=""unityplayer.UnityActivity"" android:value=""true"" />
      <meta-data android:name=""notch_support"" android:value=""true"" />
    </activity>
  </application>
</manifest>
";
        private const string UnityStringsXml = @"<?xml version=""1.0"" encoding=""utf-8""?>
<resources>
    <string name=""unity_editor_activity_name"">Philview Mobile</string>
    <string name=""game_view_content_description"">3D editor view</string>
</resources>
";
        private const string UnityStylesXml = @"<?xml version=""1.0"" encoding=""utf-8""?>
<resources>
<style name=""UnityThemeSelector"" parent=""BaseUnityTheme"">
    <item name=""android:windowBackground"">@android:color/transparent</item>
    <item name=""android:windowDisablePreview"">true</item>
</style>
<style name=""BaseUnityTheme"" parent=""android:Theme.Holo.Light.NoActionBar.Fullscreen"">
</style>
<style name=""UnityThemeSelector.Translucent"" parent=""@style/UnityThemeSelector"">
    <item name=""android:windowIsTranslucent"">true</item>
    <item name=""android:windowBackground"">@android:color/transparent</item>
</style>
</resources>
";
        private const string UnityStylesV31Xml = @"<?xml version=""1.0"" encoding=""utf-8""?>
<resources>
<style name=""UnityThemeSelector"" parent=""BaseUnityTheme"">
    <item name=""android:windowBackground"">@android:color/transparent</item>
    <item name=""android:windowDisablePreview"">true</item>
    <item name=""android:windowSplashScreenAnimatedIcon"">@drawable/unity_transparent_splash</item>
    <item name=""android:windowSplashScreenBackground"">@android:color/transparent</item>
    <item name=""android:windowSplashScreenIconBackgroundColor"">@android:color/transparent</item>
    <item name=""android:windowSplashScreenAnimationDuration"">0</item>
</style>
<style name=""BaseUnityTheme"" parent=""android:Theme.Holo.Light.NoActionBar.Fullscreen"">
</style>
<style name=""UnityThemeSelector.Translucent"" parent=""@style/UnityThemeSelector"">
    <item name=""android:windowIsTranslucent"">true</item>
    <item name=""android:windowBackground"">@android:color/transparent</item>
</style>
</resources>
";
        private const string UnityTransparentSplashDrawable = @"<?xml version=""1.0"" encoding=""utf-8""?>
<shape xmlns:android=""http://schemas.android.com/apk/res/android"" android:shape=""rectangle"">
    <solid android:color=""@android:color/transparent"" />
</shape>
";
        private const string UnityCustomPlayerActivity = @"package com.example.philview_mobile.unity;

import android.app.Activity;
import android.content.Intent;
import android.os.Bundle;
import android.util.Log;

import java.io.File;
import java.io.FileOutputStream;
import java.nio.charset.StandardCharsets;

import com.unity3d.player.UnityPlayerActivity;

public class UnityFurniturePlayerActivity extends UnityPlayerActivity {
    private static final String EXTRA_SESSION_PAYLOAD = ""unityFurnitureEditor.sessionPayload"";
    private static final String EXTRA_RESULT_PAYLOAD = ""unityFurnitureEditor.resultPayload"";
    private static final String EXTRA_RESULT_FILE_PATH = ""unityFurnitureEditor.resultFilePath"";

    private static UnityFurniturePlayerActivity activeActivity;
    private static String launchPayload;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        activeActivity = this;
        Intent intent = getIntent();
        launchPayload = intent != null ? intent.getStringExtra(EXTRA_SESSION_PAYLOAD) : null;
        Log.d(""UnityFurnitureEditor"", ""UnityFurniturePlayerActivity onCreate, payload bytes="" + (launchPayload != null ? launchPayload.length() : 0));
        super.onCreate(savedInstanceState);
    }

    @Override
    protected void onDestroy() {
        if (activeActivity == this) {
            activeActivity = null;
        }
        super.onDestroy();
    }

    @Override
    public void onBackPressed() {
        finishCancelled();
    }

    @Override
    public void onUnityPlayerUnloaded() {
        // Embedded Unity should return to the host, not move the whole task.
    }

    @Override
    public void onUnityPlayerQuitted() {
        finishCancelled();
    }

    public static String getLaunchPayload() {
        return launchPayload;
    }

    public static void finishWithResult(final String resultPayload) {
        final UnityFurniturePlayerActivity activity = activeActivity;
        if (activity == null || activity.isFinishing() || activity.isDestroyed()) {
            return;
        }
        activity.runOnUiThread(() -> {
            UnityFurniturePlayerActivity currentActivity = activeActivity != null ? activeActivity : activity;
            if (currentActivity == null || currentActivity.isFinishing() || currentActivity.isDestroyed()) {
                return;
            }
            Intent resultIntent = new Intent();
            try {
                File resultFile = new File(
                    currentActivity.getCacheDir(),
                    ""unity_furniture_editor_result_"" + System.currentTimeMillis() + "".json""
                );
                try (FileOutputStream stream = new FileOutputStream(resultFile, false)) {
                    stream.write(resultPayload.getBytes(StandardCharsets.UTF_8));
                }
                resultIntent.putExtra(EXTRA_RESULT_FILE_PATH, resultFile.getAbsolutePath());
            } catch (Exception exception) {
                resultIntent.putExtra(EXTRA_RESULT_PAYLOAD, resultPayload);
            }
            currentActivity.setResult(Activity.RESULT_OK, resultIntent);
            currentActivity.finish();
        });
    }

    public static void finishCancelled() {
        final UnityFurniturePlayerActivity activity = activeActivity;
        if (activity == null || activity.isFinishing() || activity.isDestroyed()) {
            return;
        }
        activity.runOnUiThread(() -> {
            UnityFurniturePlayerActivity currentActivity = activeActivity != null ? activeActivity : activity;
            if (currentActivity == null || currentActivity.isFinishing() || currentActivity.isDestroyed()) {
                return;
            }
            currentActivity.setResult(Activity.RESULT_CANCELED);
            currentActivity.finish();
        });
    }
}
";

        private const AndroidArchitecture ShippedArchitectures = AndroidArchitecture.ARM64 | AndroidArchitecture.ARMv7;

        /// <summary>The shipped export: ARM only, committed under <c>Build/AndroidExport</c>.</summary>
        public static void ExportUnityLibrary()
        {
            var exportRoot = ExportTo("AndroidExport", ShippedArchitectures);
            PatchExportedAndroidProject(exportRoot, UnityLibraryBuildGradle);
            Debug.Log("Unity Android export completed at: " + exportRoot);
        }

        /// <summary>
        /// An x86_64-only export, so the furniture editor runs on an x86_64 Android emulator, where the
        /// shipped ARM export has no <c>libmain.so</c> to load. It is written to
        /// <c>Build/AndroidExportEmulator</c>, which is gitignored and reached only by a Gradle build run
        /// with <c>-PphilviewUnityEmulator</c> -- it is never the published APK. The project's own
        /// architectures are restored afterwards, so ProjectSettings stays exactly what the shipped
        /// export writes.
        /// </summary>
        public static void ExportUnityLibraryForEmulator()
        {
            try
            {
                var exportRoot = ExportTo("AndroidExportEmulator", AndroidArchitecture.X86_64);
                var generatedBuildGradle = Path.Combine(exportRoot, UnityLibraryRelativePath, "build.gradle");
                PatchExportedAndroidProject(exportRoot, EmulatorBuildGradle(generatedBuildGradle));
                Debug.Log("Unity Android emulator export completed at: " + exportRoot);
            }
            finally
            {
                PlayerSettings.Android.targetArchitectures = ShippedArchitectures;
                AssetDatabase.SaveAssets();
            }
        }

        /// <summary>
        /// The shipped build.gradle template, retargeted from the two ARM ABIs to x86_64. IL2CPP's own
        /// name for the architecture is read from the build.gradle Unity has just generated rather than
        /// assumed, and every rewrite must land exactly once -- so a future change to the template
        /// fails this export loudly instead of quietly writing an ARM library into the emulator folder.
        /// </summary>
        private static string EmulatorBuildGradle(string generatedBuildGradlePath)
        {
            var generated = File.ReadAllText(generatedBuildGradlePath);
            var match = Regex.Match(generated, @"'(?:Release|Debug)',\s*'([^']+)',\s*'x86_64'");
            if (!match.Success)
            {
                throw new InvalidOperationException(
                    "Unity's generated build.gradle has no x86_64 IL2CPP step: " + generatedBuildGradlePath);
            }

            var gradle = UnityLibraryBuildGradle;
            gradle = ReplaceOnce(gradle, "abiFilters 'armeabi-v7a', 'arm64-v8a'", "abiFilters 'x86_64'");
            gradle = RemoveLineOnce(gradle, "doNotStrip '*/armeabi-v7a/*.so'");
            gradle = ReplaceOnce(gradle, "doNotStrip '*/arm64-v8a/*.so'", "doNotStrip '*/x86_64/*.so'");
            gradle = RemoveLineOnce(gradle, "'armv7', 'armeabi-v7a'");
            gradle = ReplaceOnce(gradle, "'arm64', 'arm64-v8a'", "'" + match.Groups[1].Value + "', 'x86_64'");
            if (gradle.Contains("armeabi-v7a") || gradle.Contains("arm64-v8a"))
            {
                throw new InvalidOperationException("The emulator build.gradle still names an ARM ABI.");
            }
            return gradle;
        }

        private static string ReplaceOnce(string text, string oldValue, string newValue)
        {
            var first = text.IndexOf(oldValue, StringComparison.Ordinal);
            if (first < 0 || text.IndexOf(oldValue, first + oldValue.Length, StringComparison.Ordinal) >= 0)
            {
                throw new InvalidOperationException("Expected exactly one \"" + oldValue + "\" in the build.gradle template.");
            }
            return text.Substring(0, first) + newValue + text.Substring(first + oldValue.Length);
        }

        private static string RemoveLineOnce(string text, string marker)
        {
            var lines = text.Split('\n').ToList();
            var matches = lines.Where(line => line.Contains(marker)).ToList();
            if (matches.Count != 1)
            {
                throw new InvalidOperationException("Expected exactly one line containing \"" + marker + "\" in the build.gradle template.");
            }
            lines.Remove(matches[0]);
            return string.Join("\n", lines);
        }

        private static string ExportTo(string directoryName, AndroidArchitecture architectures)
        {
            EnsureBootstrapScene();
            EnsureGltfShadersIncluded();
            DisableUnitySplashScreen();

            if (!EditorUserBuildSettings.SwitchActiveBuildTarget(BuildTargetGroup.Android, BuildTarget.Android))
            {
                throw new InvalidOperationException("Failed to switch active build target to Android.");
            }

            EditorUserBuildSettings.exportAsGoogleAndroidProject = true;
            PlayerSettings.SetApplicationIdentifier(BuildTargetGroup.Android, "com.example.philview_mobile.unityexport");
            PlayerSettings.productName = "PhilViewUnityFurnitureEditor";
            PlayerSettings.stripEngineCode = false;
            ForceAndroidIl2Cpp();
            PlayerSettings.Android.targetArchitectures = architectures;
            ConfigureEmbeddedAndroidToolchain();

            var exportRoot = Path.GetFullPath(Path.Combine(Application.dataPath, "..", "Build", directoryName));
            if (Directory.Exists(exportRoot))
            {
                Directory.Delete(exportRoot, true);
            }
            Directory.CreateDirectory(exportRoot);

            var report = BuildPipeline.BuildPlayer(new BuildPlayerOptions
            {
                scenes = new[] { ScenePath },
                locationPathName = exportRoot,
                target = BuildTarget.Android,
                options = BuildOptions.AcceptExternalModificationsToPlayer
            });

            if (report.summary.result != BuildResult.Succeeded)
            {
                throw new InvalidOperationException("Unity Android export failed.");
            }

            return exportRoot;
        }

        private static void PatchExportedAndroidProject(string exportRoot, string buildGradle)
        {
            var unityLibraryRoot = Path.Combine(exportRoot, UnityLibraryRelativePath);
            var unityLibraryBuildGradlePath = Path.Combine(unityLibraryRoot, "build.gradle");
            var unityManifestPath = Path.Combine(unityLibraryRoot, "src", "main", "AndroidManifest.xml");
            var unityStringsPath = Path.Combine(unityLibraryRoot, "src", "main", "res", "values", "strings.xml");
            var unityStylesPath = Path.Combine(unityLibraryRoot, "src", "main", "res", "values", "styles.xml");
            var unityStylesV31Path = Path.Combine(unityLibraryRoot, "src", "main", "res", "values-v31", "styles.xml");
            var unityTransparentSplashPath = Path.Combine(unityLibraryRoot, "src", "main", "res", "drawable", "unity_transparent_splash.xml");
            var customActivityPath = Path.Combine(
                unityLibraryRoot,
                "src",
                "main",
                "java",
                "com",
                "example",
                "philview_mobile",
                "unity",
                "UnityFurniturePlayerActivity.java"
            );

            File.WriteAllText(unityLibraryBuildGradlePath, buildGradle);
            File.WriteAllText(unityManifestPath, UnityPlayerManifest);
            Directory.CreateDirectory(Path.GetDirectoryName(unityStringsPath) ?? unityLibraryRoot);
            File.WriteAllText(unityStringsPath, UnityStringsXml);
            Directory.CreateDirectory(Path.GetDirectoryName(unityStylesPath) ?? unityLibraryRoot);
            File.WriteAllText(unityStylesPath, UnityStylesXml);
            Directory.CreateDirectory(Path.GetDirectoryName(unityStylesV31Path) ?? unityLibraryRoot);
            File.WriteAllText(unityStylesV31Path, UnityStylesV31Xml);
            Directory.CreateDirectory(Path.GetDirectoryName(unityTransparentSplashPath) ?? unityLibraryRoot);
            File.WriteAllText(unityTransparentSplashPath, UnityTransparentSplashDrawable);
            Directory.CreateDirectory(Path.GetDirectoryName(customActivityPath) ?? unityLibraryRoot);
            File.WriteAllText(customActivityPath, UnityCustomPlayerActivity);
        }

        private static void ConfigureEmbeddedAndroidToolchain()
        {
            var editorRoot = Path.GetFullPath(Path.Combine(EditorApplication.applicationPath, ".."));
            var androidPlayerRoot = Path.Combine(editorRoot, "Data", "PlaybackEngines", "AndroidPlayer");
            AndroidExternalToolsSettings.sdkRootPath = Path.Combine(androidPlayerRoot, "SDK");
            AndroidExternalToolsSettings.ndkRootPath = Path.Combine(androidPlayerRoot, "NDK");
            AndroidExternalToolsSettings.jdkRootPath = Path.Combine(androidPlayerRoot, "OpenJDK");
        }

        private static void ForceAndroidIl2Cpp()
        {
#pragma warning disable CS0618
            PlayerSettings.SetScriptingBackend(BuildTargetGroup.Android, ScriptingImplementation.IL2CPP);
#pragma warning restore CS0618

            var namedBuildTargetType = Type.GetType("UnityEditor.Build.NamedBuildTarget, UnityEditor");
            if (namedBuildTargetType != null)
            {
                var androidField = namedBuildTargetType.GetField("Android", BindingFlags.Public | BindingFlags.Static);
                var androidTarget = androidField?.GetValue(null);
                if (androidTarget != null)
                {
                    var setMethod = typeof(PlayerSettings).GetMethods(BindingFlags.Public | BindingFlags.Static)
                        .FirstOrDefault(method =>
                            method.Name == "SetScriptingBackend" &&
                            method.GetParameters().Length == 2 &&
                            method.GetParameters()[0].ParameterType.FullName == namedBuildTargetType.FullName
                        );
                    setMethod?.Invoke(null, new object[] { androidTarget, ScriptingImplementation.IL2CPP });
                }
            }

            AssetDatabase.SaveAssets();
        }

        private static void EnsureBootstrapScene()
        {
            if (File.Exists(ScenePath))
            {
                EditorBuildSettings.scenes = new[] { new EditorBuildSettingsScene(ScenePath, true) };
                return;
            }

            if (!Directory.Exists(SceneDirectory))
            {
                Directory.CreateDirectory(SceneDirectory);
            }

            var scene = EditorSceneManager.NewScene(NewSceneSetup.EmptyScene, NewSceneMode.Single);
            scene.name = "Bootstrap";
            EditorSceneManager.SaveScene(scene, ScenePath);
            EditorBuildSettings.scenes = new[] { new EditorBuildSettingsScene(ScenePath, true) };
            EditorSceneManager.OpenScene(ScenePath, OpenSceneMode.Single);
        }

        private static void DisableUnitySplashScreen()
        {
            var splashScreenType = Type.GetType("UnityEditor.PlayerSettings+SplashScreen, UnityEditor");
            if (splashScreenType == null)
            {
                AssetDatabase.SaveAssets();
                return;
            }

            var showProperty = splashScreenType.GetProperty("show", BindingFlags.Public | BindingFlags.Static);
            if (showProperty?.CanWrite == true)
            {
                showProperty.SetValue(null, false);
            }

            var showUnityLogoProperty = splashScreenType.GetProperty("showUnityLogo", BindingFlags.Public | BindingFlags.Static);
            if (showUnityLogoProperty?.CanWrite == true)
            {
                showUnityLogoProperty.SetValue(null, false);
            }

            AssetDatabase.SaveAssets();
        }

        private static void EnsureGltfShadersIncluded()
        {
            var graphicsSettings = AssetDatabase.LoadAllAssetsAtPath("ProjectSettings/GraphicsSettings.asset").FirstOrDefault();
            if (graphicsSettings == null)
            {
                throw new InvalidOperationException("Could not load Unity GraphicsSettings asset.");
            }

            var serializedObject = new SerializedObject(graphicsSettings);
            var shadersProperty = serializedObject.FindProperty("m_AlwaysIncludedShaders");
            if (shadersProperty == null)
            {
                throw new InvalidOperationException("Could not find Always Included Shaders property.");
            }

            var shaderPaths = new[]
            {
                "Packages/com.atteneder.gltfast/Runtime/Shader/Built-In/glTFPbrMetallicRoughness.shader",
                "Packages/com.atteneder.gltfast/Runtime/Shader/Built-In/glTFPbrSpecularGlossiness.shader",
                "Packages/com.atteneder.gltfast/Runtime/Shader/Built-In/glTFUnlit.shader"
            };

            foreach (var shaderPath in shaderPaths)
            {
                var shader = AssetDatabase.LoadAssetAtPath<Shader>(shaderPath);
                if (shader == null)
                {
                    throw new InvalidOperationException("Required glTF shader is missing: " + shaderPath);
                }

                var exists = Enumerable.Range(0, shadersProperty.arraySize)
                    .Select(index => shadersProperty.GetArrayElementAtIndex(index).objectReferenceValue)
                    .Any(existing => existing == shader);
                if (exists)
                {
                    continue;
                }

                var nextIndex = shadersProperty.arraySize;
                shadersProperty.InsertArrayElementAtIndex(nextIndex);
                shadersProperty.GetArrayElementAtIndex(nextIndex).objectReferenceValue = shader;
            }

            serializedObject.ApplyModifiedPropertiesWithoutUndo();
            AssetDatabase.SaveAssets();
        }
    }
}
