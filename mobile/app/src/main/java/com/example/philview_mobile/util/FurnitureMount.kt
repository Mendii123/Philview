package com.example.philview_mobile.util

/**
 * Catalog items that hang on a wall or from a ceiling (Bench, 2026-10-31). The Unity editor's
 * `FurnitureMount.cs` holds the same ids; change both in one pass.
 *
 * AR needs this for one reason: a life-size view stands on its lowest piece of furniture, and a lamp
 * on the ceiling must never be read as the floor.
 */
val MOUNTED_FURNITURE_IDS: Set<String> = setOf(
    "pv-ceiling-fan", "pv-ceiling-light", "pv-lamp-square-ceiling", "pv-light-ceiling-nnlnaidjih",
    "pv-light-ceiling-tooljdo5fi", "pv-light-ceiling", "pv-light-ceiling-single", "pv-light-chandelier",
    "pv-lamp-wall", "pv-wall-art-02", "pv-wall-art-03", "pv-wall-art-05", "pv-wall-art-06-1u5roixqzam",
    "pv-wall-art-06", "pv-wall-shelf", "pv-bathroom-mirror", "pv-towel-rack", "pv-kitchen-cabinet-upper",
    "pv-kitchen-cabinet-upperl", "pv-kitchen-cabinet-upperc", "pv-kitchen-stove-hood",
    "pv-kitchen-hood-large", "pv-curtains-double",
    // Either way in the editor; left out of the floor reading too, so a wall TV cannot raise it.
    "pv-tv", "pv-television", "pv-shelf", "pv-shelf-small", "pv-shelf-small-tfdguv2rye",
    "pv-bathroom-cabinet", "pv-coat-rack", "pv-hat-rack"
)
