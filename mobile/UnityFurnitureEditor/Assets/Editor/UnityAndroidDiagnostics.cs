using System;
using System.IO;
using System.Linq;
using System.Reflection;
using UnityEditor;
using UnityEngine;

namespace PhilView.UnityFurnitureEditor.Editor
{
    public static class UnityAndroidDiagnostics
    {
        public static void PrintAndroidBuildSettings()
        {
            Debug.Log("=== Unity Android Diagnostics ===");
            Debug.Log("Active build target: " + EditorUserBuildSettings.activeBuildTarget);
            Debug.Log("exportAsGoogleAndroidProject: " + EditorUserBuildSettings.exportAsGoogleAndroidProject);
            Debug.Log("Android target architectures: " + PlayerSettings.Android.targetArchitectures);

#pragma warning disable CS0618
            Debug.Log("BuildTargetGroup.Android backend: " + PlayerSettings.GetScriptingBackend(BuildTargetGroup.Android));
            PlayerSettings.SetScriptingBackend(BuildTargetGroup.Android, ScriptingImplementation.IL2CPP);
            Debug.Log("BuildTargetGroup.Android backend after set: " + PlayerSettings.GetScriptingBackend(BuildTargetGroup.Android));
#pragma warning restore CS0618

            var namedBuildTargetType = Type.GetType("UnityEditor.Build.NamedBuildTarget, UnityEditor");
            if (namedBuildTargetType != null)
            {
                var androidField = namedBuildTargetType.GetField("Android", BindingFlags.Public | BindingFlags.Static);
                var androidTarget = androidField?.GetValue(null);
                Debug.Log("NamedBuildTarget.Android reflection value: " + androidTarget);

                var playerSettingsType = typeof(PlayerSettings);
                var setMethod = playerSettingsType.GetMethods(BindingFlags.Public | BindingFlags.Static)
                    .FirstOrDefault(method =>
                        method.Name == "SetScriptingBackend" &&
                        method.GetParameters().Length == 2 &&
                        method.GetParameters()[0].ParameterType.FullName == namedBuildTargetType.FullName
                    );
                var getMethod = playerSettingsType.GetMethods(BindingFlags.Public | BindingFlags.Static)
                    .FirstOrDefault(method =>
                        method.Name == "GetScriptingBackend" &&
                        method.GetParameters().Length == 1 &&
                        method.GetParameters()[0].ParameterType.FullName == namedBuildTargetType.FullName
                    );

                if (androidTarget != null && setMethod != null && getMethod != null)
                {
                    Debug.Log("NamedBuildTarget.Android backend before set: " + getMethod.Invoke(null, new[] { androidTarget }));
                    setMethod.Invoke(null, new object[] { androidTarget, ScriptingImplementation.IL2CPP });
                    Debug.Log("NamedBuildTarget.Android backend after set: " + getMethod.Invoke(null, new[] { androidTarget }));
                }
                else
                {
                    Debug.Log("NamedBuildTarget scripting backend methods not found.");
                }
            }
            else
            {
                Debug.Log("NamedBuildTarget type not found.");
            }

            AssetDatabase.SaveAssets();
            File.WriteAllText(
                Path.GetFullPath(Path.Combine(Application.dataPath, "..", "Logs", "android-diagnostics.txt")),
                "Diagnostics completed."
            );
            Debug.Log("=== End Unity Android Diagnostics ===");
        }
    }
}
