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


## Web publication checkpoint

Native PR163 merged as45ba7304bcda132673aa16a5c265ba9cf89f8e04 after its final821-test GitHub job41699686824 passed (100 XML classes inspected). The merged tree equals the locally validated branch. APK57 is uploaded to R2: HTTP200, application/vnd.android.package-archive,129455278 bytes, full streamed SHA256def5e2c211dccc40cd4751c97162237f2e1c6558b66da68eeb3cb51b135b0060. The site constants and QR now pin that artifact. Website deployment, rules, live readback and gate update remain the publication gates for this web snapshot. Customer/staff update notifications are deliberately omitted under the user's demo-only constraint.


## Full-CI scroll-clearance follow-up

First full PR browser run41701130076:101direct passes,1retry pass,2failures. The two existing SQ-03 tests correctly caught the restored floating launcher covering property rows at360/390px. A CSS scroll safe edge now brings focused/scroll-into-view controls clear of it without a visible reserved strip. The map stacking test deliberately overlaps a control and the open panel after scrolling, preserving its real hit-target assertion. Final local rerun:22/22 in1.8minutes, including the original failures, all11new UI cases, public3D and staff contrast/privacy checks; typecheck and changed-file lint pass.

CI logs for a one-off3D timeout included missing Admin project identity and403 fallback fetches; the timing cause is not proven. An independent real production test returned authenticated-pathHTTP200 and model-viewer.loaded=true in14.6seconds. A local test setup omitted its SDK environment file, and the dev server served stale CSS/chunk404s until restarted; failed harness logs are retained alongside the final green rerun.

Other platform: no native change is needed for this web scroll-viewport correction. The signed, published APK57 remains byte-identical. Full renewed CI and final deployment/live evidence remain in the project/release ledger.


## Maps provider/authentication recovery follow-up

Run41741596910:102direct passes,1fallback-plan retry pass and1failed map stacking case. A captured retry showed the Next development console-error overlay after Google rejected the localhost referrer; other attempts reached the app error screen. This was not evidence that production controls escaped the map stacking context. On localhost only, the CSS hit test now keeps the Maps request pending while exercising the actual high-z-index controls and wrapper. An independent negative control removes isolation, reproduces the wrong hit target, and restores the correct hit after reinstating it. Live production uses the real SDK/tiles. No API-key restrictions were loosened.

Google authentication failure is separate from script-load failure (https://developers.google.com/maps/documentation/javascript/events#auth-errors). The shared web loader now reports it through its existing loadError contract, so catalogue maps show the live parcel plan and accountant pickers show their existing error state. One owned callback supports multiple consumers, notifies subscribers and restores its predecessor when the last consumer disposes; rejected state persists for the same SDK/key until reload. A new browser case checks fallback, callback cleanup and remounting. Network-failure tests positively wait for client hydration and the requested view before filtering.

Measured local checks:23/23 broad UI cases in1.9minutes,45/45 targeted repeat executions in1.2minutes,21existing map/georeference units, typecheck and changed-file lint pass. The final focused map readiness run and fresh production build follow; full renewed CI is required. Other platform: no native change is needed for this browser SDK failure path; native retains its separate timed fallback and mounted-map recovery. APK57 stays immutable.

Final focused readiness/provider run12/12 passed in19.9seconds; repeated tsc/changed-file lint and fresh production build passed. The updated complete browser suite has105cases. Full CI/publication remains a gate at this source checkpoint.


## Post-release public-header follow-up

The main246 rollout, authoritative rules readback, QR/APK bytes/hash/MIME and public gate min40/latest57 are verified.24live read-only cases pass, with real map imagery/gestures/selection/filter restoration and actual Google SDK overlap; one authenticated production model returnsHTTP200 and model-viewer.loaded=true. Its initial page screenshot showed the banner above the viewer; the corrected target screenshot scrolls/captures the actual visible model.

A further public-header check found an independent320px defect: the menu button started at319.58px and ended at355.58px, outside the viewport. The new regression fails on production before the fix. The public brand group/links now shrink within available width, images retain their original files and aspect ratio, and the menu keeps its full touch target. Local1scenario passes all8light/dark320/360/390/1280variants, including loaded original logos, all control/image bounds and real menu-to-Features navigation; screenshots visually reviewed. Tsc and changed-file ESLint pass (0errors,4existing Navigation warnings). Other platform: web-only dual-brand public header; Android and signed APK57 are unchanged. Full106-case CI and follow-up rollout remain pending.

Public-header follow-up fresh production build passed. The regression is one scenario covering8viewport/theme variants; the complete browser suite becomes106cases. No logo image or Android source changed.
