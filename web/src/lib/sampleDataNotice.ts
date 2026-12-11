/**
 * The line that says the listings carry sample data (Bench, 2026-10-09).
 *
 * PMDI could not supply real specifications or prices, so Philview's listings use an illustrative
 * data set (`scripts/lib/illustrative-data.js`). philview.org is public and carries the company's
 * real name, so a made-up price with no label would read as an offer. This sentence is the label:
 * both footers and every listing page show it.
 *
 * **Mirrored on Android (`util/SampleDataNotice.kt`), same literal, no build-time link.** The test
 * on each side pins the text; change both in one pass.
 */
export const SAMPLE_DATA_NOTICE =
  'Prices and specifications on this site are sample figures for demonstration. They are not offers from Philstar Marketing & Development Inc.';
