package com.example.philview_mobile.util

import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.doubleOrNull
import kotlinx.serialization.json.intOrNull
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive

/**
 * Image search inside the Philip chat (team QA 2026-10-28, nesties): the Dashboard's "Image Search a
 * Property" tile is gone and a photo is attached in the chat instead, as on the website.
 *
 * **One interface, two models, kept apart.** A photo goes ONLY to the website's image search
 * (`/api/image-search`, since 2026-11-12 the app's one path); it is never sent to Philip's language
 * model, and Philip's text turns never reach the image model. The chat only
 * shows both. This file decides what the chat says about a search, with the same sentences as web's
 * `/api/image-search` route so the two platforms answer a photo the same way.
 */
data class ImageSearchChatReply(
    val text: String,
    /** The matched listing, for the "View ..." button; null when nothing matched. */
    val propertyId: String? = null,
    val propertyName: String? = null,
    /** True when the reply offers "Browse all properties" instead of a match. */
    val browseAll: Boolean = false,
)

/** What the customer's own bubble says (also what the shared history keeps: an image is not saved). */
const val IMAGE_SEARCH_CHAT_USER_TEXT = "Sent a photo to find a similar property."

/** The match must beat this similarity, as on web (`IMAGE_MATCH_MIN_SIMILARITY`). */
const val IMAGE_SEARCH_CHAT_MIN_SCORE = 0.55

data class ImageSearchChatMatch(val propertyId: String, val name: String, val location: String, val score: Double)

fun imageSearchChatReply(
    /** The vision call's own error, when it failed. */
    visionError: String?,
    /** False when no listing carries an `imageEmbedding` yet. */
    catalogHasEmbeddings: Boolean,
    best: ImageSearchChatMatch?,
): ImageSearchChatReply {
    if (visionError != null) {
        return ImageSearchChatReply(
            when {
                visionError.contains("Unable to read image", ignoreCase = true) ->
                    "I couldn't open that photo. Please choose another one."
                visionError.contains("starting", ignoreCase = true) ->
                    "The vision service is starting up. Please try again in about 30 seconds."
                else -> "I wasn't able to analyze that image right now. Please try again in a moment."
            }
        )
    }
    if (best != null && best.score > IMAGE_SEARCH_CHAT_MIN_SCORE) {
        val where = best.location.trim()
        return ImageSearchChatReply(
            text = "I found a property that closely matches your image: **${best.name}**" +
                (if (where.isNotEmpty()) " in $where" else "") + ". Would you like to view it?",
            propertyId = best.propertyId,
            propertyName = best.name,
        )
    }
    return ImageSearchChatReply(
        text = if (!catalogHasEmbeddings) {
            "I analyzed your image but our property database hasn't been indexed for visual search yet. Browse all listings below."
        } else {
            "I analyzed your image but couldn't find a close match in our current listings. Browse all properties below."
        },
        browseAll = true,
    )
}

/**
 * Photo search v2 (2026-11-10): the website's `/api/image-search` matches the photo and answers
 * `version: 2` with a verdict and the top three listings. Android asks that route first and only falls
 * back to the old Space `/embed` + on-device scan when the route fails or still answers v1.
 * The sentences below are the fixed contract with web, which composes the same ones.
 */
object PhotoVerdict {
    const val IDENTIFIED = "identified"
    const val SIMILAR = "similar"
    const val NONE = "none"
    val ALL = listOf(IDENTIFIED, SIMILAR, NONE)
}

/** One listing in a v2 answer. The route adds `status` only to a non-Available (taken) listing. */
data class PhotoMatchListing(val propertyId: String?, val name: String, val score: Double?, val status: String?) {
    /** One buyer per house: the route's `restricted`, read from the status it sent. */
    val restricted: Boolean get() = status != null && !status.equals("Available", ignoreCase = true)
}

data class PhotoSearchResult(val verdict: String, val matches: List<PhotoMatchListing>)

/**
 * The route's body as a v2 answer, or null when it is not one (no `version: 2`, an unknown verdict, a
 * match verdict with no listing, or not JSON) -- null means "use the old path".
 */
/** What a photo search says when it gets no v2 verdict and the route sent no sentence of its own. */
const val PHOTO_SEARCH_FAILED = "I wasn't able to analyze that image right now. Please try again in a moment."

/**
 * The failure line for a route answer that is not a v2 verdict: the route's own `reply` when it carries
 * no action (starting up, the rate limit, a refused file), else [PHOTO_SEARCH_FAILED]. A reply WITH an
 * action is the route's server-side v1 answer, whose "Would you like to view it?" has no button here.
 */
fun photoSearchFailure(body: String?): String = runCatching {
    val obj = Json.parseToJsonElement(body.orEmpty()).jsonObject
    obj["reply"]?.jsonPrimitive?.contentOrNull?.trim()?.takeIf { it.isNotEmpty() && obj["action"] == null }
}.getOrNull() ?: PHOTO_SEARCH_FAILED

fun parsePhotoSearchV2(body: String): PhotoSearchResult? = runCatching {
    val obj = Json.parseToJsonElement(body).jsonObject
    if (obj["version"]?.jsonPrimitive?.intOrNull != 2) return null
    val verdict = obj["verdict"]?.jsonPrimitive?.contentOrNull?.takeIf { it in PhotoVerdict.ALL } ?: return null
    val matches = (obj["matches"] as? JsonArray).orEmpty().mapNotNull { element ->
        val m = element as? JsonObject ?: return@mapNotNull null
        val name = m["name"]?.jsonPrimitive?.contentOrNull?.trim().orEmpty()
        if (name.isEmpty()) return@mapNotNull null
        PhotoMatchListing(
            propertyId = m["propertyId"]?.jsonPrimitive?.contentOrNull?.trim()?.ifEmpty { null },
            name = name,
            score = m["score"]?.jsonPrimitive?.doubleOrNull,
            status = m["status"]?.jsonPrimitive?.contentOrNull,
        )
    }.take(3)
    if (verdict != PhotoVerdict.NONE && matches.isEmpty()) return null
    PhotoSearchResult(verdict, matches)
}.getOrNull()

/**
 * The reply both platforms give a v2 verdict: web's `photoMatchReply()` (`src/lib/photoMatch.ts`),
 * word for word, `**bold**` included. [topLocation] is the identified listing's location from the
 * catalogue (the route's matches do not carry it).
 */
fun photoVerdictText(result: PhotoSearchResult, topLocation: String? = null): String {
    val top = result.matches.firstOrNull()
    if (result.verdict == PhotoVerdict.IDENTIFIED && top != null) {
        if (top.restricted) return "This looks like **${top.name}**. $TAKEN_LISTING_NOTICE"
        val where = topLocation?.trim().orEmpty()
        return "This looks like **${top.name}**" + (if (where.isNotEmpty()) " in $where" else "") + ". Would you like to view it?"
    }
    if (result.verdict == PhotoVerdict.SIMILAR && top != null) {
        val names = result.matches.map { if (it.restricted) "${it.name} (${it.status})" else it.name }
        return "I couldn't match that photo to one of our listings. Closest in style: ${names.joinToString(", ")}."
    }
    return "I couldn't match that to our listings. You can browse all our properties below."
}

/**
 * The chat bubble for a v2 answer, with web's actions: identified and open -> "View ...";
 * none -> "Browse all properties"; similar, and an identified house that is taken -> no button.
 */
fun photoSearchChatReply(result: PhotoSearchResult, topLocation: String? = null): ImageSearchChatReply {
    val text = photoVerdictText(result, topLocation)
    val top = result.matches.firstOrNull()
    return when {
        result.verdict == PhotoVerdict.IDENTIFIED && top != null && !top.restricted && top.propertyId != null ->
            ImageSearchChatReply(text, propertyId = top.propertyId, propertyName = top.name)
        result.verdict == PhotoVerdict.NONE -> ImageSearchChatReply(text, browseAll = true)
        else -> ImageSearchChatReply(text)
    }
}
