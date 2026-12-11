package com.example.philview_mobile.util

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

/**
 * Pins the lists this app declares to `/api/mobile-agent`. The same literals are pinned in the web
 * repo's `src/__tests__/clientActionLists.test.ts` (`ANDROID_ACTION_NAMES` / `ANDROID_NAV_TARGETS`):
 * a change on either side fails that side's test until both are updated together.
 */
class ChatContractTest {

    @Test
    fun `declares web's 18 client actions, in web's order`() {
        assertEquals(
            listOf(
                "filter_properties", "clear_property_filters", "set_view_mode", "show_property",
                "close_property", "schedule_appointment", "submit_appointment", "reset_appointment_form",
                "toggle_appointment_form", "cancel_appointment", "dismiss_appointment",
                "view_confirmed_property", "open_ar_view", "show_balance", "show_responses",
                "show_company_details", "escalate_inquiry", "reschedule_appointment"
            ),
            ChatContract.ACTION_NAMES
        )
    }

    @Test
    fun `declares the mobile route's targets minus faqs`() {
        val route = listOf(
            "dashboard", "properties", "appointments", "balance", "company", "menu", "notifications",
            "image_search", "ar_viewer", "inquiries", "documents", "interiors", "myProperties", "wishlist",
            "faqs"
        )
        assertEquals(route - "faqs", ChatContract.NAV_TARGETS)
    }

    @Test
    fun `the customer's own screens open from chat (2026-10-05, Gap Register Q84)`() {
        assertEquals(ChatContract.Destination.INQUIRIES, ChatContract.destination("inquiries"))
        assertEquals(ChatContract.Destination.DOCUMENTS, ChatContract.destination("documents"))
        assertEquals(ChatContract.Destination.INTERIORS, ChatContract.destination("interiors"))
        // The web page id is camelCase; the model also lowercases or hyphenates it.
        assertEquals(ChatContract.Destination.MY_PROPERTIES, ChatContract.destination("myProperties"))
        assertEquals(ChatContract.Destination.MY_PROPERTIES, ChatContract.destination("my-properties"))
        assertEquals(ChatContract.Destination.WISHLIST, ChatContract.destination("wishlist"))
    }

    @Test
    fun `declares what Philip's code may send, apart from the model's lists`() {
        assertEquals(
            listOf("save_property", "unsave_property", "request_document", "mark_notifications_read"),
            ChatContract.INSTANT_ACTION_NAMES
        )
        assertEquals(listOf("activity", "terms", "privacy", "chat_history"), ChatContract.INSTANT_NAV_TARGETS)
        assert(ChatContract.INSTANT_ACTION_NAMES.none { it in ChatContract.ACTION_NAMES })
        assert(ChatContract.INSTANT_NAV_TARGETS.none { it in ChatContract.NAV_TARGETS })
    }

    @Test
    fun `no list repeats a name`() {
        assertEquals(ChatContract.ACTION_NAMES.size, ChatContract.ACTION_NAMES.toSet().size)
        assertEquals(ChatContract.NAV_TARGETS.size, ChatContract.NAV_TARGETS.toSet().size)
    }

    @Test
    fun `every declared target opens a screen`() {
        for (target in ChatContract.NAV_TARGETS) {
            assert(ChatContract.destination(target) != null) { "$target opens nothing" }
        }
    }

    @Test
    fun `every screen is reachable from a declared target`() {
        val reached = (ChatContract.NAV_TARGETS + ChatContract.INSTANT_NAV_TARGETS)
            .mapNotNull { ChatContract.destination(it) }.toSet()
        assertEquals(ChatContract.Destination.entries.toSet(), reached)
    }

    @Test
    fun `company opens the FAQ screen, which is why faqs is not declared`() {
        assertEquals(ChatContract.Destination.FAQ, ChatContract.destination("company"))
        assertNull(ChatContract.destination("faqs"))
    }

    @Test
    fun `keeps the hyphenated aliases and ignores case and spaces`() {
        assertEquals(ChatContract.Destination.IMAGE_SEARCH, ChatContract.destination("image-search"))
        assertEquals(ChatContract.Destination.AR_VIEWER, ChatContract.destination("ar-viewer"))
        assertEquals(ChatContract.Destination.BALANCE, ChatContract.destination("  Balance "))
    }

    @Test
    fun `an unknown or missing target opens nothing`() {
        assertNull(ChatContract.destination("clients")) // a staff page; "inquiries" opens since Q84
        assertNull(ChatContract.destination(""))
        assertNull(ChatContract.destination(null))
    }

    @Test
    fun `declares photoMatch and sends the last verdict as ids and scores only (photo search v2)`() {
        assertEquals("photoMatch", ChatContract.PHOTO_MATCH_CAPABILITY)
        assertEquals(listOf("identified", "similar", "none"), PhotoVerdict.ALL)
        val result = PhotoSearchResult(
            PhotoVerdict.SIMILAR,
            listOf(
                PhotoMatchListing("p1", "Summerfield Home", 0.58, "Available"),
                PhotoMatchListing(null, "Villa Hasen", null, "Sold"),
                PhotoMatchListing("p3", "Le Top House", null, null)
            )
        )
        assertEquals(
            mapOf(
                "verdict" to "similar",
                "matches" to listOf(mapOf("propertyId" to "p1", "score" to 0.58), mapOf("propertyId" to "p3"))
            ),
            ChatContract.photoMatchPayload(result)
        )
        assertEquals(
            mapOf("verdict" to "none", "matches" to emptyList<Any>()),
            ChatContract.photoMatchPayload(PhotoSearchResult(PhotoVerdict.NONE, emptyList()))
        )
    }
}
