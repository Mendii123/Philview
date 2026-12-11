package com.example.philview_mobile.ui.screens

import android.os.SystemClock
import android.view.MotionEvent
import android.view.View
import android.view.ViewGroup
import androidx.compose.ui.test.assertIsNotSelected
import androidx.compose.ui.test.assertIsSelected
import androidx.compose.ui.test.hasClickAction
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.junit4.createAndroidComposeRule
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.onLast
import androidx.compose.ui.test.onRoot
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performTouchInput
import androidx.compose.ui.test.swipeLeft
import androidx.test.ext.junit.runners.AndroidJUnit4
import com.example.philview_mobile.MainActivity
import com.example.philview_mobile.data.FirebaseProvider
import com.example.philview_mobile.model.Lot
import com.example.philview_mobile.model.LotStatus
import com.example.philview_mobile.util.centroid
import com.example.philview_mobile.util.decodeLotShape
import com.example.philview_mobile.util.toGroundPoint
import com.example.philview_mobile.util.toLatLng
import com.example.philview_mobile.util.sortLots
import com.google.android.gms.maps.CameraUpdateFactory
import com.google.android.gms.maps.GoogleMap
import com.google.android.gms.maps.MapView
import com.google.android.gms.tasks.Tasks
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith

/**
 * Read-only live integration check. Requires a signed-in test customer, an authorized Maps key,
 * and the public available parcel blk19-lot4. It never creates or changes a business record.
 * Uses the real map projection: selection-card padding, pans and device density move screen pixels.
 */
@RunWith(AndroidJUnit4::class)
class MapInteractionTest {
    @get:Rule
    val compose = createAndroidComposeRule<MainActivity>()

    @Test
    fun filteredParcelCannotOpenAndRestoringFilterRestoresHitTesting() {
        assertNotNull("Sign in a test customer before running the map check", FirebaseProvider.auth.currentUser)
        val document = Tasks.await(
            FirebaseProvider.firestore.collection("lots").document("blk19-lot4").get(),
            20, TimeUnit.SECONDS
        )
        assertEquals("The read-only probe requires an available fixture", "available", document.getString("status"))
        val shape = decodeLotShape(document.get("shape"))
        assertTrue("The probe parcel needs a real polygon", shape.points.size >= 3)
        val target = toGroundPoint(centroid(shape)).toLatLng()
        val label = "Block 19, Lot 4"

        compose.waitUntil(30_000) {
            compose.onAllNodesWithText("Properties").fetchSemanticsNodes().isNotEmpty() ||
                compose.onAllNodesWithText("Skip").fetchSemanticsNodes().isNotEmpty()
        }
        if (compose.onAllNodesWithText("Skip").fetchSemanticsNodes().isNotEmpty()) {
            compose.onNodeWithText("Skip").performClick()
        }
        compose.onAllNodesWithText("Properties").onLast().performClick()
        compose.onNodeWithText("Map").performClick()

        var mapView: MapView? = null
        compose.waitUntil(20_000) {
            compose.runOnUiThread { mapView = findMapView(compose.activity.window.decorView) }
            mapView != null
        }
        val view = requireNotNull(mapView)
        val ready = CountDownLatch(1)
        lateinit var map: GoogleMap
        compose.runOnUiThread {
            view.getMapAsync {
                map = it
                ready.countDown()
            }
        }
        assertTrue("Google Map did not initialize", ready.await(20, TimeUnit.SECONDS))
        compose.waitUntil(20_000) {
            compose.onAllNodesWithText("Loading map…").fetchSemanticsNodes().isEmpty()
        }

        fun selectParcel() {
            compose.runOnUiThread {
                map.moveCamera(CameraUpdateFactory.newLatLngZoom(target, 18f))
            }
            compose.waitForIdle()
            // Compose idleness does not wait for Maps' separate renderer/projection to settle.
            // In particular, filtering a selected parcel changes the map's content padding.
            SystemClock.sleep(300)
            val downTime = SystemClock.uptimeMillis()
            var x = 0f
            var y = 0f
            compose.runOnUiThread {
                val point = map.projection.toScreenLocation(target)
                x = point.x.toFloat()
                y = point.y.toFloat()
                assertTrue("Parcel is outside the map", x in 0f..view.width.toFloat() && y in 0f..view.height.toFloat())
                val event = MotionEvent.obtain(downTime, downTime, MotionEvent.ACTION_DOWN, x, y, 0)
                view.dispatchTouchEvent(event)
                event.recycle()
            }
            SystemClock.sleep(80)
            compose.runOnUiThread {
                val event = MotionEvent.obtain(downTime, SystemClock.uptimeMillis(), MotionEvent.ACTION_UP, x, y, 0)
                view.dispatchTouchEvent(event)
                event.recycle()
            }
            compose.waitForIdle()
        }

        val available = compose.onNode(hasText("Available") and hasClickAction())
        available.assertIsSelected()
        // Crossing the locator/detail threshold must bring interactive parcels back too.
        compose.runOnUiThread { map.moveCamera(CameraUpdateFactory.newLatLngZoom(target, 13f)) }
        SystemClock.sleep(300)
        repeat(3) {
            selectParcel()
            compose.waitUntil(10_000) { compose.onAllNodesWithText(label).fetchSemanticsNodes().isNotEmpty() }
            available.performClick().assertIsNotSelected()
            compose.waitUntil(5_000) { compose.onAllNodesWithText(label).fetchSemanticsNodes().isEmpty() }
            selectParcel()
            assertTrue("A hidden parcel opened its card", compose.onAllNodesWithText(label).fetchSemanticsNodes().isEmpty())
            available.performClick().assertIsSelected()
            selectParcel()
            compose.waitUntil(10_000) { compose.onAllNodesWithText(label).fetchSemanticsNodes().isNotEmpty() }
            compose.onNodeWithText("Close").performClick()
        }

        compose.onNodeWithText("Nearby").performClick().assertIsSelected()
        compose.onNodeWithText("Nearby").performClick().assertIsNotSelected()
        compose.onNodeWithText("Site plan").performClick().assertIsNotSelected()
        compose.onNodeWithText("Site plan").performClick().assertIsSelected()
        compose.onNodeWithText("2D plan").performClick().assertIsSelected()
        compose.onNodeWithText("2D plan").performClick().assertIsNotSelected()
        compose.onNodeWithText("Full map").performClick()
        compose.onNodeWithText("Exit full map").performClick()
        compose.onNodeWithText("List").performClick()
        compose.onRoot().performTouchInput { swipeLeft() }
        compose.waitUntil(5_000) {
            compose.onAllNodesWithText("Appointments").fetchSemanticsNodes().isNotEmpty()
        }
    }

    @Test
    fun rapidFilterReversalRestoresAParcelFromTheFirstPaintBatch() {
        assertNotNull("Keep the existing test customer signed in", FirebaseProvider.auth.currentUser)
        val candidates = Tasks.await(
            FirebaseProvider.firestore.collection("lots").whereEqualTo("status", "available").get(),
            20, TimeUnit.SECONDS
        )
        // Use the same numeric block/natural lot order as listenLots, rather than Firestore ID order.
        val parcel = sortLots(candidates.documents.map { document ->
            Lot(
                id = document.id,
                block = (document.get("block") as? Number)?.toInt(),
                number = document.get("number").toString(),
                status = LotStatus.Available,
                shape = decodeLotShape(document.get("shape"))
            )
        }).first { it.isRenderable }
        val target = toGroundPoint(centroid(parcel.shape)).toLatLng()
        val label = "Block ${parcel.block}, Lot ${parcel.number}"

        compose.waitUntil(30_000) { compose.onAllNodesWithText("Properties").fetchSemanticsNodes().isNotEmpty() }
        compose.onAllNodesWithText("Properties").onLast().performClick()
        compose.onNodeWithText("Map").performClick()
        var mapView: MapView? = null
        compose.waitUntil(20_000) {
            compose.runOnUiThread { mapView = findMapView(compose.activity.window.decorView) }
            mapView != null
        }
        val view = requireNotNull(mapView)
        val ready = CountDownLatch(1)
        lateinit var map: GoogleMap
        compose.runOnUiThread { view.getMapAsync { map = it; ready.countDown() } }
        assertTrue(ready.await(20, TimeUnit.SECONDS))
        compose.waitUntil(20_000) { compose.onAllNodesWithText("Loading map…").fetchSemanticsNodes().isEmpty() }
        compose.runOnUiThread { map.moveCamera(CameraUpdateFactory.newLatLngZoom(target, 18f)) }
        compose.waitForIdle()
        SystemClock.sleep(300)

        val available = compose.onNode(hasText("Available") and hasClickAction())
        available.assertIsSelected()
        val chip = available.fetchSemanticsNode().boundsInWindow.center
        fun tap(x: Float, y: Float, dispatch: (MotionEvent) -> Unit) {
            val started = SystemClock.uptimeMillis()
            compose.runOnUiThread {
                MotionEvent.obtain(started, started, MotionEvent.ACTION_DOWN, x, y, 0).also { dispatch(it); it.recycle() }
            }
            SystemClock.sleep(20)
            compose.runOnUiThread {
                MotionEvent.obtain(started, SystemClock.uptimeMillis(), MotionEvent.ACTION_UP, x, y, 0).also { dispatch(it); it.recycle() }
            }
        }
        repeat(3) {
            // Raw events avoid performClick's idle wait, so the second request interrupts paint.
            tap(chip.x, chip.y) { compose.activity.dispatchTouchEvent(it) }
            SystemClock.sleep(20)
            tap(chip.x, chip.y) { compose.activity.dispatchTouchEvent(it) }
            compose.waitForIdle()
            available.assertIsSelected()
            compose.runOnUiThread { map.moveCamera(CameraUpdateFactory.newLatLngZoom(target, 18f)) }
            compose.waitForIdle()
            SystemClock.sleep(300)
            var x = 0f
            var y = 0f
            compose.runOnUiThread {
                val point = map.projection.toScreenLocation(target)
                x = point.x.toFloat(); y = point.y.toFloat()
            }
            tap(x, y) { view.dispatchTouchEvent(it) }
            compose.waitUntil(10_000) { compose.onAllNodesWithText(label).fetchSemanticsNodes().isNotEmpty() }
            compose.onNodeWithText("Close").performClick()
        }
    }

    private fun findMapView(view: View): MapView? {
        if (view is MapView) return view
        if (view is ViewGroup) {
            for (index in 0 until view.childCount) {
                findMapView(view.getChildAt(index))?.let { return it }
            }
        }
        return null
    }
}
