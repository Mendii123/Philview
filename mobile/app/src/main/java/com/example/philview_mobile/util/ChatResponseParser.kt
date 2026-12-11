package com.example.philview_mobile.util

import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.booleanOrNull
import kotlinx.serialization.json.doubleOrNull
import kotlinx.serialization.json.intOrNull
import kotlinx.serialization.json.longOrNull

/**
 * The `/api/mobile-agent` response, parsed off the screen so it is testable on the JVM (QA #19).
 *
 * It lived inline in `ChatbotScreen.postChatMessage` on `org.json`, which is an Android stub in a JVM
 * unit test, so nothing could pin it. It uses kotlinx.serialization instead, the way `LayoutFrame.kt`
 * reads a GLB's JSON chunk. The behaviour of the `org.json` version is kept field for field: a plural
 * `actions` array wins over the singular `action`, a non-object entry is skipped, a blank
 * `name`/`target`/`description`/`actionId` is absent, and `requiresConfirmation` is null only when the
 * key is missing.
 */
internal data class ChatAction(
    val type: String,
    val name: String? = null,
    val target: String? = null,
    val payload: Map<String, Any?>? = null,
    val description: String? = null,
    val requiresConfirmation: Boolean? = null,
    val actionId: String? = null
)

/**
 * [degraded] is the route's own `degraded: true`: the answer came from its keyword router because the
 * language model failed or produced nothing usable. A missing field is `false`, which is what the route
 * sends on a normal answer.
 */
internal data class ChatResponse(
    val reply: String,
    val actions: List<ChatAction>?,
    val degraded: Boolean = false
)

private val chatJson = Json { ignoreUnknownKeys = true }

/**
 * Returns null when there is no usable answer from the server, so the caller falls back to its local
 * keyword replies (and marks them degraded):
 * - a 5xx: the route's own failures answer 200 with `degraded: true`, so a 5xx means the host or the
 *   runtime failed, and its body is not a reply meant for the customer;
 * - a blank body (this used to show "Received an empty response. Using fallback routing." as if Philip
 *   had said it, without actually falling back);
 * - anything that is not a JSON object, e.g. the HTML 404 page a dead host serves (QA #20).
 *
 * A 4xx with a JSON body is kept: the route's 429 and 400 carry a `reply` written for the customer.
 */
internal fun parseChatResponse(httpStatus: Int, body: String): ChatResponse? {
    if (httpStatus >= 500) return null
    if (body.isBlank()) return null
    val root = runCatching { chatJson.parseToJsonElement(body) }.getOrNull() as? JsonObject ?: return null

    val actions = mutableListOf<ChatAction>()
    val actionsArray = root["actions"] as? JsonArray
    val singleAction = root["action"] as? JsonObject
    if (actionsArray != null) {
        actionsArray.forEach { item -> (item as? JsonObject)?.let { actions.add(parseChatAction(it)) } }
    } else if (singleAction != null) {
        actions.add(parseChatAction(singleAction))
    }

    return ChatResponse(
        reply = root.stringOrEmpty("reply"),
        actions = actions.takeIf { it.isNotEmpty() },
        degraded = root.looseBoolean("degraded") ?: false
    )
}

internal fun parseChatAction(obj: JsonObject): ChatAction =
    ChatAction(
        type = obj.stringOrEmpty("type"),
        name = obj.stringOrEmpty("name").takeIf { it.isNotBlank() },
        target = obj.stringOrEmpty("target").takeIf { it.isNotBlank() },
        payload = (obj["payload"] as? JsonObject)?.toPlainMap(),
        description = obj.stringOrEmpty("description").takeIf { it.isNotBlank() },
        requiresConfirmation = if (obj.containsKey("requiresConfirmation")) {
            obj.looseBoolean("requiresConfirmation") ?: false
        } else {
            null
        },
        actionId = obj.stringOrEmpty("actionId").takeIf { it.isNotBlank() }
    )

/** A string field, or its text for a number/boolean (as `optString` did); "" when missing or null. */
private fun JsonObject.stringOrEmpty(key: String): String {
    val primitive = this[key] as? JsonPrimitive ?: return ""
    if (primitive is JsonNull) return ""
    return primitive.content
}

/** `true`/`false` as a JSON boolean or a string in any case (as `optBoolean` did); null otherwise. */
private fun JsonObject.looseBoolean(key: String): Boolean? {
    val primitive = this[key] as? JsonPrimitive ?: return null
    if (primitive is JsonNull) return null
    return primitive.booleanOrNull ?: primitive.content.lowercase().toBooleanStrictOrNull()
}

/** The payload as plain Kotlin values, so callers keep reading it with `as? String` / `as? Boolean`. */
private fun JsonObject.toPlainMap(): Map<String, Any?> = mapValues { (_, value) -> value.toPlainValue() }

private fun JsonElement.toPlainValue(): Any? = when (this) {
    is JsonNull -> null
    is JsonObject -> toPlainMap()
    is JsonArray -> map { it.toPlainValue() }
    is JsonPrimitive -> when {
        isString -> content
        booleanOrNull != null -> booleanOrNull
        intOrNull != null -> intOrNull
        longOrNull != null -> longOrNull
        else -> doubleOrNull ?: content
    }
}
