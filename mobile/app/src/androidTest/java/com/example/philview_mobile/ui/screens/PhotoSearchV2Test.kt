package com.example.philview_mobile.ui.screens

import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Color
import android.net.Uri
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.hasScrollAction
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performScrollToNode
import androidx.exifinterface.media.ExifInterface
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import com.example.philview_mobile.ui.theme.PhilViewMobileTheme
import com.example.philview_mobile.util.PhotoMatchListing
import com.example.philview_mobile.util.PhotoSearchResult
import com.example.philview_mobile.util.PhotoVerdict
import com.example.philview_mobile.util.TAKEN_LISTING_NOTICE
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import java.io.File

/**
 * Photo search v2 (2026-11-10) on a real Android runtime: the EXIF turn uses the platform's Bitmap,
 * Matrix and ExifInterface, which a JVM unit test cannot, and the two verdicts are drawn by the real
 * screen from a stubbed route answer (the production route may still answer v1). The listings come
 * from the live catalogue (`properties/` is public read), so the names below are production's.
 */
@OptIn(ExperimentalTestApi::class)
@RunWith(AndroidJUnit4::class)
class PhotoSearchV2Test {
    @get:Rule val compose = createComposeRule()

    private val context = InstrumentationRegistry.getInstrumentation().targetContext

    /** A 40x20 photo stored the way a phone stores a portrait shot: left half red, EXIF Orientation 6. */
    private fun portraitShot(): File {
        val stored = Bitmap.createBitmap(40, 20, Bitmap.Config.ARGB_8888)
        for (x in 0 until 40) for (y in 0 until 20) stored.setPixel(x, y, if (x < 20) Color.RED else Color.BLUE)
        val file = File(context.cacheDir, "portrait_shot.jpg")
        file.outputStream().use { stored.compress(Bitmap.CompressFormat.JPEG, 95, it) }
        ExifInterface(file.absolutePath).apply {
            setAttribute(ExifInterface.TAG_ORIENTATION, ExifInterface.ORIENTATION_ROTATE_90.toString())
            saveAttributes()
        }
        return file
    }

    @Test fun aPortraitShotIsUploadedUpright() {
        val bytes = prepareImageForUpload(context, Uri.fromFile(portraitShot()))!!
        val sent = BitmapFactory.decodeByteArray(bytes, 0, bytes.size)
        // Upright = a quarter turn clockwise: 20 wide, 40 tall, the stored left (red) half on top.
        assertEquals(20, sent.width)
        assertEquals(40, sent.height)
        val top = sent.getPixel(10, 5)
        val bottom = sent.getPixel(10, 35)
        assertTrue("top should be red, was ${Integer.toHexString(top)}", Color.red(top) > 200 && Color.blue(top) < 60)
        assertTrue("bottom should be blue, was ${Integer.toHexString(bottom)}", Color.blue(bottom) > 200 && Color.red(bottom) < 60)
    }

    private fun showVerdict(result: PhotoSearchResult) {
        val photo = Uri.fromFile(portraitShot())
        compose.setContent {
            PhilViewMobileTheme {
                ImageSearchScreen(
                    onNavigate = {},
                    onBack = {},
                    initialImage = photo,
                    search = { _, _, _, _ -> PhotoSearchOutcome.Verdict(result) }
                )
            }
        }
    }

    private fun waitForText(text: String, substring: Boolean = false) =
        compose.waitUntil(20_000) { compose.onAllNodes(hasText(text, substring = substring)).fetchSemanticsNodes().isNotEmpty() }

    @Test fun identifiedShowsTheListingAsTheBestMatch() {
        showVerdict(PhotoSearchResult(PhotoVerdict.IDENTIFIED, listOf(PhotoMatchListing(null, "Le Top House", 0.81, null))))
        waitForText("This looks like Le Top House in", substring = true)
        compose.onNodeWithText("Best Match").assertExists()
        waitForText("Match 81%") // the card, once the catalogue has answered
    }

    @Test fun similarShowsUpToThreeCardsAndHidesATakenHouse() {
        showVerdict(
            PhotoSearchResult(
                PhotoVerdict.SIMILAR,
                listOf(
                    PhotoMatchListing(null, "Summerfield Home", 0.58, null),
                    PhotoMatchListing(null, "Villa Hasen", 0.55, "Sold"),
                    PhotoMatchListing(null, "Le Top House", 0.52, null),
                )
            )
        )
        waitForText("Closest in style: Summerfield Home, Villa Hasen (Sold), Le Top House.", substring = true)
        compose.onNodeWithText("Similar in Style").assertExists()
        waitForText("Similar in style")
        // Villa Hasen is Sold: its card carries the taken-listing notice instead of price and specs.
        compose.onNode(hasScrollAction()).performScrollToNode(hasText(TAKEN_LISTING_NOTICE))
        compose.onNodeWithText(TAKEN_LISTING_NOTICE).assertExists()
    }

    @Test fun noneSaysSoAndOffersTheCatalogue() {
        showVerdict(PhotoSearchResult(PhotoVerdict.NONE, emptyList()))
        waitForText("I couldn't match that to our listings. You can browse all our properties below.")
        compose.onNodeWithText("Suggested Properties").assertExists()
    }
}
