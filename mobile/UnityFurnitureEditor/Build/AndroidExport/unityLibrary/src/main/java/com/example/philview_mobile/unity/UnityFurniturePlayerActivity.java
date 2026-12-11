package com.example.philview_mobile.unity;

import android.app.Activity;
import android.content.Intent;
import android.os.Bundle;
import android.util.Log;

import java.io.File;
import java.io.FileOutputStream;
import java.nio.charset.StandardCharsets;

import com.unity3d.player.UnityPlayerActivity;

public class UnityFurniturePlayerActivity extends UnityPlayerActivity {
    private static final String EXTRA_SESSION_PAYLOAD = "unityFurnitureEditor.sessionPayload";
    private static final String EXTRA_RESULT_PAYLOAD = "unityFurnitureEditor.resultPayload";
    private static final String EXTRA_RESULT_FILE_PATH = "unityFurnitureEditor.resultFilePath";

    private static UnityFurniturePlayerActivity activeActivity;
    private static String launchPayload;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        activeActivity = this;
        Intent intent = getIntent();
        launchPayload = intent != null ? intent.getStringExtra(EXTRA_SESSION_PAYLOAD) : null;
        Log.d("UnityFurnitureEditor", "UnityFurniturePlayerActivity onCreate, payload bytes=" + (launchPayload != null ? launchPayload.length() : 0));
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
                    "unity_furniture_editor_result_" + System.currentTimeMillis() + ".json"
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
