package com.example.philview_mobile.util

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class ChatResponseParserTest {

    @Test
    fun `reads degraded true from the route`() {
        val response = parseChatResponse(200, """{"reply":"Here are our offices.","degraded":true}""")
        assertEquals("Here are our offices.", response?.reply)
        assertEquals(true, response?.degraded)
    }

    @Test
    fun `a missing degraded field is a normal answer`() {
        val response = parseChatResponse(200, """{"reply":"Hello!"}""")
        assertEquals(false, response?.degraded)
    }

    @Test
    fun `degraded false and a non-boolean degraded are both a normal answer`() {
        assertEquals(false, parseChatResponse(200, """{"reply":"a","degraded":false}""")?.degraded)
        assertEquals(false, parseChatResponse(200, """{"reply":"a","degraded":1}""")?.degraded)
        assertEquals(false, parseChatResponse(200, """{"reply":"a","degraded":null}""")?.degraded)
    }

    @Test
    fun `a string true is read as true, as optBoolean did`() {
        assertEquals(true, parseChatResponse(200, """{"reply":"a","degraded":"True"}""")?.degraded)
    }

    @Test
    fun `the html 404 page a dead host serves is no answer`() {
        // QA #20: every APK up to v1.10.2 got exactly this, and it must reach the local fallback.
        assertNull(parseChatResponse(404, "<!DOCTYPE html><html><body>Not Found</body></html>"))
    }

    @Test
    fun `a blank body is no answer`() {
        assertNull(parseChatResponse(200, ""))
        assertNull(parseChatResponse(200, "   \n"))
    }

    @Test
    fun `a 5xx is no answer even with a json body`() {
        assertNull(parseChatResponse(500, """{"reply":"Internal error"}"""))
        assertNull(parseChatResponse(503, """{"reply":"Unavailable"}"""))
    }

    @Test
    fun `a 429 reply written for the customer is kept`() {
        val response = parseChatResponse(429, """{"reply":"You're sending messages a bit too quickly."}""")
        assertEquals("You're sending messages a bit too quickly.", response?.reply)
        assertEquals(false, response?.degraded)
    }

    @Test
    fun `a json array or a bare value is no answer`() {
        assertNull(parseChatResponse(200, """[{"reply":"a"}]"""))
        assertNull(parseChatResponse(200, "\"hello\""))
    }

    @Test
    fun `a missing reply is an empty string`() {
        assertEquals("", parseChatResponse(200, """{"actions":[]}""")?.reply)
        assertEquals("", parseChatResponse(200, """{"reply":null}""")?.reply)
    }

    @Test
    fun `no actions is null, not an empty list`() {
        assertNull(parseChatResponse(200, """{"reply":"a"}""")?.actions)
        assertNull(parseChatResponse(200, """{"reply":"a","actions":[]}""")?.actions)
    }

    @Test
    fun `the plural actions array wins over the singular action`() {
        val body = """
            {"reply":"ok",
             "action":{"type":"navigate","target":"balance"},
             "actions":[{"type":"navigate","target":"dashboard"},{"type":"client","name":"show_balance"}]}
        """.trimIndent()
        val actions = parseChatResponse(200, body)?.actions.orEmpty()
        assertEquals(listOf("dashboard", null), actions.map { it.target })
        assertEquals(listOf(null, "show_balance"), actions.map { it.name })
    }

    @Test
    fun `the singular action is used when there is no actions array`() {
        val actions = parseChatResponse(200, """{"reply":"ok","action":{"type":"logout"}}""")?.actions.orEmpty()
        assertEquals(1, actions.size)
        assertEquals("logout", actions.single().type)
    }

    @Test
    fun `non-object entries in actions are skipped`() {
        val body = """{"reply":"ok","actions":["show_balance",null,{"type":"client","name":"show_balance"}]}"""
        val actions = parseChatResponse(200, body)?.actions.orEmpty()
        assertEquals(1, actions.size)
        assertEquals("show_balance", actions.single().name)
    }

    @Test
    fun `blank optional fields are absent`() {
        val body = """{"reply":"ok","actions":[{"type":"client","name":"","target":" ","description":"","actionId":""}]}"""
        val action = parseChatResponse(200, body)?.actions.orEmpty().single()
        assertNull(action.name)
        assertNull(action.target)
        assertNull(action.description)
        assertNull(action.actionId)
    }

    @Test
    fun `requiresConfirmation is null only when the key is missing`() {
        fun confirmation(fragment: String) =
            parseChatResponse(200, """{"reply":"ok","actions":[{"type":"client"$fragment}]}""")
                ?.actions.orEmpty().single().requiresConfirmation

        assertNull(confirmation(""))
        assertEquals(true, confirmation(""","requiresConfirmation":true"""))
        assertEquals(false, confirmation(""","requiresConfirmation":false"""))
        assertEquals(false, confirmation(""","requiresConfirmation":null"""))
    }

    @Test
    fun `payload values arrive as plain kotlin values`() {
        val body = """
            {"reply":"ok","actions":[{"type":"client","name":"submit_appointment","payload":{
              "propertyId":"villa-1","autoSubmit":true,"count":3,"ratio":0.5,"notes":null,
              "tags":["a","b"],"nested":{"k":"v"},"flag":"true"}}]}
        """.trimIndent()
        val payload = parseChatResponse(200, body)?.actions.orEmpty().single().payload.orEmpty()
        assertEquals("villa-1", payload["propertyId"] as? String)
        assertEquals(true, payload["autoSubmit"] as? Boolean)
        assertEquals(3, payload["count"])
        assertEquals(0.5, payload["ratio"])
        assertTrue(payload.containsKey("notes"))
        assertNull(payload["notes"])
        assertEquals(listOf("a", "b"), payload["tags"])
        assertEquals(mapOf("k" to "v"), payload["nested"])
        // A quoted "true" stays a string: callers read autoSubmit with `as? Boolean`, so a string
        // must not start auto-submitting an appointment.
        assertEquals("true", payload["flag"])
        assertFalse(payload["flag"] is Boolean)
    }

    @Test
    fun `unknown top-level fields are ignored`() {
        val response = parseChatResponse(200, """{"reply":"ok","accountAccess":"mcp_unavailable","extra":{"a":1}}""")
        assertEquals("ok", response?.reply)
    }
}
