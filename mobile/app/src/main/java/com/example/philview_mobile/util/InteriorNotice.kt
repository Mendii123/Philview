package com.example.philview_mobile.util

/**
 * One "New Interior Request" notice per review (Bench, 2026-10-03). Production held 12 identical
 * notices for ONE request because every submit notified every director. A resubmit while the
 * request is still Pending updates it silently; after a decision it starts a new review and
 * notifies once. The web repo's `/api/notify-role` also drops a same-sender unread duplicate, which
 * covers APKs older than this one.
 *
 * `existingStatus` comes from the screen's own interiors listener, never a `get()` -- the read rule
 * denies a get of a doc that does not exist yet.
 */
fun shouldNotifyDirectorsOfInteriorSubmit(existingStatus: String?): Boolean =
    existingStatus == null || !existingStatus.equals("Pending", ignoreCase = true)

/** `interiors/{userId}_{propertyId}` -- one request per property; the id the web review card opens. */
fun interiorRequestDocId(userId: String, propertyId: String): String = "${userId}_$propertyId"

/** `details` holds one line per floor ("Floor 1: Bachelor Dresser — 1 item"). */
fun interiorSummaryLines(details: String): List<String> =
    details.split('\n').map { it.trim() }.filter { it.isNotEmpty() }
