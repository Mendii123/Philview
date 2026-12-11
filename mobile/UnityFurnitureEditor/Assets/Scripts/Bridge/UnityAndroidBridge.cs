using System.IO;
using UnityEngine;

namespace PhilView.UnityFurnitureEditor
{
    internal static class UnityAndroidBridge
    {
        private const string ActivityClass = "com.example.philview_mobile.unity.UnityFurniturePlayerActivity";
        private const string SampleSessionFileName = "unity_furniture_editor_session.json";

        internal static string LoadSessionPayloadJson()
        {
            if (Application.platform == RuntimePlatform.Android)
            {
                try
                {
                    using var activityClass = new AndroidJavaClass(ActivityClass);
                    var payload = activityClass.CallStatic<string>("getLaunchPayload");
                    Debug.Log($"UnityFurnitureEditor: received launch payload bytes={(payload != null ? payload.Length : 0)}");
                    return payload;
                }
                catch (System.Exception exception)
                {
                    Debug.LogError("UnityFurnitureEditor: failed to load launch payload from Android activity.\n" + exception);
                    return null;
                }
            }

            var samplePath = Path.Combine(Application.streamingAssetsPath, SampleSessionFileName);
            return File.Exists(samplePath) ? File.ReadAllText(samplePath) : null;
        }

        internal static void FinishWithResult(string resultJson)
        {
            if (Application.platform == RuntimePlatform.Android)
            {
                try
                {
                    using var activityClass = new AndroidJavaClass(ActivityClass);
                    activityClass.CallStatic("finishWithResult", resultJson);
                }
                catch (System.Exception exception)
                {
                    Debug.LogError("UnityFurnitureEditor: failed to finish with Android result.\n" + exception);
                    FinishCancelledOnAndroid();
                }
                return;
            }

            Debug.Log("UnityFurnitureEditor result: " + resultJson);
            Application.Quit();
        }

        internal static void FinishCancelled(string propertyId)
        {
            if (Application.platform == RuntimePlatform.Android)
            {
                FinishCancelledOnAndroid();
                return;
            }

            var payload = new UnityFurnitureEditorResultPayload
            {
                propertyId = propertyId ?? string.Empty,
                status = "Cancelled",
                message = "Cancelled by user."
            };
            FinishWithResult(JsonUtility.ToJson(payload));
        }

        private static void FinishCancelledOnAndroid()
        {
            if (Application.platform != RuntimePlatform.Android)
            {
                return;
            }

            try
            {
                using var activityClass = new AndroidJavaClass(ActivityClass);
                activityClass.CallStatic("finishCancelled");
            }
            catch (System.Exception exception)
            {
                Debug.LogError("UnityFurnitureEditor: failed to finish cancelled on Android.\n" + exception);
            }
        }
    }
}
