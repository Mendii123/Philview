package com.example.philview_mobile.data.editor

import com.example.philview_mobile.model.FurnitureItem
import com.example.philview_mobile.util.parseTimestampString
import kotlinx.coroutines.CancellationException

/**
 * One collection of furniture documents, read once.
 *
 * Implementations MUST throw on failure. Returning an empty list on error would make "this
 * collection is empty" and "this collection could not be read" indistinguishable, which is the
 * same collapse [LayoutStore] exists to prevent (B33/B34).
 */
interface FurnitureCatalogSource {
    suspend fun fetch(): List<FurnitureItem>
}

/**
 * De-duplicates the furniture catalog by id and orders it by recency.
 *
 * ## This was `mergeFurnitureCatalog(primary, legacy)` until Q60 (2026-09-15)
 *
 * It existed to merge `furnitures` with the legacy singular `furniture` collection (B27). That
 * migration is complete — production holds **no** `furniture` documents, confirmed by listing the
 * database's non-empty collections, not by assumption — so there is one collection again and
 * nothing left to merge.
 *
 * **The de-duplication is deliberately KEPT rather than inlined away.** It is what makes this
 * function shared by the live listener (`FirestoreRepository.listenFurnitureItems`) and the
 * one-shot read below, so the two cannot drift into disagreeing about what the catalog is — the
 * "lists that must agree, with nothing enforcing it" shape that produced B47 and B59. A duplicate
 * id inside one collection is also still possible; `LinkedHashMap` keeps the first occurrence.
 */
fun orderFurnitureCatalog(items: List<FurnitureItem>): List<FurnitureItem> {
    val byId = LinkedHashMap<String, FurnitureItem>()
    items.forEach { if (!byId.containsKey(it.id)) byId[it.id] = it }

    // Undated entries resolve to 0 and land at the end rather than being dropped. The sort is
    // stable, so entries that tie keep the order the collection returned them in.
    return byId.values.sortedByDescending { item ->
        parseTimestampString(item.updatedAt) ?: parseTimestampString(item.createdAt) ?: 0L
    }
}

/**
 * The one-shot furniture catalog read the Unity editor launch needs (B62).
 *
 * The editor used to take `observeFurnitureCatalog().first()`. That flow wraps
 * `addSnapshotListener`, which **fires from the local cache before the server answers**, so
 * `.first()` took the cached emission and cancelled the flow — removing the listener before the
 * server snapshot could arrive, which meant the cache was never refreshed by that path either.
 * Every launch then re-read the same stale cache. Reading once, and waiting for both
 * collections, is what makes the launch see what is actually in Firestore.
 *
 * The two streaming consumers (`ArViewerScreen`, `PropertyEditorViewModel`) deliberately keep the
 * live cache-first flow — they are long-lived and want the fast first paint.
 *
 * Took a second `legacy` source until Q60 (2026-09-15); see [orderFurnitureCatalog].
 */
class FurnitureCatalogReader(
    private val primary: FurnitureCatalogSource
) {
    /**
     * Reads the catalog once.
     *
     * **The error is returned rather than thrown, and that distinction is still load-bearing with
     * only one source left.** [FurnitureCatalogSource] must throw on failure precisely so that
     * "this collection is empty" and "this collection could not be read" stay distinguishable —
     * the collapse [LayoutStore] exists to prevent (B33/B34). This converts that throw into a
     * result the caller can surface, rather than swallowing it into an empty catalog.
     */
    suspend fun load(): EditorLoadResult<List<FurnitureItem>> {
        var firstError: Throwable? = null

        val items = try {
            primary.fetch()
        } catch (cancellation: CancellationException) {
            throw cancellation
        } catch (error: Exception) {
            firstError = error
            emptyList()
        }

        return EditorLoadResult(
            data = orderFurnitureCatalog(items),
            error = firstError
        )
    }
}
