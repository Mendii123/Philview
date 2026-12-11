package com.example.philview_mobile.util

/** Firestore caps a write batch at 500 operations; stay under it (web uses the same 450). */
const val NOTIFICATION_BATCH_SIZE = 450

/** The ids for "Mark all read" / "Clear all", split into batch-sized chunks, duplicates and blanks dropped. */
fun notificationBatches(ids: List<String>): List<List<String>> =
    ids.filter { it.isNotBlank() }.distinct().chunked(NOTIFICATION_BATCH_SIZE)
