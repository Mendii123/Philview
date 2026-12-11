/**
 * The property types PMDI actually sells, in one place.
 *
 * **Why this exists at all:** the accountant's create-property form and the public Properties
 * filter each hard-coded their own list, and they disagreed. The form was a free-text box
 * defaulting to `Condominium`; the filter offered `Condominium | Townhouse | House`. So a staff
 * member could type a type no filter would ever match, and a buyer could filter for a type nobody
 * could enter. `src/__tests__/propertyTypes.test.ts` now pins both to this list.
 *
 * **Why the default changed from `Condominium` to `House and Lot` (Bench, 2026-09-13):** Malolos
 * Heights Estate is a house-and-lot subdivision. The old default was a leftover from the seeded
 * placeholder data — `Skyline Residences`, `Metro Heights` and friends, the same records carrying
 * the Makati/Pasay/Pasig coordinates the map code keeps having to work around. Every new property
 * was starting from the wrong word.
 *
 * ## `Property.type` is still a plain `string`, and deliberately so
 *
 * This list constrains the **picker**, not the **type**. Three reasons not to narrow
 * `Property['type']` to a union:
 *
 * 1. Existing production documents hold `Condominium` and `Townhouse`, and a union would make
 *    every one of them a type error on read.
 * 2. **Android reads this field too** and has no idea this list exists. Narrowing the web type
 *    would not narrow the data, it would only hide the mismatch from web.
 * 3. PMDI may well add a type without a developer present.
 *
 * So an unknown value renders and filters fine; it simply will not be offered in the dropdown.
 */

// Team QA batch 6 (QF-9): Townhouse and Condominium left the picker; the estate sells neither. A stored
// legacy value still renders, filters by its own text and keeps itself in the create form (see above).
export const PROPERTY_TYPES = [
  'House and Lot',
  'Lot Only',
] as const;

export type PropertyTypeOption = (typeof PROPERTY_TYPES)[number];

/** What a new property starts as. See the header for why this is not `Condominium` any more. */
export const DEFAULT_PROPERTY_TYPE: PropertyTypeOption = 'House and Lot';

/**
 * The default Location text for a new property.
 *
 * The form used to start empty with a `Makati City` placeholder, so every listing began by
 * suggesting the wrong province. This deployment covers exactly one subdivision.
 */
export const MALOLOS_HEIGHTS_LOCATION = 'Malolos Heights Estate, Malolos, Bulacan';

/** True when a stored type is one this build offers. Used to decide whether to show it as-is. */
export function isKnownPropertyType(value: string): value is PropertyTypeOption {
  return (PROPERTY_TYPES as readonly string[]).includes(value);
}
