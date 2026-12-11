package com.example.philview_mobile.util

/**
 * The line that says the listings carry sample data (Bench, 2026-10-09).
 *
 * PMDI could not supply real specifications or prices, so Philview's listings use an illustrative
 * data set (web `scripts/lib/illustrative-data.js`). A made-up price with no label would read as an
 * offer from a real company, so every listing screen shows this sentence under the price.
 *
 * **Mirrors web's `SAMPLE_DATA_NOTICE` (`src/lib/sampleDataNotice.ts`) verbatim, with no build-time
 * link.** `SampleDataNoticeTest` and web's `illustrativeData.test.ts` pin the same literal; change
 * both in one pass. Keep it while the data is illustrative.
 */
const val SAMPLE_DATA_NOTICE: String =
    "Prices and specifications on this site are sample figures for demonstration. " +
        "They are not offers from Philstar Marketing & Development Inc."
