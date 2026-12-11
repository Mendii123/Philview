package com.example.philview_mobile.unity;

import android.app.Activity;
import android.content.Intent;
import android.os.Bundle;
import com.unity3d.player.UnityPlayerActivity;

public class UnityFurniturePlayerActivity extends UnityPlayerActivity {
    private static final String EXTRA_SESSION_PAYLOAD = "unityFurnitureEditor.sessionPayload";
    private static final String EXTRA_RESULT_PAYLOAD = "unityFurnitureEditor.resultPayload";

    private static UnityFurniturePlayerActivity activeActivity;
    private static String launchPayload;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        activeActivity = this;
        Intent intent = getIntent();
        launchPayload = intent != null ? intent.getStringExtra(EXTRA_SESSION_PAYLOAD) : null;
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
        // Unity native quit — return to host via Cancel result if not already finishing.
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
            if (activity.isFinishing() || activity.isDestroyed()) {
                return;
            }
            Intent resultIntent = new Intent();
            resultIntent.putExtra(EXTRA_RESULT_PAYLOAD, resultPayload);
            activity.setResult(Activity.RESULT_OK, resultIntent);
            activity.finish();
        });
    }

    public static void finishCancelled() {
        final UnityFurniturePlayerActivity activity = activeActivity;
        if (activity == null || activity.isFinishing() || activity.isDestroyed()) {
            return;
        }
        activity.runOnUiThread(() -> {
            if (activity.isFinishing() || activity.isDestroyed()) {
                return;
            }
            activity.setResult(Activity.RESULT_CANCELED);
            activity.finish();
        });
    }
}
