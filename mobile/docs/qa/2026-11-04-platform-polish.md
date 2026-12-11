# Platform UI polish and lot pricing — 4 November 2026

Validation checkpoint: implementations complete and local gates passed. Release candidate **1.11.35 (57)**. GitHub final CI/publication/readback were pending when this source snapshot was committed. Final release and main-CI results are recorded in the project note **Philview UI Polish and Lot Pricing 2026-11-04**, and in the GitHub PR/release records.

## Resulting behavior

- Lot-only property creation requires positive finite sqm, visible in the basic fields next to its calculated price. The approval route validates again and uses the linked parcel rate or the PHP34,000/sqm plan estimate. Firestore rejects missing/invalid areas on creation, pending submissions and area/type edits; unrelated legacy status edits still work.
- Both clients preserve positive published totals and house behavior. Unpriced lot-only listings with a known area show an explicitly estimated total. Default-rate saved totals carry optional `priceBasis: lot-area-estimate`, consumed by both clients and Philip's facts/composers; estimates are excluded from published-price rankings. Explicit staff price overrides remain possible. A changed area recalculates a derived total.
- Existing Lot8 Block9 and Lot9 Block9 have no area or parcel link. The user supplied no measurements and requested prevention of new omissions. Their label is **Lot area not yet listed**; no area, boundary or total was invented/backfilled.
- Android parcel reads no longer truncate decimal sqm/rates. Both parcel-price helpers reject unusable measures/overflow and use the same valid-rate fallback. Decimal test fixture96.5sqm ×PHP34,000.50 =PHP3,281,048.25 on both platforms.
- Philip floats over Android content without a reserved bottom strip. Public web Philip floats above the consent-aware, minimizable app-download dock. Map controls stay within the map's stacking context, beneath Philip; the duplicate boxed status legend is gone.
- The approved square theme has quiet inner outlines, richer shared headings and clearer notification cards. Existing PhilView and Philip artwork is unchanged. Borders are equal on all four sides, including shared notice boxes; unread state uses labels, grounds and icon tiles. Native notification filters use their full width and grow with text instead of truncating at320dp/font1.3.
- Fresh replies reveal by whole words, capped around six seconds, with Show full reply and reduced-motion support. Full text is stored once and used for history/actions. Greeting/history do not replay. Scrolling follows only near the end, leaving upward reading alone. This is a client presentation effect, without a new streaming API.

## Measured local validation

- Web: **2,553 unit tests**, zero failures/errors/skips. Firestore-emulator integration includes missing/zero/negative/NaN/infinite sqm, aliases, old pending submissions, legacy status changes, decimal areas and selected parcel rates.
- Web: **11/11 focused browser checks** in one final run. Includes real overlap hit testing, no duplicate legend,390/1280 dock positioning, progressive/skip/natural reply completion, persistence, history, reduced motion, and the demo accountant's required-area/read-only calculated-price form (opened and closed without saving a property).
- Four theme cases cover light/dark at390/1280,28 customer-page captures plus4 notification captures, no horizontal overflow, equal card borders and zero serious/critical axe violations in the open notification view. Local map tile errors from the127.0.0.1 referrer are not a claim of successful tile loading; production map checks remain a publication gate.
- Android: **821 tests in100 classes**, zero failures/errors/skips; compileDebugKotlin, testDebugUnitTest, assembleDebug, assembleDebugAndroidTest and signed assembleRelease succeeded. Actual XML counts were inspected.
- Direct Android instrumentation: **7/7 passed** against the hash-matched installed debug APK. Covers content/navigation bounds with collapsed/expanded launcher, real lot cards, reply skip/natural completion/history/reduced motion, and complete notification-filter text at a required320dp width/font1.3. No connected-test installer was used.
- Emulator visual matrix:24 normal light/dark states and14 narrow large-text states. Two initial narrow notification captures exposed truncation and were superseded after the fix. Six final notification/map captures include both themes and corrected320dp/font1.3 labels:44 captures retained,38 distinct final layout states covered. Actual images were inspected.
- Full Android lint exits1 for its existing baseline:2 errors (private local.properties PropertyEscape:12 and CustomerTutorialScreen SuspiciousIndentation:180),91 warnings. No new lint errors. Source web lint had zero errors; final clean CI lint remains required.

## Failures retained and resolved

Real-card SSR failed2/2 and live map/dock checks failed4/4 before fixes. A rules scientific-notation literal was rejected by the emulator and replaced with finite arithmetic. An approval fixture reused a created id and was corrected to use unique ids. The map test scrolls the stable app wrapper instead of a remounting Google region. Animated launcher text visibility was unstable in Compose tests; the test checks the visible action plus actual viewport bounds, with an independent real-ADB-tap PNG proving the full rendered label. The filter test uses complete character/line bounds with1px rounding tolerance, since a fractional-pixel TextLayoutResult flag alone reported false overflow. A duplicate adapter import was corrected before final compilation/browser checks. The local authoring check initially lacked the public Turnstile key; it was rerun with CI's key and explicitly completed isolated test widget. That form check is not evidence of a genuine Cloudflare token; genuine web/native verification was already measured in release56 and its gates are unchanged.

## APK and remaining publication gates

Packaged APK bytes:129,455,278; SHA-256 `def5e2c211dccc40cd4751c97162237f2e1c6558b66da68eeb3cb51b135b0060`. R8 remains off. The final provenance check verifies the release certificate,ARM64 ABI, unchanged committed Unity metadata, bundled lot image pixels and freshness relative to source. Download/QR/public-byte/MIME readback, deployment of the exact merged web tree and rules, gate min40/latest57, final main CI and runtime/session restoration are publication gates; their actual results belong in the final project/release record.

## Scope and other-platform impact

Demo accounts only; exact owned chat cleanup, no non-demo messages/staff fanout/update blast, no paid/ZeroGPU/model calls. App/session/preferences are preserved with install-r, no uninstall/clear/connectedDebugAndroidTest. Both clients consume optional priceBasis; decimal parcel numbers preserve the existing Firestore numeric contract. Staff authoring/rules are web-owned. No Unity export is needed for Android host-button styling: engine/bridge/scene/export content is unchanged. Map georeference, estate center, geometry, status rules, thresholds and mounted-map recovery are unchanged.

Physical-phone camera/AR/Unity rendering and final signed-release smoothness remain **BLOCKED** per user. Original unexecuted assessment workflows remain **NOT RUN**; these are scoped regression results, not every-case certification.
