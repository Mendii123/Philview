package com.example.philview_mobile.ui.editor

import android.content.Context
import android.content.Intent
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.compose.ui.platform.LocalContext
import com.example.philview_mobile.data.AppPreferences
import com.example.philview_mobile.model.Property
import com.example.philview_mobile.ui.theme.PhilViewMobileTheme

class PropertyEditorActivity : ComponentActivity() {

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()

        val propertyId = intent.getStringExtra(EXTRA_PROPERTY_ID).orEmpty()
        val floorId = intent.getStringExtra(EXTRA_FLOOR_ID)
        val propertySnapshot = PropertyEditorIntentCodec.decodeProperty(
            intent.getStringExtra(EXTRA_PROPERTY_SNAPSHOT)
        )

        setContent {
            val context = LocalContext.current
            PhilViewMobileTheme(darkTheme = AppPreferences.isDarkMode(context)) {
                PropertyEditorScreen(
                    propertyId = propertyId,
                    initialFloorId = floorId,
                    initialProperty = propertySnapshot,
                    onClose = { finish() }
                )
            }
        }
    }

    companion object {
        const val EXTRA_PROPERTY_ID = "propertyId"
        const val EXTRA_FLOOR_ID = "floorId"
        const val EXTRA_ENTRY_SOURCE = "entrySource"
        const val EXTRA_PROPERTY_SNAPSHOT = "propertySnapshot"

        fun createIntent(
            context: Context,
            propertyId: String,
            floorId: String? = null,
            entrySource: String = "property_ar",
            propertySnapshot: Property? = null
        ) = Intent(context, PropertyEditorActivity::class.java).apply {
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
}
