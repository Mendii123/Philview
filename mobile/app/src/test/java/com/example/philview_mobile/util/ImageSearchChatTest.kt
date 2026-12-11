package com.example.philview_mobile.util

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** Team QA 2026-10-28: image search in the Philip chat. Sentences mirror web's /api/image-search. */
class ImageSearchChatTest {
    private val summerfield = ImageSearchChatMatch("p1", "Summerfield Home", "Block 14, Lot 6, Malolos Heights Estate", 0.82)

    @Test
    fun aGoodMatchNamesTheListingAndOffersIt() {
        val reply = imageSearchChatReply(null, true, summerfield)
        assertEquals(
            "I found a property that closely matches your image: **Summerfield Home** in Block 14, Lot 6, Malolos Heights Estate. Would you like to view it?",
            reply.text,
        )
        assertEquals("p1", reply.propertyId)
        assertFalse(reply.browseAll)
    }

    @Test
    fun aWeakMatchIsNotOfferedAndTheThresholdIsWebs() {
        assertEquals(0.55, IMAGE_SEARCH_CHAT_MIN_SCORE, 0.0)
        val reply = imageSearchChatReply(null, true, summerfield.copy(score = 0.3))
        assertNull(reply.propertyId)
        assertTrue(reply.browseAll)
        assertTrue(reply.text.startsWith("I analyzed your image but couldn't find a close match"))
        assertTrue(imageSearchChatReply(null, false, null).text.contains("hasn't been indexed for visual search yet"))
    }

    @Test
    fun aVisionFailureIsSaidPlainlyAndOffersNothing() {
        assertEquals(
            "The vision service is starting up. Please try again in about 30 seconds.",
            imageSearchChatReply("Vision service is starting. Try again in a minute.", true, null).text,
        )
        assertEquals("I couldn't open that photo. Please choose another one.", imageSearchChatReply("Unable to read image.", true, null).text)
        val other = imageSearchChatReply("Vision service error: HTTP 500", true, summerfield)
        assertEquals("I wasn't able to analyze that image right now. Please try again in a moment.", other.text)
        assertNull(other.propertyId)
        assertFalse(other.browseAll)
    }

    // Photo search v2 (2026-11-10): the website's verdict, and the sentences fixed with web.

    private val v2Similar = """{"reply":"x","version":2,"verdict":"similar","matches":[
        {"propertyId":"p1","name":"Summerfield Home","score":0.58},
        {"name":"Villa Hasen","status":"Sold"},
        {"propertyId":"p3","name":"Le Top House","score":0.51},
        {"propertyId":"p4","name":"Fourth","score":0.50}]}"""

    @Test
    fun aV2AnswerIsReadWithAtMostThreeListings() {
        val result = parsePhotoSearchV2(v2Similar)!!
        assertEquals(PhotoVerdict.SIMILAR, result.verdict)
        assertEquals(listOf("Summerfield Home", "Villa Hasen", "Le Top House"), result.matches.map { it.name })
        // A taken listing may come as name and status only.
        assertEquals(PhotoMatchListing(null, "Villa Hasen", null, "Sold"), result.matches[1])
        assertEquals(0.58, result.matches[0].score!!, 0.0)
    }

    @Test
    fun anythingButAV2AnswerMeansTheOldPath() {
        // v1: the production route before photo search v2.
        assertNull(parsePhotoSearchV2("""{"reply":"I found a property...","action":{"name":"show_property"}}"""))
        assertNull(parsePhotoSearchV2("""{"version":1,"verdict":"none","matches":[]}"""))
        assertNull(parsePhotoSearchV2("""{"version":2,"verdict":"maybe","matches":[]}"""))
        assertNull(parsePhotoSearchV2("""{"version":2,"verdict":"identified","matches":[]}"""))
        assertNull(parsePhotoSearchV2("<html>502</html>"))
        assertNull(parsePhotoSearchV2(""))
        assertEquals(PhotoSearchResult(PhotoVerdict.NONE, emptyList()), parsePhotoSearchV2("""{"version":2,"verdict":"none","matches":[]}"""))
    }

    @Test
    fun theThreeVerdictsSayWebsSentencesWordForWord() {
        // Web: src/lib/photoMatch.ts photoMatchReply(), pinned by src/__tests__/photoMatch.test.ts.
        val villa = PhotoMatchListing("p1", "Villa Hasen", 0.81, null)
        assertEquals(
            "This looks like **Villa Hasen** in Malolos. Would you like to view it?",
            photoVerdictText(PhotoSearchResult(PhotoVerdict.IDENTIFIED, listOf(villa)), "Malolos"),
        )
        assertEquals(
            "This looks like **Villa Hasen**. Would you like to view it?",
            photoVerdictText(PhotoSearchResult(PhotoVerdict.IDENTIFIED, listOf(villa))),
        )
        assertEquals(
            "This looks like **Villa Hasen**. $TAKEN_LISTING_NOTICE",
            photoVerdictText(PhotoSearchResult(PhotoVerdict.IDENTIFIED, listOf(villa.copy(status = "Sold"))), "Malolos"),
        )
        assertEquals(
            "I couldn't match that photo to one of our listings. Closest in style: Summerfield Home, Villa Hasen (Sold), Le Top House.",
            photoVerdictText(parsePhotoSearchV2(v2Similar)!!),
        )
        assertEquals(
            "I couldn't match that to our listings. You can browse all our properties below.",
            photoVerdictText(PhotoSearchResult(PhotoVerdict.NONE, emptyList())),
        )
    }

    @Test
    fun theChatOffersWhatWebsRouteOffers() {
        // identified + open -> View; none -> browse; similar and a taken identified house -> nothing.
        val identified = photoSearchChatReply(
            PhotoSearchResult(PhotoVerdict.IDENTIFIED, listOf(PhotoMatchListing("p1", "Summerfield Home", 0.81, null)))
        )
        assertEquals("p1", identified.propertyId)
        assertEquals("Summerfield Home", identified.propertyName)
        assertFalse(identified.browseAll)

        val similar = photoSearchChatReply(parsePhotoSearchV2(v2Similar)!!)
        assertNull(similar.propertyId)
        assertFalse(similar.browseAll)

        val taken = photoSearchChatReply(
            PhotoSearchResult(PhotoVerdict.IDENTIFIED, listOf(PhotoMatchListing("p2", "Villa Hasen", 0.8, "Sold")))
        )
        assertTrue(taken.text.endsWith(TAKEN_LISTING_NOTICE))
        assertNull(taken.propertyId)
        assertFalse(taken.browseAll)

        assertTrue(photoSearchChatReply(PhotoSearchResult(PhotoVerdict.NONE, emptyList())).browseAll)
    }

    @Test
    fun aRouteAnswerWithoutAVerdictShowsTheRoutesOwnSentenceOrOurs() {
        val starting = """{"reply":"The vision service is starting up. Please try again in about 30 seconds."}"""
        assertEquals("The vision service is starting up. Please try again in about 30 seconds.", photoSearchFailure(starting))
        // The server's v1 answer offers a button this screen cannot draw, so it gets the plain failure.
        val v1 = """{"reply":"I found a property... Would you like to view it?","action":{"name":"show_property"}}"""
        assertEquals(PHOTO_SEARCH_FAILED, photoSearchFailure(v1))
        assertEquals(PHOTO_SEARCH_FAILED, photoSearchFailure(null))
        assertEquals(PHOTO_SEARCH_FAILED, photoSearchFailure("<html>502</html>"))
        assertEquals(PHOTO_SEARCH_FAILED, photoSearchFailure("""{"reply":"  "}"""))
    }
}
