package com.example.philview_mobile

import android.content.Context
import android.content.Intent
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.compose.runtime.SideEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalView
import androidx.core.view.WindowCompat
import com.example.philview_mobile.data.AppPreferences
import com.example.philview_mobile.ui.navigation.AppRoute
import com.example.philview_mobile.ui.theme.PhilViewMobileTheme
import com.example.philview_mobile.ui.navigation.PhilviewApp
import com.example.philview_mobile.ui.screens.ArReadinessCheckScreen
import com.example.philview_mobile.ui.screens.readInstalledVersionCode
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.asStateFlow
import java.net.HttpURLConnection
import java.net.URL

class MainActivity : ComponentActivity() {
    private val pendingArNavigation = MutableStateFlow<PendingArNavigation?>(null)

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        pendingArNavigation.value = extractArNavigation(intent)
        setContent {
            val context = LocalContext.current
            val view = LocalView.current
            var isDarkMode by remember { mutableStateOf(AppPreferences.isDarkMode(context)) }
            val externalArNavigation by pendingArNavigation.asStateFlow().collectAsState()

            SideEffect {
                val controller = WindowCompat.getInsetsController(window, view)
                // Most screens use a dark/brand-colored top bar behind the status bar.
                controller.isAppearanceLightStatusBars = false
                controller.isAppearanceLightNavigationBars = !isDarkMode
            }

            val installedVersion = remember { readInstalledVersionCode(context) ?: 0L }
            var arChecked by remember { mutableStateOf(AppPreferences.arCheckVersion(context) == installedVersion) }

            PhilViewMobileTheme(darkTheme = isDarkMode) {
                if (!arChecked) {
                    ArReadinessCheckScreen(onDone = {
                        AppPreferences.setArCheckVersion(context, installedVersion)
                        arChecked = true
                    })
                    return@PhilViewMobileTheme
                }
                PhilviewApp(
                    isDarkMode = isDarkMode,
                    pendingArNavigation = externalArNavigation,
                    onPendingArNavigationConsumed = { pendingArNavigation.value = null },
                    onToggleDarkMode = { enabled ->
                        isDarkMode = enabled
                        AppPreferences.setDarkMode(context, enabled)
                    }
                )
            }
        }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        pendingArNavigation.value = extractArNavigation(intent)
    }

    private fun extractArNavigation(intent: Intent?): PendingArNavigation? {
        val propertyId = intent?.getStringExtra(EXTRA_OPEN_AR_PROPERTY_ID)?.takeIf { it.isNotBlank() }
        val floorKey = intent?.getStringExtra(EXTRA_OPEN_AR_FLOOR_KEY)?.takeIf { it.isNotBlank() }
        val refreshToken = intent?.getStringExtra(EXTRA_OPEN_AR_REFRESH_TOKEN)
            ?.takeIf { it.isNotBlank() }
            ?: return null
        return PendingArNavigation(
            propertyId = propertyId,
            floorKey = floorKey,
            refreshToken = refreshToken
        )
    }

    data class PendingArNavigation(
        val propertyId: String?,
        val floorKey: String?,
        val refreshToken: String
    )

    companion object {
        private const val EXTRA_OPEN_AR_PROPERTY_ID = "main.openAr.propertyId"
        private const val EXTRA_OPEN_AR_FLOOR_KEY = "main.openAr.floorKey"
        private const val EXTRA_OPEN_AR_REFRESH_TOKEN = "main.openAr.refreshToken"

        fun createOpenArIntent(
            context: Context,
            propertyId: String,
            floorKey: String? = null
        ): Intent = Intent(context, MainActivity::class.java).apply {
            addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP)
            putExtra(EXTRA_OPEN_AR_PROPERTY_ID, propertyId)
            putExtra(EXTRA_OPEN_AR_REFRESH_TOKEN, System.currentTimeMillis().toString())
            if (!floorKey.isNullOrBlank()) {
                putExtra(EXTRA_OPEN_AR_FLOOR_KEY, floorKey)
            }
        }
    }
}
