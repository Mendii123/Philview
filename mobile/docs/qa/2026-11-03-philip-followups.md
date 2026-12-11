# Philip navigation live-QA follow-ups - 2026-11-03

Version54 and the shared guidance backend were published and verified. Final actual UI checks found two further defects; this records their fixes for Android1.11.33(55) and the companion website. Publication evidence follows in the release notes and project notes after verification.

## Android: requested property restored an old detail

Reproduction on the actual app/backend: open Villa Hasen, ask Philip where to change a password, accept the Profile offer, open conversation history, then ask to open Tierra Vista. The API correctly said Tierra Vista and supplied its real ID, while Android restored Villa Hasen from the Properties tab's saved child stack. The isolated PropertiesScreen test had proved its detail callback, not this navigation integration.

Ordinary tab taps still preserve state. An explicit property/filter request pops to an active Properties root or clears its saved child stack before the canonical tab switch. MainTabNavigation holds the shared tab options; no ViewModel/HTTP refactor. Two offline instrumentation cases use a real NavController and cover both active and saved old-detail stacks; the latter also demonstrates that an ordinary tab tap intentionally resumes the old detail.

Measured:807unit tests/96classes, compile/debug/test APK pass; two new navigation cases pass in10.494seconds. The same five-step actual live replay passes against the deployed backend, including the real Tierra Vista detail. Exact own messages cleaned. One harness attempt stopped safely because the IME capitalized I; input verification now permits only case-equivalent whole commands. Full lint remains exactly2old errors/91warnings/15hints, no new IDs. Signed55artifact and final source CI/readback are release steps, not inferred from these local checks.

## Web: property heading squeezed by price on a phone

The360px live Tierra Vista capture had a60.265625px title column; the price consumed the same flex row and the name wrapped vertically/clipped. A read-only layout assertion reproduced this on the deployed54website (minimum296px expected). The title now owns a row below640px, with price/status wrapping beneath it; desktop retains its row. Mobile gallery controls are positioned above the taller caption.

Local production build, tsc and changed-file ESLint pass. Read-only layout scenarios cover Tierra Vista/Villa Hasen at360/390/1280 and both themes (12variants); actual full-row captures reviewed. Current live fixtures have one image: no real multi-photo interaction is claimed. No listing/photo record was created for this rendering-only check. Final website readback will repeat the layout checks after deployment.

## Existing core evidence and limits

The guide release includes31platform-specific guides, customer destinations/current-property context, native filters/history, and web bell/photo/history. Its web PR#244 and main8c9156b are green:2510unit tests; each full browser run has81direct passes +one existing map fallback retry. Saved failure snapshots remain on Schedule; the root cause is not inferred. Actual production fallback7/7 and Google/2D interactions at360/1280 pass (8zoom clicks,4drags,6parcel taps,10filter toggles each;13outlines restored/no page exception).

Read-only map audit:8listings,13valid stored outlines,6consistent links. An accountant-selected existing parcel supplies the boundary. A plain property pin creates no outline; Add Lot/tracing handles missing boundaries. No production creation cycle or staff fanout was run. Phone AR/Unity/camera/smoothness and original unexecuted scenarios remain blocked/not run. No all-cases certification or paid/model/bulk eval.

Other platform: native requested-detail fix needs55; web route already opened the right listing. Web hero fix is rendering-only; Android has a separate full-width header and needs no corresponding layout change. Shared guide/API/schema/rules, financial confirmations, map geometry/georeference/status thresholds and Unity export are unchanged. Existing demo-only message and isolated-notification constraints continue.

Additional user requests: [square theme, lot-image defaults and launcher/header layout](2026-11-03-square-theme-and-lot-images.md), target1.11.34(56).
