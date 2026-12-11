# Homepage carousel layering and List View label — 4 November 2026

The active AR showcase card and carousel arrows could paint above the floating app download dock and Philip. The carousel's card/arrow z-indices escaped into the page's stacking context after the floating stack was correctly placed below cookie consent. Isolate the carousel's outer container so its internal ordering stays local. The cover-flow transforms, card dimensions, controls, floating positions, logos and existing theme remain unchanged.

The property browser's “Schedule” button is renamed “List View” at Bench's request. Its internal view mode and table behavior stay the same. Update the existing fallback-navigation selector and assert the visible label in the public browsing regression.

The new browser regression scrolls the actual review card into a measured overlap with the floating download dock, requires nonzero intersection and checks the real topmost hit target. It failed on the live pre-fix site at both 390px and the reported 846px width. Both cases pass locally after the single containment change; carousel navigation still wraps from step 3 to step 1. Six related browsing/map/floating cases also pass locally. Full tests, production build, CI and live deployment are separate gates recorded in the project notes.

Final local validation: 2,553 emulator-backed unit tests across 238 files, typecheck, source lint (0 errors / 48 existing warnings), production build and all eight focused production-build browser cases pass. The overlap cases check both light and dark themes, and their four captures were inspected. The unfiltered lint invocation was stopped after it began traversing untracked downloaded reports; the completed source lint excludes only `output/**` and `.playwright-cli/**`. CI and deployment remain separate gates.

Other-platform impact: web-only CSS containment and wording. Android already names this mode “List”; APK1.11.36(58), shared data/API/rules and Philip word-by-word replies are unchanged. No new native release, demo business writes, notifications or model requests are needed.
