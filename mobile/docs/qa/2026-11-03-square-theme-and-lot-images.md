# Square theme and lot-image QA follow-ups - 2026-11-03

Release target: Android1.11.34(56), with the companion web release. This follows the published Philip customer-navigation work and the requested-detail fix in55.

## Resulting behavior

All app-owned Material buttons, text buttons, chips and floating buttons use square shapes explicitly: Material's full-corner button defaults bypassed the already-square theme. Icon buttons share a square implementation with standard colors, focus/click/disabled semantics and48dp targets. Profile/dashboard avatar frames, image controls, empty-state panels, the assistant dock and Philip's own backplate now use square geometry. The appearance switch has a square track/thumb; its existing whole-row switch role and checked state remain owned by Profile. Semantic map markers, loading indicators and illustration glyphs retain their shapes. Unity's embedded editor and system/third-party controls are not reimplemented.

Lot Only and legacy bare-lot type names use a bundled parcel illustration when no genuine cover/gallery image exists. Only the known old stock-bedroom URL is treated as a legacy default, including query variants. Real covers and gallery photos take precedence; House and Lot retains its established behavior. Both Firestore display mappers share these rules. The source SVG and identical raster live in the web repo; Android bundles the PNG and keeps its URI-addressed drawable through resource shrinking. Existing production records are not rewritten.

The companion web change centers the accountant map header/actions, restores the signed-in customer's floating bottom-right Ask Philip launcher, reserves room above listing viewing actions, squares avatar/switch/control frames and retains the responsive property hero fix. The launcher hover ground is opaque so underlying text does not show through it. Guest placement follows the existing public header.

## Measured development checks

- Android compile, debug APK and test APK builds pass. Actual JUnit XML:811tests/97classes,0failures/errors/skips, including4new image-rule tests.
- Nine unique direct instrumentation checks pass across separate invocations: square icon hit target/click and disabled tonal icon2; real tab navigation2; auth validation2; property-request filters/detail1; selected navigation semantics1; real map/filter/selection/mode check1. The first square-target assertion caught40dp and was corrected to48dp. An initial combined9case invocation aborted on input-dispatch timeout; a later3case grouping hit Compose idleness timeout on the map's2D control. The affected auth cases pass separately in46.871s, map separately in23.556s, and square/navigation4pass in13.136s. These failures are retained; a clean combined run is not claimed, and their root cause is not proved.
- Ten real-screen captures (Home, Profile, Properties, property details, Philip; light/dark at font1.0) reach their expected identities. Profile/Philip/Properties captures visually inspected. Broader rendering/font checks and final publication evidence are recorded in the project/release ledger after execution.
- Full Android lint remains2pre-existing errors/91warnings/15hints: PropertyEscape in private local.properties and SuspiciousIndentation in CustomerTutorialScreen. The new drawable's unused-resource warning was resolved by its explicit keep resource. Lint is not reported clean.
- Web local production build, tsc and changed-file lint pass (existing warnings). Full emulator-backed suite2514tests/232files,0skips. Read-only local checks:11customer pages at360/390/1280 in both themes, square controls/avatar frames, floating placement, real lot illustration load and chat open/close; accountant header3widths/both themes (desktop title/buttons offset0px), show/hide and Add Lot open/cancel without saving; property heroes12variants. Final hover/readback and clean deployment remain release steps.

## Authentication and narrow-phone follow-up

The release was held after Bench reported unchecked verification. The reproduced cause was an explicit availability fallback: failed widgets and missing/unreadable server responses could proceed, and Google entry was ungated. Both clients now require a ready, nonblank token and HTTP 2xx with boolean success:true from the server. Failed/expired/loading states block entry. Retry recreates the widget without clearing form details. The web authentication endpoint requires Turnstile configuration even when legacy contact verification remains available. Cloudflare Managed can verify automatically; a manual click is not universally required.

Fresh native compile/debug/test APK builds pass; JUnit XML: 812 tests / 97 classes, zero failures/errors/skips. Full lint remains the same two old errors, 91 warnings and 15 hints. Six actual-form cases pass across two direct instrumentation invocations: unchecked sign-in and registration, failed-widget sign-in and registration, Google entry, and retry recreating the widget/preserving email. Five cases pass in 67.268s; the sixth plus both navigation cases pass in 28.106s. The first attempt had three asynchronous test-harness waits fail; bridge delivery now waits for the retry control before interacting. Raw failures are retained. The existing demo session is preserved; positive Google OAuth is not claimed.

Web full emulator suite: 2,521/2,521 pass with zero skips. Production build/typecheck/changed-file lint pass (existing warnings). The focused browser run passes 28 cases in 47.6s: unchecked/expired/failed checks, retry preserving both sign-in/signup fields, Google gate, rejected verifier responses, and existing auth validation/demo-role logins. Local browser tests isolate the provider and verifier only on localhost/127.0.0.1; new positive gate tests intercept Firebase auth so they cannot create accounts. This does not claim a genuine Cloudflare or Google OAuth success. Production read-only blank/invalid-token requests both return success:false.

The post-sweep navigation fix measures full labels and scales only when the tab width requires it. Two direct navigation tests passed, including an actual 360dp fixture with 72dp tabs at font1.3. Fresh render checks are recorded separately before publication.

## Scope limits

Controlled production reads use the existing demo actors. No property creation/business save/staff fanout or customer update notice is performed. Physical-phone AR/Unity/camera and final phone smoothness remain BLOCKED; earlier unexecuted scenarios stay NOT RUN. This is scoped regression evidence, not certification of every possible use case.

Other platform: both consumers implement square control/avatar containers and lot-image rules; the accountant header is web-only staff UI. Shared schema/API/rules/financial decisions, parcel geometry/georeference/status/zoom thresholds and Unity source/export are unchanged. A property pin alone still creates no lot boundary; an existing linked parcel supplies its stored outline.
