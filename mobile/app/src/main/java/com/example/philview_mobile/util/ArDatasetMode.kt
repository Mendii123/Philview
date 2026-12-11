package com.example.philview_mobile.util

/**
 * AR record/replay: which camera feed this AR session uses.
 *
 * Live AR cannot run on the emulator — its virtual-scene camera delivers every frame with one frozen
 * timestamp, so ARCore never sees an image. ARCore's Recording & Playback API replaces the camera
 * **and** the IMU with an MP4 dataset, so one real room recorded on a phone can be replayed on the
 * emulator, and plane detection becomes deterministic.
 *
 * There is no UI for this, on purpose. The trigger is a file in the app's INTERNAL files folder
 * (`files/ar-dataset/`), which only the app itself and `adb shell run-as com.example.philview_mobile`
 * can write — and `run-as` works only on a debuggable build. (Not the external files folder: on
 * Android 11+ `adb shell` is denied `/sdcard/Android/data/<pkg>/`, measured on API 30.)
 * - an empty [RECORD_MARKER] file → the next AR session is recorded to `recording-<epoch ms>.mp4`
 *   (the marker is consumed, so it records once);
 * - a [PLAYBACK_DATASET] file → every AR session replays it instead of using the camera.
 * Delete the file to go back to live AR.
 */
sealed interface ArDatasetMode {
    data object Live : ArDatasetMode
    data class Record(val outputFileName: String) : ArDatasetMode
    data class Playback(val datasetFileName: String) : ArDatasetMode
}

const val AR_DATASET_DIR = "ar-dataset"
const val RECORD_MARKER = "record"
const val PLAYBACK_DATASET = "playback.mp4"

/**
 * Only the two exact names count: the folder also holds this feature's own `recording-*.mp4`
 * output, and a half-copied `playback.mp4.part` must not start a replay.
 *
 * **Playback wins over record** — replaying is the testing intent, and recording the replay back out
 * would only fill the disk. **A non-debuggable build is always [ArDatasetMode.Live]**, so a release
 * build can never swap a customer's camera for a file on disk. (Every APK published so far is a
 * debug build, so in practice the file is the real gate.)
 */
fun resolveArDatasetMode(isDebuggable: Boolean, fileNames: Set<String>, nowMillis: Long): ArDatasetMode =
    when {
        !isDebuggable -> ArDatasetMode.Live
        PLAYBACK_DATASET in fileNames -> ArDatasetMode.Playback(PLAYBACK_DATASET)
        RECORD_MARKER in fileNames -> ArDatasetMode.Record("recording-$nowMillis.mp4")
        else -> ArDatasetMode.Live
    }
