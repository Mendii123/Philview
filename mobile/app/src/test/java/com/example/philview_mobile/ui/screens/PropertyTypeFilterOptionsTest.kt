package com.example.philview_mobile.ui.screens

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * Pins [PROPERTY_TYPE_FILTER_OPTIONS] against web's `PROPERTY_TYPES` (`src/lib/propertyTypes.ts`).
 *
 * **There is no build-time link between the two repos, so this test IS the link on this side** —
 * the same arrangement `PasswordPolicyTest` and `PropertyDetailsTest` already have. It cannot read
 * the TypeScript file (that lives in a sibling checkout that may not exist here), so it restates the
 * vocabulary. That is deliberate and it still earns its place: `PropertiesScreen` filters with
 * `property.type == filterType`, so editing the list silently changes which properties a customer
 * can find, and this makes such an edit a reviewed one rather than a one-line slip.
 *
 * **Why it exists at all — B86, 2026-09-14.** The list had drifted to web's *retired* vocabulary
 * (`Condominium`, `Townhouse`, `House`) while web had moved on, and nothing on either side could
 * see it: web's `clientActionLists.test.ts`-style pinning reads files with `process.cwd()` and
 * therefore can never reach Kotlin. Mobile's filter happened to be the *working* one right up until
 * the production records were relabelled, at which point it would have broken silently.
 *
 * If web's `PROPERTY_TYPES` changes, this test must be updated in the same pass — and it failing is
 * the intended way to find that out.
 */
class PropertyTypeFilterOptionsTest {

    /** Mirror of web's `PROPERTY_TYPES`, in its order. */
    private val webPropertyTypes = listOf("House and Lot", "Lot Only")

    @Test
    fun `options are the all sentinel followed by web's PROPERTY_TYPES in order`() {
        assertEquals(listOf("all") + webPropertyTypes, PROPERTY_TYPE_FILTER_OPTIONS)
    }

    @Test
    fun `the retired vocabulary is gone`() {
        // The exact values that made B86 invisible. `Townhouse` is deliberately NOT here: it is in
        // both the old and the new list, so its presence proves nothing either way.
        for (retired in listOf("House", "Residential")) {
            assertTrue(
                "\"$retired\" is a retired property type and must not be offered as a filter -- " +
                    "no production record carries it since 2026-09-14",
                retired !in PROPERTY_TYPE_FILTER_OPTIONS
            )
        }
    }

    @Test
    fun `all sentinel is first so the dropdown opens on an unfiltered list`() {
        assertEquals("all", PROPERTY_TYPE_FILTER_OPTIONS.first())
    }

    @Test
    fun `there are no duplicates`() {
        assertEquals(
            PROPERTY_TYPE_FILTER_OPTIONS.size,
            PROPERTY_TYPE_FILTER_OPTIONS.toSet().size
        )
    }
}
