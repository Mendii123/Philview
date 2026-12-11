package com.example.philview_mobile.ui.screens

import androidx.compose.ui.graphics.RectangleShape

import android.app.Activity
import android.util.Log
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.Button
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.compose.LocalLifecycleOwner
import com.example.philview_mobile.util.ArReadiness
import com.example.philview_mobile.util.arReadinessOf
import com.google.ar.core.ArCoreApk
import kotlinx.coroutines.delay

/**
 * First launch after an install or update: asks ARCore whether Property AR can run on this phone and
 * offers the Google Play Services for AR install/update when it is missing or too old. READY moves on
 * by itself; every other answer shows one line and a Continue, so the app is never blocked.
 */
@Composable
fun ArReadinessCheckScreen(onDone: () -> Unit) {
    val context = LocalContext.current
    var readiness by remember { mutableStateOf(ArReadiness.CHECKING) }
    var attempt by remember { mutableIntStateOf(0) }

    LaunchedEffect(attempt) {
        readiness = ArReadiness.CHECKING
        // checkAvailability() answers UNKNOWN_CHECKING while it asks Google; ~5 s is the most we wait.
        repeat(25) {
            val availability = runCatching { ArCoreApk.getInstance().checkAvailability(context) }.getOrNull()
            val next = availability?.let(::arReadinessOf) ?: ArReadiness.UNKNOWN
            Log.i("PhilviewAr", "first-launch AR check: $availability -> $next")
            if (next != ArReadiness.CHECKING) {
                readiness = next
                if (next == ArReadiness.READY) onDone()
                return@LaunchedEffect
            }
            delay(200)
        }
        readiness = ArReadiness.UNKNOWN
    }

    // Back from the Play Store install: check again.
    val lifecycleOwner = LocalLifecycleOwner.current
    val currentReadiness by rememberUpdatedState(readiness)
    DisposableEffect(lifecycleOwner) {
        val observer = LifecycleEventObserver { _, event ->
            if (event == Lifecycle.Event.ON_RESUME && currentReadiness == ArReadiness.NEEDS_INSTALL) attempt++
        }
        lifecycleOwner.lifecycle.addObserver(observer)
        onDispose { lifecycleOwner.lifecycle.removeObserver(observer) }
    }

    Surface(modifier = Modifier.fillMaxSize(), color = MaterialTheme.colorScheme.background) {
        Column(
            modifier = Modifier.fillMaxSize().padding(32.dp),
            verticalArrangement = Arrangement.Center,
            horizontalAlignment = Alignment.CenterHorizontally
        ) {
            if (readiness == ArReadiness.CHECKING || readiness == ArReadiness.READY) {
                CircularProgressIndicator()
                Spacer(Modifier.height(16.dp))
                Text("Checking AR on this phone…", style = MaterialTheme.typography.bodyLarge)
                return@Column
            }
            Text(
                text = when (readiness) {
                    ArReadiness.NEEDS_INSTALL ->
                        "Property AR needs Google Play Services for AR, or a newer version of it. Install it now so AR can find your floor."
                    ArReadiness.UNSUPPORTED ->
                        "This phone does not support AR. Everything else in Philview works normally."
                    else ->
                        "We could not confirm AR support right now. You can still try Property AR later."
                },
                style = MaterialTheme.typography.bodyLarge,
                textAlign = TextAlign.Center
            )
            Spacer(Modifier.height(24.dp))
            if (readiness == ArReadiness.NEEDS_INSTALL) {
                Button(
                    modifier = Modifier.fillMaxWidth(),
                    onClick = {
                        val activity = context as? Activity ?: return@Button
                        runCatching { ArCoreApk.getInstance().requestInstall(activity, true) }
                            .onSuccess { if (it == ArCoreApk.InstallStatus.INSTALLED) attempt++ }
                    }, shape = RectangleShape
                ) { Text("Install AR services") }
                TextButton(onClick = onDone, shape = RectangleShape) { Text("Not now") }
            } else {
                Button(modifier = Modifier.fillMaxWidth(), onClick = onDone, shape = RectangleShape) { Text("Continue") }
            }
        }
    }
}
