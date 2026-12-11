# Commands, scripts, CI and deploy

> Moved verbatim from `DEVELOPER_GUIDE.md` on 2026-10-01, when that file reached its 150,000-byte limit for the third time. `DEVELOPER_GUIDE.md` keeps the binding rules and links here; **the detail lives here now, so new modules, routes and scripts in this area are documented in THIS file.** Same maintenance rules: every `file:line` is a snapshot, so state a claim as a value or a mechanism, and re-check the citations for the area you are about to change.

## Commands

```bash
npm run dev              # Start Next.js dev server (Turbopack)
npm run build            # Production build
npm run start            # Start production server (after build)
npm run lint             # ESLint check
npx tsc --noEmit         # Type check -- NOT optional, see below
npm run test             # Run all Vitest unit tests once
npm run test:watch       # Vitest in watch mode
npm run seed:properties  # Seed Firestore properties (requires GOOGLE_APPLICATION_CREDENTIALS)
npm run seed:data        # Seed Firestore users/appointments/inquiries
npm run seed:embeddings  # Backfill `imageEmbedding` vectors on property docs (requires GOOGLE_APPLICATION_CREDENTIALS) — see Image Search below
npm run seed:embeddings:v2  # Photo search v2: propertyEmbeddings/ vectors from the Space /embed/v2 (or a local Space via --space-url); DRY RUN unless --apply; needs GOOGLE_APPLICATION_CREDENTIALS + HF_SPACE_WEB_KEY -- see platform-services.md
npm run seed:faqs        # Seed the Android-only `faqs/` Firestore collection from src/lib/knowledgeBase.ts (requires GOOGLE_APPLICATION_CREDENTIALS) — web never reads this collection itself; re-run after editing FAQ content so Android's FaqScreen doesn't drift from web's own FaqsPage
npm run seed:lots        # Seed lots/ (16 Malolos Heights parcels) from scripts/data/lots.json (requires GOOGLE_APPLICATION_CREDENTIALS in the SHELL env -- it does NOT read .env.local; `-- --dry-run` writes nothing and needs no creds). Re-running refreshes geometry but PRESERVES status, so a plan reissue cannot silently un-sell a lot. **A lot's document id is derived from its block**, so confirming a previously-unknown block MOVES the document (`lot-{n}-{area}` -> `blk{b}-lot{n}`); the script migrates the old doc (carrying its live status) and deletes it, because a naive write would leave a duplicate parcel behind AND defeat the status preservation, which keys on the id
npm run seed:legal       # Seed legalDocuments/ (Terms + Privacy) for Android's legal screen from src/lib/legal/legalDocuments.json (requires GOOGLE_APPLICATION_CREDENTIALS; `-- --dry-run` writes nothing). Re-run after ANY edit to that file, or Android shows an older version than web
npm run mcp:firebase     # Start the MCP server locally
```

**Several scripts are deliberately NOT npm scripts**, so a `npm run`-shaped search misses them. **The inventory is `ls scripts/` against `package.json`, never a count written here** — one went false by *addition* every time it moved. The block below holds the lot-map pipeline and the one-off production data fixes; `build-apk-qr.js`, `build-model-previews.js` and `publish-apk.js` are under **Data Access** with the modules they serve — the last two are `--apply`-required and write production.

```bash
node scripts/build-plan-overlay.js              # rebuild public/lot-plan-estate.png (the georeferenced map
                                                # overlay) from public/lot-plan.png. `--dry-run` writes
                                                # nothing. Requires `sharp`.
node scripts/extract-lot-shapes.js              # run-once: regenerate BOTH scripts/data/lots.json (polygons
                                                # normalised 0..1) and public/lot-plan.png from PMDI's
                                                # subdivision PDF, via headless Chromium + pdf.js from a CDN.
                                                # [--pdf "<path>"] [--scale 3]. **DRY-RUN BY DEFAULT (Q67);
                                                # --apply writes.** It now CARRIES OVER number/areaSqm/
                                                # block/status/pricePerSqm by centroid match and reports
                                                # anything unmatched (PMDI's blocks are not in the PDF).
                                                # Pinned by src/__tests__/extractLotShapes.test.ts.
node scripts/relocate-properties-to-estate.js   # D5 one-off (location half): moves every property outside
                                                # Malolos Heights onto a real free parcel and writes BOTH
                                                # halves of properties/{id}.lotId <-> lots/{id}.propertyId in
                                                # ONE batch. Dry-run is the DEFAULT; --apply writes. The dry
                                                # run READS LIVE DATA (the point is to show the pairing
                                                # first), so it needs GOOGLE_APPLICATION_CREDENTIALS either
                                                # way. Refuses to run with fewer free parcels than
                                                # properties. Does NOT touch price or specs.
node scripts/fix-held-house-status.js         # 2026-10-30 one-off: an "Available" house a customer still holds -> Sold/Reserved (+ lot). Dry run default
node scripts/fix-unit-status.js                 # 2026-10-26 one-off: every house's status from its records (schedule -> Sold, hold -> Reserved, else Available; lot follows). Dry run default
node scripts/cleanup-2026-10-18.js              # Pre-mock-defense one-off: closes stale staff_account requests, deletes one archived broker record. Dry run default
node scripts/reopen-future-completed-appointment.js # 2026-10-18 one-off: puts one wrongly Completed viewing back to Confirmed. Dry run default
node --env-file=.env.local scripts/delete-non-demo-accounts.js # M19 (2026-10-22): deletes every account but the six demo ones (Auth, users/{uid}, inbox, staff mail); keeps their records. Dry run default
node scripts/fix-property-types.js              # B86 one-off: relabels legacy properties/{id}.type to the
                                                # vocabulary PROPERTY_TYPES actually offers. Dry-run is the
                                                # DEFAULT and --apply is REQUIRED -- the reverse of every
                                                # seed:* script, because this touches live customer-facing
                                                # records. Parses PROPERTY_TYPES out of the TypeScript.
                                                # Already run 2026-09-14 by the project lead.
node scripts/fix-b82-layout-frame.js            # B82 one-off: rewrites propertyLayouts docs into the
                                                # floor-file frame (C32 in Data Access). Dry-run DEFAULT,
                                                # --apply REQUIRED, the dry run READS LIVE DATA. Admin
                                                # SDK, so rules never block it; run it AFTER the
                                                # propertyLayouts gate is live, which refuses the old-APK
                                                # re-save that would subtract the shift twice.
node scripts/remove-ar-model-tokens.js          # B87: strips download tokens from properties/{id} model
node scripts/fix-property-display-data.js       # URLs + ar/** object metadata / stale mapAddress + 1x1
node scripts/delete-philip-chat-log.js          # gallery images / Q50's server-side chat log. All three:
                                                # dry-run DEFAULT, --apply writes, both READ LIVE DATA,
                                                # idempotent. All three applied 2026-09-30.
```

The first two are a pipeline in that order — `build-plan-overlay.js` consumes what `extract-lot-shapes.js` writes — and both outputs are committed, so neither runs in CI or at deploy time. Re-run them only when the source plan changes. See **Site Plan & Lot Map**.

Run a single unit test file:
```bash
npx vitest run src/__tests__/financial.test.ts
```

Run E2E tests (Playwright — requires dev server or auto-starts one):
```bash
npx playwright test                                         # Run all E2E specs
npx playwright test tests/e2e/broker-inquiries.spec.ts      # Run a single spec
npx playwright show-report                                  # Open last HTML report
```

**`RECAPTCHA_SECRET_KEY` is deliberately absent from CI's `e2e` job, and NOT because it breaks sign-in.** **The real reason is flakiness, not failure** — the score is non-deterministic and IP-reputation-driven, and `auth.spec.ts` deliberately submits a wrong password and a non-existent email on every run from one shared runner IP, exactly the pattern reCAPTCHA scores down. So if a sign-in spec ever fails on *"We could not verify you are human."*, that is a low score, not a misconfiguration. `playwright.config.ts`'s `webServer` runs `npm run dev`, which loads `.env.local`. **The `E2E_*` overrides in `tests/e2e/helpers/session.ts` stay unset for a different reason:** they are read with `??`, which does not fall back on an empty string, so wiring them to undefined secrets substitutes `""` and breaks every sign-in.

Unit tests live in `src/__tests__/`. E2E tests live in `tests/e2e/` — `ls tests/e2e/*.spec.ts` is the whole browser-level regression net — with shared sign-in in `tests/e2e/helpers/session.ts`. **The specs sign in with the demo accounts against real production Firebase and are read-only by design** — a spec that submitted a form would write production data on every CI run and again on each retry. **Since Q74 a public page arrives as real server HTML before React has attached a handler**, so a spec that clicks or types on one must `await waitForAppReady(page)` (`helpers/session.ts`) after `goto` — otherwise the input is lost, reliably on CI's slower dev server and rarely against a local production build, which hydrates faster. `vitest.config.ts` sets `globals: true` and excludes `tests/e2e/**`. **`globals: true` covers the runtime only — `tsconfig.json` does NOT list `vitest/globals`, so `describe`/`it`/`expect` without an import runs green and fails `npx tsc --noEmit` with `TS2582`/`TS2304`.** Every test file imports them explicitly; keep doing that. The invariant is that these two counts are **equal**, not what they are: `ls src/__tests__/*.test.ts* | wc -l` against `grep -l "from 'vitest'" src/__tests__/*.test.ts* | wc -l`.

**`npm run test` passing does not mean the code typechecks.** Vitest strips types with esbuild and never checks them, so a real `TS2345` sails through a fully green suite. `npx tsc --noEmit` is the check that catches it and it takes seconds; CI runs it as its own step between lint and the test run. Run it on any change that touches TypeScript before calling the task done.

`vitest.config.ts` sets `environment: 'node'` with **no jsdom** — there is no DOM in the unit suite, so nothing here renders a component. That is the structural reason logic worth testing gets extracted into `src/lib/` (`appointmentTime.ts`, `chatWidgetActions.ts`, `propertyDetails.ts` are all extractions of exactly this kind) rather than tested in place inside a `.tsx` file. Component behaviour is covered by the Playwright E2E suite instead.

`src/__tests__/approve-pending-route.test.ts` is a real Firestore-emulator integration test (not mocked) covering the `/api/approve-pending` claim/race logic, validation guards and branch writes — it self-skips under plain `npm run test` when no emulator is detected. Run it for real with:
```bash
npx firebase emulators:exec --only firestore "npx vitest run src/__tests__/approve-pending-route.test.ts"
```

`src/__tests__/respond-quotation-route.test.ts` is the same kind of real Firestore-emulator integration test, covering `/api/respond-quotation`'s `runTransaction`-based race safety (accept/decline racing for the same quotation) and the 404/403 enumeration fix (a quotation that doesn't exist and one that isn't yours both return an identical 404). Same self-skip behavior; run it for real with:
```bash
npx firebase emulators:exec --only firestore "npx vitest run src/__tests__/respond-quotation-route.test.ts"
```

**Both of those commands have two prerequisites that are not in `package.json` and will not announce themselves.** `firebase-tools` is **not** a devDependency, so `npx firebase` resolves to whatever is installed globally — CI pins **`firebase-tools@15.1.0`** deliberately. And the Firestore emulator is a **Java** process: `firebase-tools` ≥ 15 refuses to start below **Java 21**. CI's `setup-java@v4` step exists to *pin* that — never below 21, or it downgrades the runner under the minimum. The failure is at least loud: `emulators:exec` exits non-zero **before** running the script, so zero tests run rather than quietly skipping. It also drops a gitignored **`firestore-debug.log`** in the repo root (see the `apphosting.ignore` drift note below).

**CI already does this for you, so the skipped count a local run prints is not what CI sees.** `.github/workflows/ci.yml` runs on push and PR to `main` in two jobs: `quality` (lint → `npx tsc --noEmit` → the **whole** Vitest suite wrapped in `firebase emulators:exec --only firestore --project demo-philview-rules-test "npm run test"` → `next build`) and `e2e` (needs `quality`, boots the app and runs `npx playwright test`, uploading `playwright-report/` as an artifact for 14 days). Because CI wraps the entire suite rather than the two named files, both emulator tests execute there and the run reports **zero skipped** — a local `npm run test` without an emulator skips them and still prints green. **A green PR run does not prove the `main` run**; check the `main` run before treating a merge as validated.

Deploy to Firebase. **The App Hosting CLI's exit code and its `Deploy complete!` line do not prove a rollout:** on 2026-10-31 build `build-2026-10-31-005` failed (`next/font/google queries have exactly one entry` in Turbopack's Google font replacer, with nothing from this repo's code in the error) while the CLI exited 0, and philview.org stayed on the previous build. Search the output for `Rollout for backend philview-web failed`, then confirm the change on philview.org itself. The same commit built on the retry, so that failure was transient and its cause is unknown:
```bash
firebase deploy --only apphosting:philview-web --project philview-f38b8 --non-interactive
firebase deploy --only storage --project philview-f38b8 --non-interactive        # storage rules only
firebase deploy --only firestore:rules --project philview-f38b8 --non-interactive # Firestore rules only
```

**This repo ships TWO independent deployables, and the command above is only one of them.** The second is the **MCP server** — `scripts/mcp/firebase-mcp-server.js`, which runs as its own Cloud Run service (`philview-mcp`, `asia-southeast1`) built from `scripts/mcp/Dockerfile` via `scripts/mcp/cloudbuild.yaml`. **Editing that file and deploying App Hosting ships nothing**; it needs its own build + deploy (full runbook, including two flag traps, in `scripts/mcp/DEPLOY.md`):

```bash
gcloud builds submit --config scripts/mcp/cloudbuild.yaml .
gcloud run deploy philview-mcp --image gcr.io/philview-f38b8/philview-mcp --region asia-southeast1 \
  --platform managed --allow-unauthenticated --port 3335 \
  --set-secrets=FIREBASE_SERVICE_ACCOUNT_JSON=philview-mcp-sa:latest \
  --set-env-vars MCP_HOST=0.0.0.0,MCP_FIREBASE_PORT=3335
```

Three things about it that are not guessable from the app side. **`--port 3335` is required** — the server listens on `MCP_FIREBASE_PORT` while Cloud Run health-checks 8080, so without the flag the revision never goes live even though the image is fine. **Its service account arrives from Secret Manager**, not ADC: the server accepts four env vars across two resolvers (`firebase-mcp-server.js:14-45`) and **inline beats path** (`FIREBASE_SERVICE_ACCOUNT_JSON`, then `..._BASE64`, then the `GOOGLE_APPLICATION_CREDENTIALS` / `FIREBASE_SERVICE_ACCOUNT` file paths, then ADC with a warning). Every failure in that chain is **fatal, never a fallthrough** — a malformed inline value `process.exit(1)`s rather than silently demoting to ADC. And **`--allow-unauthenticated` is not an open door**: every user-scoped tool takes an `idToken` and calls `auth.verifyIdToken()` (`:191-196`), so authorization lives in the tool layer, not in Cloud Run IAM. The live URL is pinned in `apphosting.yaml` as `MCP_FIREBASE_URL`, so a redeploy that changes the hostname means editing that file and redeploying the app too.

---


### Added after the move (2026-10-01)

```bash
node scripts/seed-app-config.js     # appConfig/android, the APK hard version gate. Dry run prints the doc with no
                                    # credentials; --apply writes. Version code + url are READ from src/lib/appDownload.ts
                                    # (ANDROID_APP_VERSION_CODE / ANDROID_APP_DOWNLOAD_URL); --min is required, --latest
                                    # only a cross-check. Refuses to gate an ungated build or lower latestVersionCode.
node scripts/notify-app-update.js   # one-off "please update" notice + data-only push to every non-archived client with
                                    # a device. --apply REFUSES until the pinned APK is newer than v1.10.2, appConfig/android
                                    # names it, and the live philview.org homepage links to it. Re-runnable: pushedAt marks
                                    # delivery, so only failed pushes are retried, never a second notice.
```

**`node scripts/create-owner.js --name "…" --email <local-part> --forward-to <personal inbox> [--apply]`** (2026-10-01) is the ONLY way to create an Owner: no route does it, so nobody signed in to Philview can mint one (`createOwnerScript.test.ts` pins that). Dry run checks the input and that the address is free. `--apply` goes through `src/lib/staffAccountServer.ts` (loaded with `jiti`), so the Owner gets the same @philview.org forwarding, emailed temporary password and first-sign-in password change as every other staff account. It reads `GOOGLE_APPLICATION_CREDENTIALS` from the shell or `.env.local`, and the Cloudflare token and Resend key from Secret Manager via `gcloud`; it never prints the password or a secret.

`scripts/lib/apk-version.js` reads `versionCode` out of an APK's own manifest for `publish-apk.js`, which now writes `ANDROID_APP_VERSION_CODE` in the same edit as the url and refuses a code that goes down. **Release order:** publish the APK -> deploy the web app -> deploy rules -> `seed-app-config.js --apply` -> `notify-app-update.js --apply`.

`node scripts/apply-illustrative-data.js` (2026-10-09) writes the illustrative listing set held in `scripts/lib/illustrative-data.js`: dry-run by default, `--apply` writes, safe to run twice. Detail in [`production-data.md`](production-data.md).

`node scripts/cleanup-demo-junk.js` (2026-10-13) is a one-off that removes the test records no screen can remove (junk inquiry replies and document requests on the demo accounts, an expired sample quotation, a PHP 12,312,312 test payment with its balance) and sets the demo client's accepted quotation totals to its schedule's. Every target is named by id with a guard, so a record that changed is skipped and a second run does nothing. Dry-run by default, `--apply` writes one batch; both read production, so both need `GOOGLE_APPLICATION_CREDENTIALS` in the shell.

`node scripts/cleanup-qa-2026-10-13.js` (2026-10-13) is the data half of that day's QA pass, same shape and same usage: it deletes the second copy of three double-submitted appointments and one appointment for a property that does not exist, relabels three billing inquiries, marks Villa Hasen and its parcel Reserved, and, by rule, deletes every "... Pending Approval" notice whose request is already decided.

**`npm run seed:lots` leaves a lot's `propertyId` alone (B95, fixed 2026-10-10).** `scripts/data/lots.json` carries no `propertyId`, and the update branch merges the whole payload, so the old `propertyId: lot.propertyId ?? null` blanked every lot's link to its listing on a re-run. That link is what the Available Lots cards ("Offered with <listing>", Q87 H4) and Android's `Lot.propertyId` read; `relocate-properties-to-estate.js` writes it. The seed now writes the field only when the JSON names one, and `lotPlanGeoref.test.ts` pins that. Read from the code, never run against production in either form.

- `scripts/remove-night-demo-appointments.js` (2026-10-31, Appendix E Figure 206): deletes the DEMO client's appointments outside office hours and nobody else's. Dry run by default; `--apply` deletes; needs `GOOGLE_APPLICATION_CREDENTIALS`.
