package com.example.philview_mobile.util

/** Firestore can return either integer or decimal numbers. Never truncate land measurements/rates. */
fun positiveLotMeasure(value: Any?): Double? =
    (value as? Number)?.toDouble()?.takeIf { it.isFinite() && it > 0 }
