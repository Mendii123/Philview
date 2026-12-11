package com.example.philview_mobile.util

import org.junit.Assert.assertEquals
import org.junit.Test

/**
 * AR record/replay. Live AR cannot run on the emulator (its virtual-scene camera freezes every
 * frame's timestamp), so a debug build can instead record a real room once on a phone and replay it
 * through ARCore's Recording & Playback API. The mode is chosen purely from which trigger files
 * exist in the app's `ar-dataset/` folder, so it is decided here, with no `Context` or ARCore.
 */
class ArDatasetModeTest {

    private val now = 1_727_300_000_000L

    @Test
    fun `no trigger files means live AR`() {
        assertEquals(ArDatasetMode.Live, resolveArDatasetMode(isDebuggable = true, fileNames = emptySet(), nowMillis = now))
    }

    @Test
    fun `a record marker records this session to a timestamped file`() {
        assertEquals(
            ArDatasetMode.Record("recording-$now.mp4"),
            resolveArDatasetMode(isDebuggable = true, fileNames = setOf("record"), nowMillis = now)
        )
    }

    @Test
    fun `a playback dataset replays it`() {
        assertEquals(
            ArDatasetMode.Playback("playback.mp4"),
            resolveArDatasetMode(isDebuggable = true, fileNames = setOf("playback.mp4"), nowMillis = now)
        )
    }

    /** Replaying is the testing intent; recording the replay back out would only fill the disk. */
    @Test
    fun `playback wins when both triggers are present`() {
        assertEquals(
            ArDatasetMode.Playback("playback.mp4"),
            resolveArDatasetMode(isDebuggable = true, fileNames = setOf("record", "playback.mp4"), nowMillis = now)
        )
    }

    /** A release build must never read a file on disk and swap the customer's camera for a video. */
    @Test
    fun `a non-debuggable build is always live, whatever files exist`() {
        assertEquals(
            ArDatasetMode.Live,
            resolveArDatasetMode(isDebuggable = false, fileNames = setOf("record", "playback.mp4"), nowMillis = now)
        )
    }

    /**
     * The folder also holds this feature's own output. A finished `recording-*.mp4`, a half-copied
     * `playback.mp4.part` or a differently-cased name must not switch the mode — only the two exact
     * names do.
     */
    @Test
    fun `near-miss names do not trigger anything`() {
        assertEquals(
            ArDatasetMode.Live,
            resolveArDatasetMode(
                isDebuggable = true,
                fileNames = setOf("recording-1.mp4", "playback.mp4.part", "Record", "PLAYBACK.MP4", "record.txt"),
                nowMillis = now
            )
        )
    }
}
