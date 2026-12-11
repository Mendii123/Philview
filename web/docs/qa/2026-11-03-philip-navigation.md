# Philip navigation, feature guidance and map audit - 2026-11-03

Follow-up: [two defects found by final live UI QA](2026-11-03-philip-followups.md).

Status: implemented and locally verified; release target1.11.32(54). Final publication/readback belongs in the release notes and project notes. This follows the eight already-released QA fixes, not a new all-scenarios sign-off.

## Paper requirement and resulting behavior

The current manuscript PDF page35 (printed21) promises customer-request AI Navigation, such as Go to balance. Both customer sections in the DOCX agree. The implementation uses the existing action/navigation system and permission boundaries.

- Philip opens all11 customer web pages and all18 declared native destinations, with the public website pages where appropriate. My Properties is distinct from Browse Properties; Android Home maps to Home. Named listings open their real detail pages. Web notifications open the actual bell, history opens Past conversations, and image search focuses its real photo control.
- customerGuide.ts defines31 feature guides with separate website/Android steps. Questions about button locations and how-to steps answer without a model call or a data-write action. A requested feature opens its parent screen and names any remaining button. A follow-up yes/open it applies only to the exact preceding guide offer, never an unrelated booking confirmation.
- The current page and known detail-page property are supplied as UI context. This house refers to the displayed listing before older chat subjects; an explicit property name still wins. Android does not pretend to know the AR viewer's changeable internal picker from a route argument.
- Standard Android detail/request/legal pages now keep the reserved assistant row, so help is reachable where the feature is.22light/dark captures atfont1.3 confirm screen identities and the entry; both contact sheets reviewed. An actual property-detail launcher opens Philip. Camera/editor layouts remain as before.
- Android applies property search/status/type filters and Clear filters instead of merely opening the list. A capability flag prevents older APKs receiving the new automatic filter behavior.
- UI guidance is its own platform-specific Facts section. Policy BM25 retrieval/corpus and model action vocabulary remain unchanged. Existing company/listing/account grounding and write confirmations stay in force. The guide includes buyer tools, documents, quotations, appointments, saved properties, map, profile/password, appearance, notifications, photo search and AR/interior prerequisites.

## Measured checks

| Check | Result |
|---|---|
| New core feedback loop | Six regressions failed on the prior source, then passed. A separate displayed-property-vs-old-history regression failed before its focus fix. |
| Web suite | Full Firestore-emulator run2510tests/231files, zero skipped; latest focused adapter checks follow the platform-label correction. tsc/build pass; changed-file ESLint0errors/9existing warnings. |
| Browser UI |12 permanent cases pass at360/1280: signed-out sign-in gate, signed-in page navigation/Back, photo control, My Documents, feature instructions, actual notification bell. Real UI/router and deterministic composer; API response is controlled, no model calls. Demo chat messages cleaned through own-account SDK rules after each test. |
| Additional browser UI | One controlled demo scenario passes My Properties, bell, Past conversations and a named live listing;11 exact new messages removed. Authenticated rendering uses a genuine SDK session, not a claimed human CAPTCHA success. |
| Web map |7 existing live-data fallback/site-plan regressions pass: reason notice, single map control, outlines, status words, parcel details/indicative total, no checkout, and independent parcel filtering. |
| Android |807unit tests/96classes, zero failures/errors/skips; compile/debug/test APK/signed release pass. Direct instrumentation5/5: actual property filters/clear/detail, native map filter/selection, auth2, selected-tab semantics. No Gradle connected test installer. |
| Android lint | Same2 pre-existing errors/91warnings/15hints (local.properties PropertyEscape; CustomerTutorialScreen SuspiciousIndentation). Not a clean lint pass. |

An actual live native navigation from property details to Balance and then Home passes with the existing backend action protocol, no model call;3exact new private demo messages removed. A suspected old back-stack recurrence was checked and did not reproduce, so no speculative tab-stack rewrite was made. Runtime account-screen destinations use the existing tab/detail dispatcher. The reachability harness initially treated XML leaf nodes as false; explicit saved-XML remeasurement confirms22/22entries, originals and raw audit retained.

A temporary guest-chat harness initially failed8times because QG-1 intentionally asks visitors to sign in; corrected the tests, preserved that product behavior. An initial mixed-platform corpus prototype changed four policy-retrieval/guard cases; removed it and supplied UI facts separately. One version-bump debug packaging attempt failed without a useful exception; unchanged-source stack-trace retry succeeded in8seconds with package task executed. Root cause not inferred. These are not unresolved product findings.

## What the property map actually does

A read-only production audit at06:07:29UTC found8listings,13stored lot outlines,6listing-to-lot links and6reverse links, with0missing references or invalid shape arrays. This is consistency of stored data; it does not establish that every parcel printed on the plan is traced.

When the accountant selects an existing parcel while creating a property, the form carries lotId and carryOutOwnSubmission executes the listing immediately. The existing parcel is linked to the new design. A plain pin carries no lotId and creates no polygon. To add a missing outline, use the separate Add Lot cell-tracing flow and link the design. There is no boundary inference from a coordinate and no regenerated/rotated plan asset.

Existing isolated integration tests exercise linked/off-plan/missing/occupied parcel creation paths. No new production create-property cycle was run, because normal staff fanout must stay isolated; no non-demo alert or email was sent. Physical-phone map smoothness, AR/Unity/camera and the original assessment's unexecuted scenarios remain blocked/not run as already authorized.

## Publication

Prepare Android1.11.32(54), production signer/Unity metadata checks, both green GitHub merges, GitHub/R2 APK, website download/QR and public gate minimum40/latest54. Final evidence is recorded only after each succeeds. No customer update notification is authorized.

Other platform: done in both source implementations, publication pending. Shared backend guide/Facts reaches both; native detail/filter/context/history fixes need the new APK. Web bell/photo/history are web controls. No Firebase schema/rules, financial logic, map geometry/georeference/status thresholds or Unity export change.
