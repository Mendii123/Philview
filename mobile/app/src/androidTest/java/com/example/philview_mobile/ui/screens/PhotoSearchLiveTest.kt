package com.example.philview_mobile.ui.screens

import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Matrix
import android.net.Uri
import android.util.Log
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.exifinterface.media.ExifInterface
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import com.example.philview_mobile.R
import com.example.philview_mobile.data.FirestoreRepository
import com.example.philview_mobile.model.Property
import com.example.philview_mobile.ui.theme.PhilViewMobileTheme
import kotlinx.coroutines.runBlocking
import org.junit.Assert.assertEquals
import org.junit.Assume.assumeTrue
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import java.io.File
import java.net.URL
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit

/**
 * LIVE photo search against production (philview.org's `/api/image-search`, the app's only path since
 * 2026-11-12), read-only: a listing's own catalogue picture is stored the way a phone stores a portrait
 * shot (pixels a quarter turn anticlockwise + EXIF Orientation 6) and searched. Runs only with
 * `-e live true`, since it calls real services.
 */
@RunWith(AndroidJUnit4::class)
class PhotoSearchLiveTest {
    @get:Rule val compose = createComposeRule()

    private val context = InstrumentationRegistry.getInstrumentation().targetContext
    private val target = "Malolos Home II"
    private lateinit var catalogue: List<Property>

    @Before fun load() {
        assumeTrue(InstrumentationRegistry.getArguments().getString("live") == "true")
        val latch = CountDownLatch(1)
        var list = emptyList<Property>()
        val reg = FirestoreRepository.listenProperties(onUpdate = { list = it; latch.countDown() })
        latch.await(30, TimeUnit.SECONDS)
        reg.remove()
        catalogue = list
    }

    /** The listing's catalogue picture stored sideways; [tagged] adds EXIF Orientation 6. */
    private fun sidewaysShot(tagged: Boolean): Uri {
        val listing = catalogue.first { it.name == target }
        val bytes = URL(listing.imageUrl).openStream().use { it.readBytes() }
        val upright = BitmapFactory.decodeByteArray(bytes, 0, bytes.size)
        val stored = Bitmap.createBitmap(upright, 0, 0, upright.width, upright.height, Matrix().apply { postRotate(-90f) }, true)
        val file = File(context.cacheDir, if (tagged) "live_tagged.jpg" else "live_untagged.jpg")
        file.outputStream().use { stored.compress(Bitmap.CompressFormat.JPEG, 92, it) }
        if (tagged) ExifInterface(file.absolutePath).apply {
            setAttribute(ExifInterface.TAG_ORIENTATION, ExifInterface.ORIENTATION_ROTATE_90.toString())
            saveAttributes()
        }
        return Uri.fromFile(file)
    }

    @Test fun aSidewaysPortraitShotFindsItsListing() = runBlocking {
        val web = context.getString(R.string.philview_web_base_url).trim().trimEnd('/')
        val outcome = searchByPhoto(context, web, sidewaysShot(tagged = true))
        Log.i("PhotoSearchLive", "outcome: $outcome".take(300))
        when (outcome) {
            is PhotoSearchOutcome.Verdict -> assertEquals(target, outcome.result.matches.first().name)
            is PhotoSearchOutcome.Failed -> throw AssertionError("search failed: ${outcome.error}")
        }
    }

    @Test fun theScreenShowsTheMatchForASidewaysShot() {
        val photo = sidewaysShot(tagged = true)
        compose.setContent { PhilViewMobileTheme { ImageSearchScreen(onNavigate = {}, onBack = {}, initialImage = photo) } }
        compose.waitUntil(120_000) { compose.onAllNodes(hasText("Best Match")).fetchSemanticsNodes().isNotEmpty() }
        compose.waitUntil(20_000) { compose.onAllNodes(hasText(target)).fetchSemanticsNodes().isNotEmpty() }
    }
}
