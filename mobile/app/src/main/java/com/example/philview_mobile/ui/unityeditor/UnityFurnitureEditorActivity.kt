package com.example.philview_mobile.ui.unityeditor

import android.content.ActivityNotFoundException
import android.app.Activity
import android.content.Context
import android.content.Intent
import android.os.Bundle
import android.util.Log
import android.widget.Toast
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.contract.ActivityResultContracts
import androidx.activity.viewModels
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.platform.LocalContext
import androidx.lifecycle.lifecycleScope
import com.example.philview_mobile.MainActivity
import com.example.philview_mobile.data.AppPreferences
import com.example.philview_mobile.data.FirebaseProvider
import com.example.philview_mobile.model.Property
import com.example.philview_mobile.ui.editor.PropertyEditorActivity
import com.example.philview_mobile.ui.editor.PropertyEditorIntentCodec
import com.example.philview_mobile.ui.theme.PhilViewMobileTheme
import java.io.File
import kotlinx.coroutines.launch

class UnityFurnitureEditorActivity : ComponentActivity() {

    private val viewModel: UnityFurnitureEditorViewModel by viewModels()
    private var currentPropertyId: String = ""
    private var currentFloorId: String? = null

    private val unityEditorLauncher = registerForActivityResult(
        ActivityResultContracts.StartActivityForResult()
    ) { result ->
        val resultPayload = decodeUnityResult(result.data)

        when {
            resultPayload?.status == UnityFurnitureEditorResultStatus.Saved && resultPayload.layout != null -> {
                viewModel.markSaving()
                lifecycleScope.launch {
                    runCatching { viewModel.persistUnityResult(resultPayload) }
                        .onSuccess { message ->
                            // The APPLICATION context: this activity finishes on the next line, and a
                            // toast tied to it was cancelled before it drew ("Toast already killed" in
                            // logcat) -- a save the customer was never told had happened.
                            Toast.makeText(applicationContext, message, Toast.LENGTH_LONG).show()
                            redirectToAr(
                                propertyId = resultPayload.propertyId,
                                floorKey = resultPayload.layout.lastActiveFloorId
                            )
                        }
                        .onFailure { error ->
                            // A3: a Toast alone left this screen on its spinner reading "Waiting for
                            // Unity furniture editor...", which by now describes the wrong thing
                            // entirely. The failure has to persist on screen -- and it is logged,
                            // because a save that silently did not happen is the costliest kind.
                            Log.e(TAG, "persistUnityResult failed for property=${resultPayload.propertyId}", error)
                            viewModel.reportSaveFailure(error)
                        }
                }
            }

            resultPayload?.status == UnityFurnitureEditorResultStatus.Error -> {
                Toast.makeText(
                    applicationContext, // outlives the finish() in redirectToAr, see the save toast
                    resultPayload.message ?: "Unity editor closed with an error.",
                    Toast.LENGTH_LONG
                ).show()
                redirectToAr(
                    propertyId = resultPayload.propertyId.ifBlank { currentPropertyId },
                    floorKey = resultPayload.layout?.lastActiveFloorId ?: currentFloorId
                )
            }

            result.resultCode == Activity.RESULT_CANCELED || resultPayload?.status == UnityFurnitureEditorResultStatus.Cancelled -> {
                redirectToAr(
                    propertyId = resultPayload?.propertyId?.ifBlank { currentPropertyId } ?: currentPropertyId,
                    floorKey = resultPayload?.layout?.lastActiveFloorId ?: currentFloorId
                )
            }

            else -> {
                // B58: this branch used to redirect in complete silence. Anything reaching it is a
                // Unity return we could not interpret -- typically RESULT_OK carrying a payload that
                // failed to decode -- and saying nothing makes a lost edit look exactly like a clean
                // cancel. The customer's work is gone either way; they should at least know.
                Log.e(TAG, "unity result: uninterpretable return, resultCode=${result.resultCode}")
                Toast.makeText(
                    applicationContext, // outlives the finish() in redirectToAr, see the save toast
                    "The 3D editor closed unexpectedly. Any unsaved changes were not kept.",
                    Toast.LENGTH_LONG
                ).show()
                redirectToAr(
                    propertyId = currentPropertyId,
                    floorKey = currentFloorId
                )
            }
        }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()

        val propertyId = intent.getStringExtra(EXTRA_PROPERTY_ID).orEmpty()
        val floorId = intent.getStringExtra(EXTRA_FLOOR_ID)
        val entrySource = intent.getStringExtra(EXTRA_ENTRY_SOURCE).orEmpty().ifBlank { "unity_editor" }
        currentPropertyId = propertyId
        currentFloorId = floorId
        val propertySnapshot = PropertyEditorIntentCodec.decodeProperty(
            intent.getStringExtra(EXTRA_PROPERTY_SNAPSHOT)
        )

        viewModel.initialize(
            propertyId = propertyId,
            initialFloorId = floorId,
            entrySource = entrySource,
            initialProperty = propertySnapshot
        )

        setContent {
            val context = LocalContext.current
            val uiState by viewModel.uiState.collectAsState()
            val uid = FirebaseProvider.auth.currentUser?.uid.orEmpty()
            var policyAccepted by remember { mutableStateOf(false) }

            LaunchedEffect(uiState.launchPayloadJson, policyAccepted) {
                // Nothing opens until the interior customization policy is agreed (InteriorPolicyGate).
                if (!policyAccepted) return@LaunchedEffect
                val payloadJson = uiState.launchPayloadJson ?: return@LaunchedEffect
                val unityIntent = UnityFurnitureEditorAvailability.buildUnityLaunchIntent(
                    context = this@UnityFurnitureEditorActivity,
                    sessionPayloadJson = payloadJson
                ) ?: return@LaunchedEffect
                viewModel.markLaunchConsumed()
                runCatching { unityEditorLauncher.launch(unityIntent) }
                    .onFailure { error ->
                        val message = when (error) {
                            is ActivityNotFoundException -> {
                                "Unity editor activity is missing from this build. Open the current editor instead."
                            }

                            else -> error.localizedMessage
                                ?: "Unable to launch the Unity furniture editor."
                        }
                        viewModel.onUnityLaunchFailed(message)
                    }
            }

            PhilViewMobileTheme(darkTheme = AppPreferences.isDarkMode(context)) {
                UnityFurnitureEditorScreen(
                    uiState = uiState,
                    onOpenFallbackEditor = {
                        startActivity(
                            PropertyEditorActivity.createIntent(
                                context = context,
                                propertyId = propertyId,
                                floorId = floorId,
                                entrySource = entrySource,
                                propertySnapshot = propertySnapshot
                            )
                        )
                        finish()
                    },
                    onClose = { finish() }
                )
                if (!policyAccepted) {
                    InteriorPolicyGate(
                        uid = uid,
                        onAccepted = { policyAccepted = true },
                        onDeclined = { finish() }
                    )
                }
            }
        }
    }

    companion object {
        // Shared with the layout stores so one `adb logcat -s PhilviewEditor` covers the whole
        // editor subsystem -- save/load and now the Unity return path.
        private const val TAG = "PhilviewEditor"

        const val EXTRA_PROPERTY_ID = "propertyId"
        const val EXTRA_FLOOR_ID = "floorId"
        const val EXTRA_ENTRY_SOURCE = "entrySource"
        const val EXTRA_PROPERTY_SNAPSHOT = "propertySnapshot"

        fun createIntent(
            context: Context,
            propertyId: String,
            floorId: String? = null,
            entrySource: String = "unity_editor",
            propertySnapshot: Property? = null
        ) = Intent(context, UnityFurnitureEditorActivity::class.java).apply {
            putExtra(EXTRA_PROPERTY_ID, propertyId)
            putExtra(EXTRA_ENTRY_SOURCE, entrySource)
            propertySnapshot?.let {
                putExtra(EXTRA_PROPERTY_SNAPSHOT, PropertyEditorIntentCodec.encodeProperty(it))
            }
            if (!floorId.isNullOrBlank()) {
                putExtra(EXTRA_FLOOR_ID, floorId)
            }
        }
    }

    private fun redirectToAr(
        propertyId: String,
        floorKey: String?
    ) {
        if (propertyId.isBlank()) {
            finish()
            return
        }
        startActivity(
            MainActivity.createOpenArIntent(
                context = this,
                propertyId = propertyId,
                floorKey = floorKey
            )
        )
        finish()
    }

    private fun decodeUnityResult(data: Intent?): UnityFurnitureEditorResultPayload? {
        val resultFilePath = data?.getStringExtra(UnityFurnitureEditorContract.EXTRA_RESULT_FILE_PATH)
            ?.takeIf { it.isNotBlank() }

        if (resultFilePath != null) {
            val raw = runCatching { File(resultFilePath).takeIf { it.exists() }?.readText() }.getOrNull()
            // The file is deleted whether or not it decodes, so this is the last moment the payload
            // exists at all. B58: without the log below, a malformed result is unrecoverable for
            // diagnosis -- the exact shape that made B36 take a day.
            runCatching { File(resultFilePath).delete() }
            UnityFurnitureEditorIntentCodec.decodeResult(raw)?.let { return it }
            // Log the SHAPE, never the contents: a returned layout can carry signed model URLs
            // whose credential lives in the query string.
            Log.e(
                TAG,
                "decodeUnityResult: result file was present but did not decode " +
                    "(${raw?.length ?: 0} chars, file=${File(resultFilePath).name})"
            )
        }

        val inline = data?.getStringExtra(UnityFurnitureEditorContract.EXTRA_RESULT_PAYLOAD)
        val decoded = UnityFurnitureEditorIntentCodec.decodeResult(inline)
        if (decoded == null && !inline.isNullOrBlank()) {
            Log.e(TAG, "decodeUnityResult: inline result payload did not decode (${inline.length} chars)")
        }
        return decoded
    }
}
