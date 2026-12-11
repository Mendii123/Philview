# Philview Mobile — Developer Guide

This guide covers the Philview Android app (`mobile/`). The web app and the shared Firebase backend live in `../web/` (see `web/docs/DEVELOPER_GUIDE.md`).

**This file is rules only.** Every bullet is a rule a past session had to learn the hard way. The
*reasoning*, evidence and diagnostic history behind any of them lives in `docs/PROJECT_JOURNAL.md`
(273 KB, deliberately not loaded each session). Go there when you need the why; you do not need it to
work safely. When you finish a feature or fix, its entry goes in the journal — and a one-line rule
comes back here only if a future session must not violate it.

## Project Overview
+ A marketing and CRM app for Philstar's property business: customers browse/search properties, book
  appointments, get quotations, track payment balances, request legal/financial documents, and
  customize furniture layouts in AR. Staff roles (owner/director/broker/accountant/marketing) manage
  the same Firestore data from the companion web app.
+ Main app: native Android in Kotlin + Jetpack Compose. AR viewer: SceneView. Furniture editor: Unity
  as a Library, its generated Android export committed at
  `UnityFurnitureEditor/Build/AndroidExport/unityLibrary/`.
+ Not a single-stack app. Native Android and the embedded Unity module must stay in sync.

## Architecture at a Glance
Gradle modules (`settings.gradle.kts`):
+ `:app` — the application (`com.example.philview_mobile`, minSdk 29, target/compileSdk 36,
  Kotlin 2.2.0 / AGP 8.13.2)
+ `:unityLibrary` and `:unityLibrary:unity-editor-bridge.androidlib` — sourced **directly** from the
  export tree above (not a copy; editing the export edits the module)

Build constraints worth knowing before touching Gradle:
+ **Dependencies are declared in two places.** `gradle/libs.versions.toml` holds Compose, Navigation,
  Coil, SceneView/ARCore, Filament, Jolt, Credentials, serialization. But **Firebase BOM 34.7.0, Maps
  Compose 4.3.3, play-services-maps 18.2.0, CameraX 1.3.4, appcompat 1.7.0 and
  `material-icons-extended` are inline coordinates in `app/build.gradle.kts`** —
  `material-icons-extended` carries no version because the Compose BOM above it supplies one. Match
  the neighbouring dependency's style rather than migrating one to the other.
+ `settings.gradle.kts` declares a `flatDir` repo at `unityLibrary/libs` — that is how
  `unity-classes.jar` resolves, and the root cause of the `UnityPlayerActivity` IDE quirk below.
+ Java/Kotlin target is **11** (not 17), `ndkVersion 23.1.7779620`, and
  `packaging.jniLibs.useLegacyPackaging = true` (Unity ships uncompressed native libs). **The JDK that
  runs the build is a separate thing** — AGP needs 17+ and CI pins `setup-java` to 17. Do not "align"
  the two.
+ **`gradle.properties` is version-controlled and shared — never put a machine-specific path in it.**
  `org.gradle.java.home` was pinned there to one machine's JBR since the initial commit, and because a
  project `gradle.properties` overrides `JAVA_HOME`, the repo built on exactly one computer; nothing
  surfaced it locally, because locally is where the assumption holds. A machine-specific JDK belongs
  in `~/.gradle/gradle.properties`. **`unityStreamingAssets` must stay** — both
  `unityLibrary/build.gradle` and `launcher/build.gradle` read it for their `noCompress` list.
+ `:unityLibrary`'s `abiFilters` are **ARM-only** (`armeabi-v7a`, `arm64-v8a`) — that is why the Unity
  editor cannot run on an x86_64 emulator.
+ `release` has `isMinifyEnabled = false` and `proguard-rules.pro` is empty, so **release builds are not
  shrunk**. Unity ships its own `consumerProguardFiles`, so enabling minification is
  plausible but untested — treat the first minified build as needing real device verification.

Key dependencies beyond Compose/Material3: Firebase BOM (Auth, Firestore, Storage, Functions,
Messaging, Analytics); SceneView/ARCore (AR replay); Filament + Jolt (`jolt-jni-android`; native fallback editor only);
CameraX (image search capture); Credential Manager + `googleid` (Google sign-in);
kotlinx.serialization (the Android↔Unity JSON contract, `UnityFurnitureEditorIntentCodec`); Google Maps Compose (the Properties map tab).

### Package layout (`app/src/main/java/com/example/philview_mobile/`)
+ `ui/screens/` — the 17 top-level screens. **Three naming traps:** the Profile screen's route object
  is `AppRoute.Menu` (route `"menu"`), **not `AppRoute.Profile`**; **`Menu` is no longer a bottom-nav tab**
  (Profile is reached
  from the Dashboard avatar, and the freed fifth slot went to `AppRoute.Activity`); and **`AuthScreen`
  is not reached via `AppRoute` at all** — `AppRoute.Auth` is declared but referenced nowhere, because
  the auth gate sits *above* the NavHost. `ChatbotScreen` is a `dialog()` destination; the other 15 are
  `composable()` entries (16, since `ImageSearch` has plain and with-args forms).
  - `ActivityScreen` is an **aggregator, not a new data source** — it lists inquiries, document
    requests and interior designs with a count and one-line status each, reusing the existing
    `listenXxx` subscriptions. Its summary rules live in `util/ActivitySummary.kt`.
  - `PropertyDetailScreen` is a **detail destination** (plain push, never `navigateToTab` — B65), reached
    from a card tap on the Properties list tab, the map tab, the Dashboard's Featured Properties card
    (missed by the original sweep, fixed 2026-09-05, B71), and the Wishlist and Image Search match cards
    (missed by *that* sweep too, fixed 2026-09-06, B77 — see the scope-gap pitfall under Working Rules,
    now on its third recurrence). It replaced the Unity editor as the card's
    tap target: tapping used to launch the editor directly, so a property with no 3D model had nowhere
    to show a description, spec sheet or feature list. The editor is still reachable, from the AR entry
    point, gated by the same `Property.hasEditorEntry()` used everywhere else.
    Its hero image is a `HorizontalPager` with a 4s auto-advance and dot indicators whenever
    `util/PropertyDetails.kt`'s `resolveGalleryImages()` returns more than one photo (`imageUrl` plus
    `Property.images`, deduped); today that is almost never, because the accountant's edit form has no
    gallery-upload field (B72) — a single photo renders as a plain `AsyncImage`, no pager overhead.
+ `ui/components/`, `ui/theme/` — the shared design system. **Five load-bearing rules:**
  - **Both color schemes define the complete Material 3 role set deliberately.** An unset role falls
    back to Material's stock baseline, which renders *purple* in this navy-and-gold app. If Material
    adds a role, set it in `Theme.kt`.
  - **Use the tokens** — `PhilviewSpacing`, `PhilviewRadius`, `PhilviewElevation`, `PhilviewShapes`
    (wired into `MaterialTheme.shapes`, so Material components inherit the radii) and
    **`PhilviewRule.width`** for every `BorderStroke`. A raw `dp` where a token exists is how four
    corner treatments ended up on screen at once.
  - **`PhilviewRule.width` is `2.dp` and is the Kotlin half of web's `--rule-width` (2026-09-15).**
    It exists because zeroing elevation made the *border* the load-bearing element of the whole
    direction, and it was then written as a literal `1.dp` at **seven** hand-rolled sites with
    nothing tying them together — so "make the rules heavier" was a seven-file edit that one missed
    site would break silently, and the miss would read as a rendering fault rather than a typo.
    **Note the reason the two platforms agree is the DESIGN, not the renderer.** Web is on 2 partly
    because Chrome floors a used `border-width` to whole device pixels, so its canvas-approved
    1.5px was byte-identical to 1px. `dp` is density-independent and 1.5.dp would render fine here.
    **Do not "fix" this to a fractional value on the grounds that Android can take one** — the same
    drawing would then ship at two different line weights.
  - **Status colors go through `PhilviewStatus.colors`** (theme-aware, via a `CompositionLocal`), never
    a raw `PhilviewGreen`/`tertiary`.
  - **Light is the default theme.** `MainActivity` passes `darkTheme` from `AppPreferences`; the
    `isSystemInDarkTheme()` default applies only to previews. A stored dark preference still wins.
  - **Four components own the shared list-screen states** — each carries its full reasoning in its own
    KDoc:
    - `ListLoadingIndicator` — shown until a listener's first snapshot arrives, so a screen never claims
      "No inquiries yet" before it knows. **Callers must clear the loading flag in `onError` as well as
      `onUpdate`**, or a permission failure becomes a spinner that never stops.
    - `ListErrorBanner` — goes **above** the list and **never replaces it**. An error is extra
      information about the data, not a substitute; stale rows the customer can still act on beat a
      blank screen. Nine screens use it.
    - `ConfirmActionDialog` — the gate for actions the customer cannot undo (cancelling an appointment,
      accepting/declining a quotation). Deliberately **not** used for deleting a notification.
    - `ListEmptyState` — a genuinely empty collection, **never** a failed read (that stays
      `ListErrorBanner`'s job — "you saved nothing" and "we couldn't find out what you saved" are
      different claims). Its icon is decorative and hidden from accessibility via
      `clearAndSetSemantics`, not given a `contentDescription`. Used by `WishlistScreen`,
      `PropertyDetailScreen` and `AppointmentsScreen` (pending list, responses list) so far —
      the latter replaced a local `EmptySectionState` text-only helper, deleted rather than left dead.
    - **Adoption is complete in rule, not in component, and the remaining hand-rolled sites are
      deliberate.** `ActivityScreen` renders summary rows, so it carries a per-row `failed` flag.
      `ImageSearchScreen`, `ArViewerScreen`, `ProfileScreen` and `AuthScreen` draw their own states, and
      **no open register row remains against any of them** — both `ImageSearchScreen` and
      `ArViewerScreen` carry an `arePropertiesLoaded` flag set in **`onError` as well as `onUpdate`**.
      `ArViewerScreen` keeps its own widgets **on purpose**: its picker and error cards sit on dark AR
      chrome over a camera feed, while the shared components are themed for a Material surface. Two
      hand-rolled confirmations (`ProfileScreen`'s logout, `ArViewerScreen`'s submit) also bypass
      `ConfirmActionDialog`. **Obey the rules everywhere; reuse the components wherever the surface is
      Material.**
+ `ui/navigation/` — `AppRoutes.kt`, `PhilviewApp.kt` (NavHost + AR return flow), `BottomNavItems.kt`
+ `ui/unityeditor/` — Kotlin-side bridge Activity/ViewModel/codec for the active Unity editor flow
+ `ui/editor/`, `physics/`, `interaction/`, `rendering/filament/` — the native Filament fallback editor
+ `domain/editor/model/` — `PropertyLayoutDocument`, the layout JSON contract shared by **both** editors
  and AR replay. Changing it is a cross-stack change (Android + Unity).
+ `data/editor/` — layout persistence, and **not** fallback-editor-only: the Unity editor and
  `ArViewerScreen` both go through it. The important shape is the `LayoutStore` seam —
  `PropertyLayoutLocalDataSource` (device file) and `FirestoreLayoutStore` (cloud) both implement it and
  **must throw on failure**; `PropertyLayoutSync` composes the two and owns every decision about what a
  failure means; `DefaultPropertyEditorRepository` just delegates. `loadLayout()` returns
  `EditorLoadResult<T>` where `data == null && error == null` is the *only* "no saved layout" signal.
  The **same seam shape** governs the furniture catalog: `FurnitureCatalogSource` must throw,
  `FurnitureCatalogReader` waits for **both** furniture collections before returning and never lets one
  collection's failure discard the other's items, and `mergeFurnitureCatalog()` is the single merge/sort
  rule shared by the live listener and the one-shot read. Also here: `ModelBinaryCache` (GLB downloads)
  and `PropertyEditorSpecDataSource`.
+ `data/` (root) — `FirestoreRepository.kt` (primary Firestore access), `FirebaseProvider.kt`,
  `AppPreferences.kt`
+ `messaging/PhilviewMessagingService.kt` — the whole push subsystem is this one file plus a manifest
  `<service>`, a `<meta-data>` icon/channel pair, and a `LaunchedEffect(user?.id)` in `PhilviewApp`.
+ `model/Models.kt` — shared Firestore-backed domain models

### `util/` — where anything worth unit-testing goes
The screens have no seam (see Screen & Data Pattern), so extractable logic is pushed here.

| File | Owns |
|---|---|
| `Formatters.kt` | currency, initials, `formatDisplayDate()`/`formatDisplayTime()`, `formatInquiryDepartment()`, and **`parseTimestampString()`** — the one string→epoch cascade, called by both `FirestoreRepository.parseTimestamp` and the catalog merge, because Firestore rows reach Android as ISO strings, stringified `Timestamp`s *and* plain dates |
| `Quotations.kt` | quotation expiry / response-eligibility rules |
| `StatusColors.kt` | per-domain status-badge colors |
| `InteriorSummary.kt` | interior-layout summary text |
| `ActivitySummary.kt` | Activity row counts/highlights. Takes plain `List<String>` statuses so it is testable without Firestore objects. **Status casing is inconsistent across collections** — `documentRequests` defaults to lowercase `"requested"`, `interiors` to `"Pending"`, and web writes both — so every comparison is case-insensitive, and an unrecognised status counts toward the total but never drives a highlight |
| `PasswordPolicy.kt` | the one password rule for every flow that sets a password, signup included; mirrors web's rules so the two cannot drift |
| `PropertyAr.kt` | `hasAnyArModel()` / `hasEditorEntry()` — the single "can this property open the 3D editor" predicate, used at all three call sites |
| `PropertyDetails.kt` | `sanitizePropertyFeatures()` — drops any `features` entry that merely restates a structured spec field (bedrooms/bathrooms/parking/area), **agreeing or not**, since the specs bar is always authoritative and an agreeing entry today is one edit away from disagreeing tomorrow (B71); `resolveGalleryImages()` — `imageUrl` + `images`, deduped, first-seen order, mirroring web's `allImages` (B72) |
| `GlbValidation.kt` | `checkGlbHeader()`/`readGlbCheck()`, shared by `ModelBinaryCache` and AR so a bad response cannot be caught in one path and cached as a model in the other |
| `Appointments.kt` | past/next/previous selection. Two safe-failure rules are pinned by tests: an unparseable date is *never* treated as past, and a missing time counts as end of day. `selectPreviousAppointment()` counts only `confirmed`/`completed` — presenting a cancellation as someone's last appointment is a claim the data does not support |
| `Transactions.kt` | `selectTransactions()` returns rows, totals, source **and** `isLoading` from one call (see the pairing rule under Firestore Data Model) |
| `ArReplay.kt` | `resolveArPlacementTransform()` + `planArReplay()` (the Unity→Filament conversion, lifted out of `ArViewerScreen` so it is testable), plus `resolveRotatedPlaneOffset()` + `normalizeRotationDegrees()` |
| `UnityAvailability.kt` | `resolveUnityAvailability()` — checks for `libmain.so` in `nativeLibraryDir` rather than an ABI name or a loadable class, and **fails open** |
| `ProfilePhoto.kt` | profile-photo limits and downscale maths — the client half of a control that really lives in web's `storage.rules` |
| `Wishlist.kt` | `selectSavedLots()` (saved parcels still available, the rest COUNTED) + `selectWishlistProperties()` + `containsProperty()` — the saved-id → live-property join, which **counts** saved properties that no longer exist rather than quietly rendering a shorter list |
| `ModelCacheRevalidation.kt` | AR's conditional `HEAD`: `planModelRevalidation()`/`resolveRevalidationOutcome()` |
| `ModelCacheKey.kt` | the editor's version-token key and its pruning: `modelCacheFileName()`/`isSupersededCacheEntry()` |
| `PaymentPlanPreview.kt`, `NumericInput.kt`, `PropertyCompare.kt`, `Statement.kt` | the buyer tools (2026-10-29, web parity for respondents 14/15/19): loan-calculator amortization equal to web's schedules (`BuyerToolsTest` pins web's figures), numbers-only input, side-by-side comparison rows (a taken house is never offered), and the account statement + its print HTML (`StatementTest`). Export is behind a password/Google re-auth and prints through Android's print dialog |
| `ChatSuggestions.kt`, `VerificationEmail.kt` `verificationRouteOutcome()` | Philip's starter chips + forbidden verbs, and the verify-email route's status mapping, both pinned to web (`ChatSuggestionsTest`, `VerificationEmailTest`) |

**The last two are separate files because they are deliberately different answers** — see the cache
pitfall under AR model loading before touching either.

## Screen & Data Pattern
Every customer screen is built the same way, and it is **not** the idiomatic-Android way. Match it
rather than "modernising" it — `lifecycle-viewmodel-compose` is on the classpath, so reaching for a
screen ViewModel compiles fine and matches nothing else in the app.

+ **There are no screen-level ViewModels.** The only two belong to the editors
  (`PropertyEditorViewModel`, `UnityFurnitureEditorViewModel`). All 16 screens call
  `FirestoreRepository` directly.
+ **`FirestoreRepository` is a Kotlin `object`** — a singleton, no DI anywhere. Its read API is
  `listenXxx(...)` returning a `ListenerRegistration`, not `suspend` functions and not `Flow`.
+ **A screen owns its own state and subscription:** `remember { mutableStateOf(...) }` plus
  `DisposableEffect(user.id) { val l = FirestoreRepository.listenXxx(...); onDispose { l.remove() } }`.
  Writes are called straight from composable callbacks.
+ **Each listener gets its own loading flag, cleared in `onUpdate` *and* `onError`.** One shared flag
  is wrong wherever listeners feed different sections — `DashboardScreen` carries **five** because a
  slow properties read must not hold the balance card hostage. `onError`'s `= {}` default makes
  omitting the handler silent, so an omission must be a choice you can defend. *(Dropping that default
  so omission becomes a compile error is a known, deliberately deferred follow-up — it touches every
  call site.)*
  - **Flag count ≠ listener count, and `DashboardScreen` is where they part: SEVEN listeners, five
    flags.** Two run flagless, for the same underlying reason but not the same behavior otherwise — do
    not harmonise them. The notification-badge listener (`listenNotificationsForUser`) has no loading
    flag and **never writes `errorMessage` either**: a flag exists to stop a section making a
    **positive claim** before it knows ("₱0.00", "Nothing coming up"), and **a badge makes no claim
    while it is absent** — it simply isn't drawn. An app-wide error strip reading `PERMISSION_DENIED`
    because a *count* failed is worse than a bell with no number, and `NotificationsScreen` reports that
    failure properly when opened. The wishlist listener (`listenWishlist`, backing the featured-card
    hearts) also has no loading flag — an unfilled heart is exactly what an unsaved property already
    looks like, so there is no early claim to protect — **but it DOES write `errorMessage` on failure**,
    because unlike the badge, a heart invites a tap that would then fail against a stale read. **Do give
    a flag to any new listener that owns a section** — these two are deliberate exceptions, not a
    precedent.
  - **`BalanceScreen` has the same shape, and unlike the two exceptions above it was not deliberate —
    it was a real gap, live until B79 (2026-09-06).** Four listeners (`profile`, `transactions`,
    `accountBalance`, `quotations`) run behind only **two** flags (`isProfileLoaded`,
    `isTransactionsLoaded`); `accountBalance` and `quotations` write only into the shared
    `errorMessage` on failure and gate nothing. The hero card rendered `UserAccountProfile()`'s default
    "₱0.00" as fact before the profile listener ever answered — the exact failure `DashboardScreen`'s
    own source comment warns against, committed on the one screen that is entirely about money. Fixed
    by threading `isProfileLoaded` into `BalanceContent` to gate the hero card behind
    `ListLoadingIndicator()`. **Still open: the payment-schedule card's own `accountBalance`-driven
    section remains unflagged** — outside B79's filed scope, not a documented exception, not yet fixed.
+ **Where a screen owns a real form, its state uses `rememberSaveable`, with three carve-outs.**
  Activity recreation from rotation *or* process death was discarding half-typed forms. Open-dialog
  flags and edited field values are saveable; keep `remember(user.id)`'s key so switching account
  re-seeds. The carve-outs: **in-flight guards** (`isSaving`, `isUploading`) stay plain `remember`,
  because restoring `true` leaves a control disabled with no surviving callback to clear it; **password
  fields** stay plain `remember`, because `rememberSaveable` round-trips through the saved-instance-state
  `Bundle`, which the system may write to disk; and **state describing a live AR session**
  (`modelRotationDeg`, `isPlacementLocked`) stays plain `remember`, because the anchor and tracked plane
  do not survive recreation. **The three carve-outs are one test, not three exceptions: save it only if
  the thing it describes will still be there afterwards.** **This is the rule for new work, not a
  description of all 16 screens** — five have adopted it (`ProfileScreen`, `AppointmentsScreen`,
  `DocumentRequestsScreen`, `ImageSearchScreen`, `BalanceScreen`). `AuthScreen`, `PropertiesScreen`,
  `FaqScreen` and `ChatbotScreen` still lose filters, search terms and unsent drafts on recreation.
+ **`UserProfile` is threaded down as a parameter** (`fun XScreen(user: UserProfile, ...)`), never
  fetched per-screen.
+ **The auth gate lives above the NavHost.** `PhilviewApp` holds `user: UserProfile?`, runs a
  `FirebaseAuth.AuthStateListener` in a `DisposableEffect`, and branches three ways: spinner while
  `isCheckingAuth`, `AuthScreen` when `user == null`, else `MainApp` (Scaffold + NavHost,
  `startDestination = Dashboard`). That is why there is no `composable(AppRoute.Auth.route)`.

This is the direct cause of the Testability note under Existing Tests: no seam exists inside a screen.

## Configuration & Secrets
All cross-service config is checked-in Android resources — no env vars, no build-time injection.
`local.properties` carries only `sdk.dir`; `app/google-services.json` is committed.

+ `app/src/main/res/values/strings.xml` is the single config surface:
  - `philview_web_base_url` — the deployed Philview Web app; every backend call, photo search included
    (since v1.11.41 there is no vision Space URL or key in the APK)
  - `google_maps_key` — read via the manifest's `com.google.android.geo.API_KEY`; the map tab degrades
    to a placeholder if blank or still the `YOUR_GOOGLE_MAPS_API_KEY` sentinel
+ Repointing any backend is a string-resource edit plus an APK rebuild.
+ Manifest hardening is deliberate (`allowBackup="false"`, `usesCleartextTraffic="false"`, camera/AR
  features `required="false"`, `com.google.ar.core` meta-data `"optional"`). Do not relax any of these;
  the AR/camera ones exist so the app still installs on non-AR hardware.
+ **`MainActivity` is `screenOrientation="portrait"`; the two editor activities are deliberately not** —
  the Unity player manages its own orientation, and landscape helps a 3D editor. **The lock is not the
  fix for the `rememberSaveable` work**: process death recreates the activity regardless of orientation,
  and Android 16 ignores orientation restrictions on large screens for apps targeting SDK 36.

## Backend HTTP Surface
There is deliberately **no shared network layer**. Each screen hand-rolls its own `HttpURLConnection`
plus a Firebase ID token. Do not "consolidate" this unless the task explicitly asks.

+ `/api/mobile-agent` — `ChatbotScreen`
+ `/api/notify-role` — `ChatbotScreen` (escalation + reschedule), `DocumentRequestsScreen`,
  `ArViewerScreen` — all fire-and-forget in their own `launch`, non-fatal on failure, never awaited by
  the UI coroutine that dismisses a dialog. **This route is also the sender for push** (it writes the
  `notifications` document and pushes to that user's `fcmTokens` in one call), so Android is on both
  ends of it. **The push contract is `data.title` / `data.body`** — those exact field names, in a
  **data-only** payload — with no build-time link to web; the tests on each side are the link. Renaming
  either silently produces a notification reading "Philview" with no body.
+ `/api/respond-quotation` — `BalanceScreen` (the customer never writes `quotations` directly)
+ `/api/password-reset` — `AuthScreen`'s "Forgot Password?" (B94, v1.11.2; the button's `onClick` was empty
  before). **The one call with no ID token**: the customer cannot sign in. `util/PasswordReset.kt` mirrors
  web's `src/lib/passwordReset.ts`: HTTP 503 falls back to Firebase's own `sendPasswordResetEmail`, and the
  confirmation never says whether the account exists. `PasswordResetTest` pins both and that the button is wired.
+ `/api/verify-captcha` — `AuthScreen`, no ID token (2026-11-02). Turnstile cannot run natively, so
  `ui/components/TurnstileBox.kt` shows the website's `turnstile-mobile.html` in a WebView. `util/CaptchaCheck.kt`
  follows web's `AuthPage`: `turnstileBlock()` requires the tick while the widget is up or loading, a widget that
  could not load carries on so a Cloudflare outage locks nobody out, and a refused token stops the attempt. Tokens
  are single-use, so every attempt gets a fresh widget.
+ Photo search — `searchByPhoto()` (`ImageSearchScreen.kt`) posts to `$philview_web_base_url/api/image-search`
  and shows its v2 verdict; nothing is matched on the phone since v1.11.41 (2026-11-12). Any answer that is
  not a v2 verdict is a failure worded by `photoSearchFailure()` (`util/ImageSearchChat.kt`).

## Current Active Architecture
+ The active furniture customization flow is the **Unity editor**. The old native Filament editor still
  exists as a fallback path but is not the primary flow.
+ If a task says "3D editor", "customization", or "furniture layout", inspect the Unity flow first.

Primary launch/return path: `ui/unityeditor/UnityFurnitureEditorActivity.kt`, `MainActivity.kt`,
`ui/navigation/AppRoutes.kt`, `ui/navigation/PhilviewApp.kt`, `ui/screens/ArViewerScreen.kt`.

## Source of Truth
+ Firebase/native Android owns property data, furniture catalog data, and saved
  `PropertyLayoutDocument` JSON.
+ Unity is an **editor surface, not the business-logic owner** — it receives session JSON from Android
  and returns updated layout JSON back.
+ Do not move Firebase or persistence logic into Unity unless the task explicitly requires it.

## Firestore Data Model
**This repo's `firestore.rules` is a stale, partial copy — not the deployed source of truth.** The
deployed rules are authored in and deployed from `Philview-Web(scaffold)/firestore.rules`. This copy is
missing collections web added later (`quotations`, `documentRequests`, `notifications`,
`pendingApprovals`, `otp_verifications`, `users/{uid}/fcmTokens`) and is looser than production on
financial writes. `firebase.json` here has been deliberately emptied (`{}`) so `firebase deploy` cannot
touch production from this repo. **The same is true of Storage, and this repo has no copy of those
rules at all** — `storage.rules` lives only in the web repo and carries the size and content-type caps
that gate Android's profile-photo upload (`users/{uid}/**` — 10MB, `image/.*`). When a task needs the
real current rules, check the Firebase MCP (`firebase_get_security_rules`) or the web repo.

This drift was the confirmed root cause of `furniture`/`propertyLayouts` reads returning
`PERMISSION_DENIED` in production (B27) — fixed and deployed from the web repo.

Key collections — a useful rough map, but verify specifics against the web repo or live rules:

+ **`properties`, `furnitures`** — public read; write gated to owner/director/accountant. `furnitures`
  is the primary catalog, written by **both** web and this repo (`scripts/furniture-catalog/`).
  **`FirestoreRepository` no longer reads the legacy singular `furniture` collection (Q60,
  2026-09-15).** B27 split the catalog across the two in July and everything downstream —
  `listenFurnitureItems`, `FurnitureCatalogReader`, `mergeFurnitureCatalog` — existed to paper over
  that until the older documents were migrated. **The migration is finished, confirmed by
  measurement rather than assumed:** web's audit #14 listed the production database's *non-empty*
  top-level collections and `furniture` was absent, so the legacy read had been returning an empty
  list on every launch. `mergeFurnitureCatalog(primary, legacy)` is now
  `orderFurnitureCatalog(items)` — **the de-duplication was kept rather than inlined away**, because
  it is what stops the live listener and the one-shot read drifting into disagreeing about what the
  catalog is (the B47/B59 shape).
  > **The `firestore.rules` grant on `furniture/` is GONE (2026-09-30, PhilViewWeb #91), and the
  > ordering was not cosmetic.** Rules live in the web repo and can only be deployed from there.
  > Pulled before an APK carrying this change had shipped, every *installed* build would have shown
  > a catalog warning for a collection with nothing in it — `FurnitureCatalogReader` tolerates a
  > source failing but still **reports** the error, by design, so "empty" and "unreadable" stay
  > distinguishable. It went only after Bench confirmed every install runs v1.9.6+ (the change
  > shipped in v1.9.1). **Code, then APK, then rule** — the order for any future collection retirement.
  > `furniture/` now falls to the deny-all catch-all: do not add a read of it back.
  The catalog holds
  **217 items across 19 categories**. **How it is read is a rule of its own** — a cache-first listener
  for long-lived consumers, a one-shot server-backed read for the Unity editor launch. Two rules govern
  writing to it, both learned by shipping the mistake:
  - **Write web's shape, not Android's.** `createdAt`/`updatedAt` must be **ISO strings**
    (`new Date().toISOString()`), never `serverTimestamp()` — web's reader is type-explicit, so a
    `Timestamp` reads as `undefined` and its sort key collapses to NaN → 0. **Android accepts Timestamp,
    Date, Long *and* String**, which is exactly why a seeding run broke web for all 217 docs while every
    mobile-side check passed. Also write `scaleProfile` (mirroring web's `getFurnitureScaleProfile`) —
    nothing reads it on either platform, so it is parity, not behaviour, and safe **only** because it is
    unread: the GLBs carry real scale baked in and a consumed profile would fight that. `name` is
    Android-only. **General rule: when two platforms share a collection, verify against the stricter
    reader, not your own.**
  - **Normalise furniture GLBs to real metres before upload — the app will not do it.**
    `UnityFurnitureEditorController.Scene.cs` loads each GLB at its **native size** and only nudges it
    vertically so the bottom rests on the floor; the collider comes from *rendered* bounds, and
    `footprintWidthMeters` is used only for the pre-load placeholder. There is no scale normalisation
    anywhere, so an unprepared asset pack puts a **45-metre office chair** in the room. Fix it in the
    **files** (a wrapper node carrying a uniform scale) — that corrects the Unity editor, AR replay and
    the Filament fallback at once with no Kotlin change and no Unity re-export. And **measure with node
    transforms applied**: accessor `min`/`max` alone is mesh-local and reported that 45 m chair as 24 cm.
+ **`users/{userId}`** — the `role` field (`owner`, `director`, `broker`, `accountant`, `marketing`,
  `client`) drives access everywhere else.
+ **`appointments`, `inquiries`** — owned by the creating user (`userId` field), also manageable by staff.
  - **On an appointment, the contract is the submitted `type` and `time` *strings*, not the form that
    produces them.** `type` must stay one of the five exact values `departmentForType()` switches on,
    and `time` a canonical 24-hour `"HH:mm"` — web dashboards, `/api/notify-role` routing and the
    chatbot's `normalizeAppointmentType()` all read those. The booking **UI** is free to change and the
    two platforms have already diverged on it deliberately; that breaks nothing *because* the written
    strings are byte-identical. Verify the strings a form writes rather than assuming a UI change is
    local, and do not mirror one platform's form onto the other without asking.
  - **`userId` is the *only* ownership signal on an inquiry, and it is deliberately absent on some.**
    Web's public `/api/contact` accepts anonymous submissions; those docs carry **no `userId`** and are
    staff-only by design. A *signed-in* submitter's ID token is verified web-side and `userId` recorded,
    so Android's `listenInquiriesByUserId()` returns those under the existing rule. The field is
    **omitted**, never written as `null`/`""`, because a rule comparing against a placeholder is a hole
    — never "helpfully" backfill a default, on either platform.
+ **`transactions`, `accountBalances`, `paymentSchedules`** — web-authoritative financial data read by
  `BalanceScreen`/`DashboardScreen`.
  - **Payments live in the top-level `transactions` collection, keyed `customerId` — not in the user
    document.** Web deliberately deleted the `users/{uid}.transactions` mirror (the array grew unbounded
    toward Firestore's 1MB doc limit, and a regression test there forbids re-adding it), so **asking web
    to mirror again is off the table**. Android reads the collection and falls back to the legacy array
    only when the collection is loaded and empty — the same precedence web uses.
  - The customer-facing date field is **`recordedDate`** (the payment date the accountant types), not
    `createdAt` (when the row was entered). Precedence: `recordedDate → createdAt → date`.
  - **Keep the fallback rule and the loading rule in the same function** (`util/Transactions.kt`). Split
    them and a loading flag written against the user document clears when the *user doc* lands rather
    than the *collection*, so the empty state resumes claiming "no transactions" with a spinner in front
    of it making the claim look deliberate. **And the totals travel with the rows** — web switches
    `credits`/`debits` on the same condition.
+ **`quotations`** — staff-issued; the owning customer can read but never write directly (accept/decline
  goes through `/api/respond-quotation`). Rendered in `BalanceScreen`.
+ **`documentRequests`** — customer-created; owner can read own and `create` with their own `customerId`,
  accountant-tier staff read/update/respond, privileged-only delete.
+ **`interiors`** — customer-submitted interior design requests awaiting Director review. Android reads
  and writes it (`listenInteriorRequestsByUserId()` / `submitInteriorForReview()`, rendered in
  `InteriorRequestsScreen`). Doc ID is
  deterministic — `"${userId}_${propertyId}"` — so re-submitting overwrites rather than duplicating.
  Rules: customer `create`/`update` gated on `status == 'Pending'` and the absence of a `staffNote` (so a
  customer can neither self-approve nor forge a Director note); `read` owner-or-privileged; `delete`
  privileged-only. **If this feature ever breaks, check the live rules first** — these sat
  committed-but-undeployed for a day, and before that both the submit and list paths returned
  `PERMISSION_DENIED` for every customer.
+ **`notifications`** — queried by `uid` **field** (not owner-doc-path). Read and mark-read are
  owner-only; **delete is owner-or-staff** (staff-only made the customer's Delete button fail
  server-side while the row vanished locally); and **`create` is denied to all clients**. Every
  notification is written by `POST /api/notify-role` using the Admin SDK. Android never creates them.
+ **`faqs`** — public read, backs `FaqScreen`.
+ **`users/{userId}/propertyLayouts/{propertyId}`** — the save target for the editors'
  `PropertyLayoutDocument`; self-access plus `isPrivileged()` read (a Director must see a design to
  approve it).
+ **`users/{userId}/fcmTokens/{tokenId}`** — device push tokens; self-access only. **It is a
  subcollection because it cannot be a field, and that is a rules fact rather than a style preference:**
  `selfProfileUpdateAllowed()` is a strict `changedKeys().hasOnly([...])` allowlist, so a client writing
  `fcmTokens` onto its own user document is `PERMISSION_DENIED` — and widening that allowlist would
  loosen the same rule that fences off `balance`/`transactions`. **The doc id is a SHA-256 of the token**,
  never the token: a `/` inside one would be an illegal document id, and hashing makes re-registering an
  overwrite instead of a duplicate. `updatedAt` is an **ISO string**.
  - **Sign-out drops this device's token, and its two constraints are both load-bearing.**
    `deleteFcmToken()` existed with **no caller** for as long as push had shipped, so the token survived
    under `users/{oldUid}/fcmTokens/{sha}` and the next push for that account still reached the handset.
    `unregisterFcmToken()` **takes the sign-out as a callback rather than running before it**, because
    this subcollection is self-access only: the obvious `deleteFcmToken(...); auth.signOut()` **denies
    its own write**, since `signOut()` is synchronous and the delete is a `Task`. It is **bounded at
    3s**, because Firestore's `delete()` completes only when the write reaches the *server* — offline it
    never completes, and a sign-out gated on it would mean **a customer with no signal cannot log out**.
    The callback fires exactly once on success, failure *or* timeout. Do not tidy it into a sequential
    call, and do not remove the bound.
+ **`users/{userId}/wishlist/{propertyId}`** — saved properties. Doc id **is** the property id, so saving
  twice overwrites; `savedAt` is an **ISO string**. `allow read, write: if isSelf(userId)` — **staff
  deliberately get no read at all**, unlike `propertyLayouts`, where privileged reads exist because a
  Director has a real workflow. A wishlist has no such workflow, so the same grant would expose every
  customer's private browsing interest for no purpose. If aggregate interest signals are ever wanted,
  that is a server-side job with its own decision — **not a widening of this rule**. **The document
  deliberately stores no copy of the property** (no name, price or photo): a denormalised snapshot goes
  stale the moment staff edit the property. `WishlistScreen` joins ids against the live `properties`
  read, and `selectWishlistProperties()` **counts** ids that no longer resolve so a shrunken list is
  explained rather than silently served.
+ **`users/{userId}/savedLots/{lotId}`** — saved PARCELS (web Q87 L12, Android v1.11.4). Doc id **is** the lot id,
  `savedAt` an ISO string, self-access only; rule authored and deployed from the web repo. **Its own
  collection, never `wishlist`:** a lot id there would make both platforms say "a saved property is no
  longer listed". The heart is on `LotDetailCard` (map and flat plan); `WishlistScreen` lists saved lots
  with the same card (`onClose = null`). Web puts its heart on the Available Lots cards instead.
+ **`users/{userId}/chat_sessions/{sessionId}/messages`** — referenced in the rules, but no Android code
  reads or writes it; `ChatbotScreen` keeps history in-memory only. Likely written server-side by the
  mobile-agent backend, or aspirational — verify before assuming Android persists chat history here.

**Demo accounts:** the rules hardcode a self-bootstrap path for six fixed emails
(`demo+{owner,director,broker,accountant,marketing,client}@philview.local`) letting a signed-in user
with one of those exact emails create/update their own `users/{uid}` doc with the matching role. This
is intentional demo/QA scaffolding — do not "fix" it by removing the special-case.


## Site Plan & Lots (Malolos Heights Estate)

Two surfaces over one dataset, both live on `PropertiesScreen`. Neither reads status off the
drawing — both subscribe to `lots/` through `FirestoreRepository.listenLots()`.

- **Georeferenced plan** — `ui/screens/SitePlanMapLayers.kt`, a `GroundOverlay` plus tappable
  `Polygon`s drawn inside the Map tab's `GoogleMap`, over `res/drawable-nodpi/lot_plan_estate.png`.
- **Flat plan** — `SitePlanView`, SVG-style polygons over the whole drawing sheet, no Google Map
  involved. **It is no longer a tab.** It was the third tab beside List and Map until spec step 7
  merged the two; it is now what `PropertyMapView` renders when the map cannot draw.

**A lot is NOT a property.** `properties/` holds house *designs* with one point coordinate each;
the estate has many parcels, so a design can be built on many lots and selling one must never mark
a parcel sold. `LotStatus` is its own lower-cased union (`available | reserved | sold |
not-available`), separate from `Property.status`. **An unrecognised status maps to
`not-available`, never `available`** — the safe failure is refusing to offer a parcel, not
offering a sold one.

**Shapes are normalised 0..1 against the plan image and stored FLAT** (`[x1,y1,x2,y2,…]`), because
a Firestore array cannot contain another array. Normalised rather than pixels so re-rendering at a
different scale cannot invalidate a shape, and so both platforms consume the same documents.

**`util/LotPlanGeoref.kt` copies web's `src/lib/lotPlanGeoref.ts` number for number — it does not
re-derive them**, the `PasswordPolicy.kt` arrangement (no build-time link; the tests on each side
are the link). Re-deriving would put the estate in a different place on each platform. Two things
that look like details and are not:

- **Rotation is 0 and must stay 0.** Measured at ~0.1°. `GroundOverlay` takes a `bearing` on
  Android but only `LatLngBounds` on web, so a rotated plat would be renderable on one platform and
  not the other. If a re-survey ever shows real rotation, pre-rotate the PNG in web's
  `scripts/build-plan-overlay.js` and keep both platforms bounds-only.
- **`MapDefaults`' estate centre is correct** and is the same pair as web's
  `MALOLOS_HEIGHTS_CENTER`. A queued "re-centre it on both platforms" task was **cancelled** — it
  would have moved every Philview map off the estate. Do not reinstate it.

**`lot_plan_estate.png` is byte-identical to web's `public/lot-plan-estate.png`** and is built by
web's `scripts/build-plan-overlay.js`. It is cropped to the estate with the line work inverted to
white, because thin black lines are invisible over satellite imagery. Do not regenerate it here;
copy it from web.

**Nearby establishments** — `util/Amenities.kt`, PMDI's list geocoded **offline and committed**, a
copy of web's `src/lib/amenities.ts`. Six of PMDI's 31 rows are deliberately absent: a missing pin
beats a wrong one. Adding one back is a data edit in that file, not a code change.

**The Map tab's fallback, and the one place Android genuinely cannot match web.** Web's
`useJsApiLoader` reports a real `loadError`; **Maps Compose has no error callback at all** —
`onMapLoaded` fires on success and nothing fires on failure. So `PropertyMapView` falls back on
elapsed time (`MAP_LOAD_FALLBACK_MS`, 12s) rather than on a reported failure, and that is a weaker
test than web's. Three consequences worth keeping:

1. **The `GoogleMap` stays mounted under the fallback.** Replacing it would stop `onMapLoaded` ever
   firing and make the fallback permanent, turning a slow connection into an indistinguishable
   broken key.
2. **Every later child of that `Box` draws on top of the fallback** — this is not theoretical, it
   shipped the layer chips across the notice text and the property card over the lot card, caught
   on an emulator and not in review. Map chrome is gated on `showingPlanFallback`; anything new
   added to that `Box` needs the same gate.
3. **A cached map still loads offline**, so airplane mode alone does *not* exercise the fallback.
   Delete `cache/com.google.android.gms.maps.volley`, `cache/map_cache.canary` and
   `cache/cronet-cache--*` via `run-as` (leaving `databases/firestore.*` so parcels still resolve
   from cache) and then go offline.

**The Map tab is not gated on the property filter.** It carries the site plan, and estate land is
not the house-design list — a filter matching zero designs must not blank the parcels. Web's
`PropertiesPage` mirrors this.

**Map performance depends on resource identity and gesture ownership.** Remember the plan image
descriptor, overlay position, marker states/icons and keyed parcel geometry; static layers observe
zoom thresholds rather than every camera frame. Keep geometry/state/icon caches outside each status
filter's visibility branch, but remove/recreate its interactive SDK nodes: retaining an invisible
polygon failed hit-testing when restored in the real SDK test. Clear filtered-away selections too.
The native Google Map does not reliably consume Compose horizontal drags: `PropertiesScreen` reports
Map visibility so `PhilviewApp` disables app-wide tab swipes there. Verify both map drags and List-tab
swipes after changing this. The device regression loop is
`scripts/android-automation/map_interaction_benchmark.py`; history and measurements are in the journal.

## Unity Integration Rules
Unity source lives in `UnityFurnitureEditor/`; the generated Android export in
`UnityFurnitureEditor/Build/AndroidExport/unityLibrary/`, which the app includes directly.

If you change Unity Android integration behavior, update **both** the source/template files **and** the
generated export:

1. **Source/templates:** `Assets/Editor/UnityAndroidExport.cs`,
   `Assets/Plugins/Android/unity-editor-bridge.androidlib/src/main/AndroidManifest.xml`,
   `.../java/com/example/philview_mobile/unity/UnityFurniturePlayerActivity.java`,
   `Assets/Scripts/Bridge/UnityAndroidBridge.cs`
2. **Generated export:** `Build/AndroidExport/unityLibrary/src/main/AndroidManifest.xml`,
   `.../java/com/example/philview_mobile/unity/UnityFurniturePlayerActivity.java`,
   `.../src/main/res/...`, `.../unity-editor-bridge.androidlib/...`

**Do not patch generated files only.** If the fix matters after the next Unity export, the source
templates must be updated too.

### Important current Unity behavior
+ The embedded Unity activity uses `launchMode="singleTop"`, **not** `singleTask`.
+ Save/Close from Unity returns to the host activity via **activity result**, not by closing the app.
+ Unity opens **without a splash screen**.
+ The custom activity class is `com.example.philview_mobile.unity.UnityFurniturePlayerActivity`.

If a task affects Unity launch, return, splash, manifest or theme behavior, inspect the four
source/template files above plus `ui/unityeditor/UnityFurnitureEditorActivity.kt` first.

## Navigation / AR Return Flow
`MainActivity.createOpenArIntent(...)` routes back into AR from the Unity editor flow; `PhilviewApp`
consumes pending AR navigation and opens `AppRoute.ArViewer`; `ArViewerScreen` replays saved layouts.

If a task says "after save, go back to AR", "cancel should return to AR", or "keep app alive after
Unity", inspect: `MainActivity.kt`, `ui/navigation/PhilviewApp.kt`, `ui/navigation/AppRoutes.kt`,
`ui/screens/ArViewerScreen.kt`, `ui/unityeditor/UnityFurnitureEditorActivity.kt`.

## Native Fallback Editor
`ui/editor/` still exists. Use it only when the task explicitly targets the native editor, when the
Unity fallback flow is involved, or when asked for the old editor. **Do not casually patch the old
editor when the bug is in the Unity flow.**

## AI Image Search / Vision Model Workspace
`vision model/` (note the literal space — quote it in shell commands). A Python/Jupyter workspace,
git-tracked but entirely outside the Gradle build, that trains and serves the embedding model behind
`ImageSearchScreen`.

Pipeline: label a Kaggle housing dataset → train a ConvNeXt-Tiny embedder in
`notebooks/01_train_facade_embedder*.ipynb` (Miniconda env `philview-vision`) → export
`models/philview_facade_embedder.pkl` (the only artifact the Space loads) → serve from
`vision model/hf_space/` (`Dockerfile` + `app.py`) as a Hugging Face Space (`Mendonut/Philview_Vision`).
**The deployed Space never loads FAISS** and its `/embed` returns a raw embedding vector only; both
Android and web's `/api/image-search` run their own brute-force cosine scan against Firestore
`imageEmbedding` values — an accepted, unconsolidated duplication.
`vision model/scripts/embed_properties.py` and web's `scripts/seed-embeddings.js` are another such pair.

**Android no longer talks to the Space at all (v1.11.41, 2026-11-12):** the old
`philview_vision_api_url` / `philview_vision_shared_key` strings and the on-device scan are gone, and only
web holds a Space key. APKs before 63 called the Mendonut Space directly, retired with web #256.
**Out of scope for typical
Android/Unity tasks** — touch it only for image-search match quality, the embedding pipeline, or the
shared-secret gate.

## Seeding & Automation Scripts (`scripts/`)
Root-level `scripts/` is offline Node/Firebase-Admin and Python tooling, outside the Gradle build, run
by hand against **live production Firebase**. It is not the `vision model/` workspace.

+ `scripts/furniture-catalog/` — the Python pipeline turning raw GLBs into `furnitures` rows:
  `classify.py` (category + scope filtering) → `bbox.py` (bounds **with node transforms applied**) →
  `rescale.py` → `stage.py` (bakes, re-measures *after* baking, fails the row on mismatch). **Read its
  `README.md` before adding furniture** — lamp rules must precede table rules, size modifiers must not
  double-count, and a footprint cap catches odd proportions.
+ `scripts/seed_furniture_catalog.js` — uploads staged models to Storage and writes the Firestore docs.
  **Idempotent**: doc ids derive from the source filename. Signed URLs deliberately fall back to public
  URLs — v4 signing caps expiry at 7 days, so signing would seed links that rot in a week.
+ `scripts/reconcile_furniture_schema.js` — the one-off repair pass that brought all 217 docs to web's
  shape; kept as the worked example for any future bulk field correction.
+ `scripts/seed_property_models.js` — unrelated to furniture despite the name: uploads **property**
  models to Storage.
+ `scripts/android-automation/` — emulator/device driving helpers (see Live UI Automation).

Seeded furniture models live under Storage `furniture-models/` while web uploads to
`furnitures/{docId}/model.glb`. **They cannot collide and the split is deliberate**; a web edit does not
wipe seeded fields, because `saveFurnitureEdits` uses `updateDoc` with a named payload, not `setDoc`.

## Files and Directories to Avoid
Do not modify unless the task explicitly requires it: `.idea/`, `UnityFurnitureEditor/{Library,Logs,Temp,UserSettings}/`,
`perf_snapshots/`, `window_dump*.xml`, `unity_export*.log`, `unity-export*.log`, generated cache files,
transient Unity crash logs.

**Never glob or grep from the repo root.** `tmp/` is a gitignored scratch dir (**14 MB**, has held 80k+
files) — but it is **not the main reason**. `UnityFurnitureEditor/Build/AndroidExport/unityLibrary` is
**3.2 GB**, of which **2,397 files are tracked**, including a **355 MB `Il2CppOutputProject`** tree of
generated C++ — so it is in git-aware searches too. `app/build` adds **705 MB**. Excluding `tmp/` alone
does not make a root sweep safe; **scope searches to specific paths**.

**A consequence worth knowing: `du -sh .` at the repo root hangs past a two-minute tool timeout.** There
is ~4 GB to walk. Measure specific directories instead — the three above account for essentially all of it.

## Working Rules

### Before a change
1. **Verify the task's premise against real source before acting on it.** A Gap Register row is a
   snapshot of when it was written. Checking first has changed the work nine times. **A row records a
   symptom accurately and a remedy only provisionally — verify the *fix* too, not just the problem.** One
   row's prescription survived two sessions unchallenged and was simply wrong; sixty seconds of reading
   showed the proposed rule would have been *unsound*, and the real fix needed no rules deploy at all.
3. Read the relevant files, then summarize the current behavior back before editing.
4. List the exact files you will change. Keep scope tight — smallest correct layer.
5. **Ask the cross-platform question.** Firestore fields/collections, an API route contract, or a
   notification/appointment/quotation flow all affect the web repo. **Firestore rules are authored and
   deployed from the web repo only.**
6. **Before deferring anything to real hardware, read what the feature is actually gated on.** "Unity
   won't run on the emulator" does not mean everything near it needs a phone.

### While editing
+ If Unity Android integration changes, update source/template **and** generated export files together.
+ If AR replay changes, keep the layout JSON contract stable unless the task requires a schema change.
+ **Do not commit or push unless explicitly asked.**

### After a change — verify, then claim
Run the Validation Commands. **A green result is not automatically evidence** — this project's recurring
failure mode is a failure wearing a success costume:
+ **Read the test total from the JUnit XML, not the Gradle summary.** `testDebugUnitTest` prints no count
  when `UP-TO-DATE`, which reads exactly like a pass. Tally `app/build/test-results/testDebugUnitTest/*.xml`.
+ **Relaunch before believing a Firestore write.** The SDK applies writes to its local cache first, so
  the UI updates and *then* the server rejects it, silently. Check logcat for `PERMISSION_DENIED`.
+ **A compiling Compose pattern is not a working one.** `semantics(mergeDescendants = true)` compiled fine
  and silently did nothing. Verify UI changes with a live `uiautomator` dump or screenshot.
+ **A failed Unity export looks exactly like a successful one** — see Unity Re-Export.
+ **A rules deploy reports success regardless.** Verify the behavior, not the deploy output. Same for a
  push: verify by re-fetching.
+ **A sweep driven by a scope list produces a scope gap, and the gap is invisible from inside the sweep.**
  Two sweeps named 9 screens and 4; `PropertiesScreen` — the app's largest list — was on neither, so it
  still had both defects they existed to kill, and both rows read as "done". When a fix is "apply rule X
  everywhere", **enumerate the candidates from the codebase** (grep the pattern, list every file that
  could break the invariant) and work that list. **Recurred 2026-09-05 (B71):** the PR that made
  `PropertyDetailScreen` the tap target "everywhere" (PR #52) swept `PropertiesScreen` and the map tab
  but missed `DashboardScreen`'s own Featured Properties card, which kept opening AR directly — or,
  for a property with no AR model, **nothing at all**, since its `onClick` was `null` in that branch.
  Every property card renders from `PropertyCard`, but each screen still wires its own `onClick` —
  grep call sites, don't trust a commit message that says "everywhere." **Recurred again 2026-09-06
  (B77), third instance of the identical class:** `WishlistScreen`'s card and `ImageSearchScreen`'s
  `PropertySuggestionCard` were never swept into B71's "everywhere" either — one still went straight to
  AR (or nowhere, with no AR model), the other wasn't clickable at all. Three sweeps of one invariant,
  three different screens missed, each because the sweep worked a named list of files rather than the
  pattern itself. **List every `PropertyCard`/property-card-shaped composable in `ui/screens/` and
  check its own `onClick`, every time** — a screen not on this file's own list of "known" property
  surfaces is exactly where the next miss will be.
+ **A control that *works* is not a control that is *correct*, and a route walk cannot tell them apart.**
  Featured Properties' "View All" called `onNavigate("image-search")` since the initial commit — every
  sweep visited Image Search, found it working, and moved on. Check each control's destination **against
  its own label**, not merely that the destination loads.
+ State what you actually ran and what it returned. If a step was skipped, say so.

Then keep the docs in sync — they are split by purpose:
+ **`DEVELOPER_GUIDE.md`** — **only when Bench asks.** Not auto-updated. Change it only if something *durable*
  moved: architecture, a contract, a command, a config surface, or a rule a future session must not
  violate (→ Common Pitfalls).
+ **`docs/PROJECT_JOURNAL.md`** — the feature/fix entry: what was built, why, what broke, how it was
  verified. **Most changes belong here only.**
+ **`pv_test_matrix.md`** — if a route's behavior changed materially.
+ **The project notes** — the Gap Register row and today's daily note. That is where "what's open" actually
  lives; a fixed item still open in the register will be re-worked, and an observation parked only in a
  daily note is invisible.

## Validation Commands
```powershell
.\gradlew.bat :app:compileDebugKotlin "-Pkotlin.incremental=false"
.\gradlew.bat :app:testDebugUnitTest "-Pkotlin.incremental=false"
.\gradlew.bat :app:assembleDebug "-Pkotlin.incremental=false"
```

**CI runs the first two; `assembleDebug` is yours to run locally.**
`.github/workflows/android-ci.yml` runs `compileDebugKotlin` and `testDebugUnitTest` on every push to
`main` and every PR, and verifies the result by tallying the **JUnit XML** via
`.github/scripts/check_test_results.py` rather than trusting Gradle's summary. That script fails on any
failure, any error, **any skip**, and on an empty results directory — the workflow deletes the directory
first, so an `UP-TO-DATE` no-op cannot pass as green. Run it locally exactly as CI does:
`python .github/scripts/check_test_results.py`.

**`assembleDebug` is deliberately not on CI, and that is a property of the repo rather than an
oversight.** It schedules `:unityLibrary:BuildIl2CppTask` and `:app:stripDebugDebugSymbols`, which the
compile/test path does not (48 tasks with zero Unity-native tasks, versus 70 for assemble). Those need
Unity's bundled NDK at the **hardcoded Windows path** in `unityLibrary/build.gradle` and a gitignored
`local.properties` — neither exists on a Linux runner, and fixing it would mean changing the generated
Unity export, which a re-export silently reverts. **So a green CI does not mean the APK builds — run
`assembleDebug` on Windows before shipping anything.**

Other useful tasks: `:app:lintDebug` (Android's default lint; no ktlint/detekt config exists),
`:app:installDebug`, and a single test class
via `--tests "com.example.philview_mobile.util.ChatSanitizerTest"`.

**The AGP `connectedDebugAndroidTest` installer uninstalls both the app and test APK afterwards**
(`uninstall_after_test: true` in `utp.0.log`), deleting the emulator's local data and login. To preserve
a session, build `:app:assembleDebugAndroidTest`, `adb install -r` both APKs manually, and use
`adb shell am instrument -w -r -e class <test-class>
com.example.philview_mobile.test/androidx.test.runner.AndroidJUnitRunner`. Do not assume a test task
preserves data just because its install phase used an update.

> [!warning] **Two Windows traps that produce garbage rather than errors.**
> **(1)** Invoking `gradlew.bat` from Git Bash fails (`...is not recognized as an internal or external
> command`) because this repo's path contains parentheses. **Use PowerShell for any `gradlew.bat` call.**
> **(2) Never read-modify-write a UTF-8 file through PowerShell on this machine.** PowerShell 5.1's
> `Get-Content`/`Set-Content` read UTF-8 as **ANSI**, so every em-dash and peso sign comes back as
> `â€”`-style mojibake, and `-Encoding utf8` then adds a BOM on top. This corrupted four files silently,
> with no error. Use the Edit/Write tools, or Python with an explicit encoding.

## Releases
**A request to "release/ship/version this repo" means a new GitHub Release with a new APK attached.**
Read the actual tags and `app/build.gradle.kts` for the current version rather than a historical list.
The original releases attached debug APKs; current releases use `:app:assembleRelease` with real signing.

+ **Release signing is configured in `app/build.gradle.kts`** (`signingConfigs.release` and
  `buildTypes.release.signingConfig`), with `philview.release.*` read from gitignored
  `local.properties`. Never print those values or commit the keystore. A missing signing configuration
  must fail rather than silently use the debug certificate. Debug builds still use the debug key.
  **Each certificate used for device testing or distribution must be registered for both Google Maps
  and Firebase Google sign-in**; a compiling/installing APK does not prove either service accepts its
  signer. Re-check the map and sign-in after any signing change.
+ **`packageDebug UP-TO-DATE` does not mean the APK on disk matches HEAD, and this has bitten more than
  once.** Gradle compares file mtimes, which are not provenance — one APK was dated 10 minutes *before*
  the source commit it was supposed to contain. **Check the APK's timestamp against the source commit,
  then delete it and force a genuine repackage.**
+ **Prove the artifact three ways before publishing, none of them a command's own success message:**
  extract `assets/bin/Data/Managed/Metadata/global-metadata.dat` from *inside* the APK and hash it
  against the export committed at HEAD (proves the Unity half is current); run `apksigner verify`; and
  read the suite count from the JUnit XML, forced. **Then re-fetch the published release** and check the
  asset's byte size and `state=uploaded` — a draft or truncated upload looks like a successful publish
  from this side.
+ **~2 IL2CPP nodes in the build log is correct when no Unity source changed.** The "hundreds of nodes"
  expectation under Unity Re-Export applies only to a run that actually re-exported.
+ **Replacing a published release in place (moving its tag to a new commit) is a different action from
  cutting a new version — only do it when asked for by name.** `v1.2.0` was replaced this way twice: tag
  force-moved, APK swapped via `gh release upload --clobber`, notes rewritten to disclose the replacement.
  **Moving a tag needs a force-push, so stop and ask rather than route around it** (`gh release edit --target` does not actually move an existing tag). Default to cutting a
  new version (an ordinary, non-force tag push) unless an in-place replacement is explicitly requested.

## Debugging Entry Points
This app used to have **zero** `android.util.Log` calls. Four tags exist now, each added because a
failure was silent in the field:

```powershell
adb -s <serial> logcat -s PhilviewAr        # AR model download/instantiation (ArViewerScreen)
adb -s <serial> logcat -s PhilviewEditor    # layout save/load, Unity-return decode/save failures, catalog pre-cache tally
adb -s <serial> logcat -s PhilviewProfile   # profile mirror/backfill writes
adb -s <serial> logcat -s PhilviewPush      # FCM token registration and delivery
adb -s <serial> logcat -s Unity             # everything inside the Unity editor
```

+ **"Why is this account not getting pushes?" is answered by the order of two `PhilviewPush` lines.** A
  fresh install logs `new token before sign-in; recorded on next sign-in`, then — only after signing in —
  `token recorded for this account`. **That second line is also the proof the rules deploy landed**:
  without the `users/{uid}/fcmTokens` rule it reads `could not record token: … PERMISSION_DENIED`. If
  neither appears, registration never ran; if only the first does, the account is unreachable by push.
  `notifications permitted` / `notifications declined` records the `POST_NOTIFICATIONS` outcome;
  `push arrived but notifications are not permitted; dropped` is what lands on a device that declined.
+ **The Unity editor's camera framing is measurable, not a matter of opinion.** `ResetCamera()` logs
  `aspect=`, `topViewSize=`, **`topCoverage=`**, `orbitDistance=` and `farClip=` on every reset;
  `topCoverage`'s first number must exceed the model's X size, or the editable surface does not fit on
  screen. Work the arithmetic from these figures *before* spending a ~10-minute export.
+ **"Is Unity streaming furniture models or reading them off disk?" is one log line.**
  `cacheUnityCatalogAssets()` prints `unity furniture catalog: cached=N servedRemote=M of T` on every
  launch. Anything other than `servedRemote=0` means models are fetched at placement time. **The measured
  baseline: 217 models, 15.9 MB total, ~75 KB average.** That figure replaced a ~395 MB estimate
  extrapolated from a 9-file sample taken *mid-operation* — **do not re-derive it from a partial launch**;
  sample the finished state (`adb shell run-as com.example.philview_mobile ls cache/unity_furniture_models | wc -l`).
+ **Whether the widened tap slop is earning its keep is a log line, not an opinion.** A tap that survives
  *only* because the threshold widens while a placement is armed logs
  `recovered a drifted tap drift=… base=… armed=…` under the `Unity` tag. If it never appears in the
  field, the density-derived base slop was the whole fix. Decide the 2.5× multiplier's future from that
  number.
+ **Cache-hit vs cache-miss is the switch for AR model bugs.** A cached model never races and always
  works; clearing the cache reproduces load failures on demand:
  `adb -s <serial> shell run-as com.example.philview_mobile rm -rf cache/ar_models`. (Clearing
  `files/property_layouts` is what proved the Firestore half of layout save works.)
  **The second half of that rule, learned the expensive way: a cached model can be from a build or an
  upload you are not testing.** A fixed model can look unfixed and a broken one can look fine, purely by
  cache age — three sessions chased a placement bug that was a week-old model on the handset. **Clear the
  cache *before* grading any model change**, or you are grading the wrong bytes.
+ **The AR cache's own vocabulary tells staleness from a real load failure**, and one line is correct
  behaviour that reads exactly like a bug. Under `PhilviewAr`:
  - `fetch: cached model has no validator, refetching once` — the **self-heal**. Every entry cached before
    the revalidation fix is in this state, so a first launch after any model change re-downloads. **This
    is expected, not a regression.**
  - `fetch: cache hit, still current (304)` on the *next* launch — the proof the mechanism works, and the
    one line to look for when asking "did revalidation actually happen?"
  - `fetch: cached model is STALE, re-downloading` — a genuine re-upload being caught.
  - `fetch: server sent no ETag …; will refetch next launch` — that entry can never settle into a 304; a
    server-side observation, not a client bug.
+ **Two AR instruments exist because guessing at them cost real sessions — reach for them before reading
  source.** `touch: blocked by lock` / `tap: re-anchored` / `tap: no plane hit, model not moved` split
  hypotheses that need *different* fixes (a bypassed guard here versus ARCore refining the anchor's own
  pose), which is why one tap answers what four source-level candidates could not. And
  `replay: variant='…' toRender=N unresolved=M total=T`, with its companion warning naming the ids the
  model actually has, separates *"the layout had nothing for this view"* from *"the models loaded and you
  cannot see them"* — a distinction no screenshot can make.
+ **When a failure is silent and something concurrent exists, a perfect on-disk result does not prove the
  operation you are looking at succeeded.** One bug was misdiagnosed for a day exactly this way — the
  *winning* of two concurrent runs had left a byte-perfect file behind.
+ If you add logging to a new subsystem, follow the convention: one `Philview*` tag, every failure path
  names its own reason, and **never log a URL whole** (see Common Pitfalls).

## Existing Tests & QA Reference
Unit tests (`app/src/test/`) are **all pure JVM, no Firebase mocking anywhere**. **Read the count from the
JUnit XML, not the Gradle summary** — `testDebugUnitTest` prints no total when `UP-TO-DATE`, which silently
looks like a pass. *(A hardcoded count is deliberately not kept here: it went stale three audits running.
Run `python .github/scripts/check_test_results.py` after a forced run instead.)*

Several suites are **tripwires** — they exist to fail if a future change breaks an invariant — and several
were **control-proved** (the fix deliberately regressed to confirm exactly the intended tests fail and no
others). The non-obvious things they pin:
+ `ArReplayTest` — only rotation Y and a **uniform** scale are read from a placement, so it fails if any
  editor starts writing tilt or non-uniform scale. Its rotation-pivot cases pin the correction by its
  **observable consequence**, not its arithmetic: a quarter turn swaps the axes, a half turn negates, a full
  turn returns the model to where it started, and a centred model never moves however far it is rotated.
+ `TransactionsTest` — collection-over-legacy precedence, the loading rule, and that totals follow the same
  source as the rows. **This is the real verification** — live Firestore holds zero transactions, so the
  populated path has never rendered.
+ `FurnitureCatalogReaderTest` — **both** collections are read before anything is returned; either failing
  never discards the other's items; an empty catalog is not an error; undated entries sort last, not dropped.
+ `UnityAvailabilityTest` — a present Activity class with a missing native library is `UNSUPPORTED_ABI`, not
  `MODULE_MISSING`, and a missing class outranks a missing library (telling someone their *device* is
  unsupported when the *build* is the problem sends them to buy a phone).
+ `ModelCacheRevalidationTest` — an entry with **no stored validator refetches once** (the self-heal for
  installs already holding a stale model), and a request that **never completed keeps the cached file** so
  offline AR still renders.
+ `AppointmentsTest` — an unparseable date is never "past"; a missing time is end of day; a **cancellation
  is never presented as the customer's last appointment** even when it is the most recent.
+ `ProfilePhotoTest` — the `coerceAtLeast(1)` floor: a panorama's short edge rounds to zero and
  `Bitmap.createScaledBitmap` throws on a zero dimension.
+ `PropertyEditorSpecParsingTest` — an HTML error page served as a spec is a parse failure, and **only real
  failures count as a silent substitution**; a property with no spec is the intended path and must not log.
+ `PropertyDetailsTest` — `sanitizePropertyFeatures()` drops a spec-shaped entry even when it **agrees**
  with the structured field, not only when it conflicts; also pins the regex fix for `"2 Car Garage"`
  (the original `carports?|parking` alternation didn't reach a bare `garages?` after `Car`), caught by
  this suite before the mirrored web test ever ran.
+ `PasswordPolicyTest` — the exact message strings **and the order the checks run in**.
+ `GlbValidationTest`, `ModelCacheKeyTest`, `PropertyArTest`, `QuotationsTest`, `ActivitySummaryTest`,
  `WishlistTest`, `PropertyLayoutSyncTest`, `PropertyEditorFallbackModelTest`, `PlacementValidatorTest`,
  `ImageSearchMatchingTest`, `TrustedUrlsTest`, `ChatSanitizerTest`, `InteriorSummaryTest`,
  `FormattersTest` — ordinary coverage of rules stated elsewhere in this file.
+ `ExampleUnitTest` — Android Studio scaffold leftover, not real coverage.

Instrumented tests (`app/src/androidTest/`): `AuthScreenValidationTest` plus the scaffold's
`ExampleInstrumentedTest`.

**Testability note:** logic worth unit-testing lives in `util/` and `data/editor/`, not in the screens.
`PropertyLayoutSyncTest` is the model to copy — it exists because a `LayoutStore` seam was introduced
specifically so the decision logic could be tested with fakes. Screens are verified on-device.

+ **`pv_test_matrix.md`** (repo root) — the manual/semi-automated smoke + regression matrix keyed to
  `AppRoute` routes, with priority (P0–P3) and automatable/manual flags. Check it before writing new tests
  or doing a manual QA pass; update it when a route's behavior changes materially.
+ **`pv_qa_test_plan.md`** and **`security_best_practices_report.md`** — point-in-time snapshots tied to an
  old build, **not living docs**; their fixes are already live in code. Historical reference only.

## Live UI Automation (no physical device needed)
`scripts/android-automation/android_helpers.py` wraps `adb`/`uiautomator` into a find-element → tap →
type → screenshot loop (`pip install -r scripts/android-automation/requirements.txt` once first):

```python
import android_helpers as a
a.launch_app("com.example.philview_mobile")
tree = a.dump_ui()                                    # uiautomator dump, parsed
field = a.find(tree, cls="android.widget.EditText", index=0)
a.tap_bounds(field); a.type_text("demo+client@philview.local")
a.screenshot("check.png")                             # then Read the PNG to verify visually
```

**System font scale is a QA axis** — `adb shell settings put system font_scale <n>`. It reproduced a real
defect on its first run. `1.3` is the common real-world setting; `2.0` is where fixed-width labels break.
**Read the current value first (`adb shell settings get system font_scale`) and restore *that*, not
`1.0`** — it is system-wide, survives reinstalls, and Bench's phone runs **`0.92`**. `1.0` is correct only
for the emulator. Known residual at `2.0`, recorded and not fixed: a notification title wraps hard and the
bottom-nav labels run together, both still readable.

**The axis is Compose-only — it does not reach the Unity editor, and this is measured rather than
assumed.** At `2.0` versus `0.92`, a pixel diff of the editor's top bar, floating cluster, selection pill
and drawer header came back **exactly 0 changed pixels in all four regions**; Unity scales its own canvas
from `referenceResolution`/`controlScale`. What *does* bite inside the editor is the layout-width family
(`CreateLabel`/`minWidth`, `CreateButton`'s unset `preferredWidth`), provoked by **long labels**.

**Emulator:** AVD `philview_ar_api30` — API 30 `google_apis_playstore` x86_64, 1080x2400 @420dpi, written
by hand (no `avdmanager`/Java needed; recipe in the project notes' `Philview Device and QA Lessons`). Boot with
`emulator -avd philview_ar_api30 -gpu host -camera-back none -feature GLESDynamicVersion,-Vulkan -no-snapshot`.
**Every flag is load-bearing:** without GLES 3.x the app aborts at launch (`EGL_BAD_CONFIG`); with guest
Vulkan, Unity's shutdown SIGSEGVs inside the emulator's own Vulkan driver (`libvulkan_enc.so`); with the fake
back camera, ARCore's VIO thread aborts and takes the app with it. `adb install -r -g` pre-grants permissions.
If system images are missing, bootstrap `cmdline-tools` from
`https://dl.google.com/android/repository/commandlinetools-win-*_latest.zip` — **get the current URL by
grepping `https://developer.android.com/studio` for `commandlinetools-win`, not by guessing a build number**
— then `sdkmanager` the image (it needs `JAVA_HOME` = Android Studio's `jbr`).

**Phone vs emulator.** The manifest marks camera/AR optional, so the emulator *launches* AR/camera screens
fine. Use it for everything with no hardware dependency — appointments, balance, notifications, properties,
FAQ, Philip chat actions, quotations, document requests — **and, since 2026-09-25, the Unity editor:**
+ **The Unity editor runs on the emulator through an emulator-only x86_64 export.** The shipped export is
  ARM-only, so on x86_64 `resolveUnityAvailability()` reports `UNSUPPORTED_ABI` and offers the fallback
  editor (a gate that still matters for real x86_64 devices: before it existed the launch downloaded the
  whole catalogue and died on Unity's own *"Failed to load 'libmain.so'"* dialog). Run
  `ExportUnityLibraryForEmulator` (see Unity Re-Export), then build with **`-PphilviewUnityEmulator`**, which
  points `:unityLibrary` at the gitignored `Build/AndroidExportEmulator/` and names the result
  `philview-emulator-debug.apk` / versionName `…-emulator`. **Never publish that APK** — its editor cannot
  open on a phone. Default builds are unaffected, and building either variant deletes the other's APK from
  `app/build/outputs/apk/debug/`. Placement works there, and so does B82's `rawMinY` logging.
+ **AR rendering still needs the phone.** Measured 2026-09-25: API 34 images number the cameras `1`/`10` and
  ARCore demands camera `0` (*"No default camera 0 found"*); API 30/33 images fix that. But the emulator's
  virtual-scene camera (`-camera-back environment`, formerly `virtualscene`) on emulator 36.6/37.1 stamps
  every frame with **one frozen timestamp**, so cameraserver drops them all and ARCore never sees an image;
  the pre-rework build 34.2.2 crashes on this machine's NVIDIA driver. Not a configuration problem — don't
  re-derive it.

Image-search *match accuracy* is also better judged on the phone.

**Don't over-generalise those two limits.** "Unity won't run" and "ARCore won't start a session" do *not*
mean everything reachable from `ArViewerScreen` needs a phone — that inference was made once and was
wrong. The AR overlay UI renders normally even when the session fails, and anything gated on a *saved
layout* rather than on Unity can be driven on the emulator by seeding the local layout cache. **Read the
actual gating condition before deferring to hardware.**

**Real device (Bench's phone)** — Redmi Note 12 Pro+ 5G (`rubypro`, Android 14/API 34, `arm64-v8a`,
1080x2400). The traps that cost an hour if you don't know them:
+ `adb` is **not on `PATH`** — `%LOCALAPPDATA%\Android\Sdk\platform-tools\adb.exe`; prepend it per call.
+ **Address it by mDNS serial, never `ip:port`** —
  `adb -s adb-fahe99ljwoibgqd6-8bKTBN._adb-tls-connect._tcp <cmd>`. The serial survives adbd restarts and
  reboots; the IP port changes on every toggle.
+ Emulator and phone are often both attached, so **every command needs an explicit `-s`**.
+ MIUI blocks simulated input unless **Developer options → USB debugging (Security settings)** is on.
  Without it `input tap`/`keyevent` fail with `SecurityException: … INJECT_EVENTS` while screenshots,
  `uiautomator dump` and logcat keep working — the device looks healthy and only input is dead.
+ **Two Windows traps producing garbage rather than errors:** `adb exec-out screencap -p > file.png`
  corrupts the PNG in PowerShell (use `adb shell screencap -p /sdcard/x.png` then `adb pull`); and `run-as`
  cannot read or write `/sdcard`, silently yielding **0-byte** files (pipe base64 into the private dir).

**Full device technique lives in the team's "Philview Device and QA Lessons" note — read it before any on-device session.** It holds the two-ports pairing trap, the
`uiautomator` quirks that produce confident wrong answers (single-quoted attributes, re-dumping inside
scrolling containers, the `SwipeableChatFab` two-stage tap), how to seed layout state and recover property
doc IDs, and the checks that separate a real pass from a failure wearing a success costume.

## Unity Re-Export
If a task changes Unity source, export templates, or Android plugin files under
`UnityFurnitureEditor/Assets/`, regenerate the export.

**Compile first — it is ~2 minutes against an export's ~17.** The same invocation *without*
`-executeMethod` compiles every script and fails on a syntax or type error exactly as a real export
would. Name its log `unity_export_compile.log` (`.gitignore` covers `unity_export*.log`).

```powershell
& 'C:\Program Files\Unity\Hub\Editor\2022.3.62f3\Editor\Unity.exe' `
  -batchmode -quit `
  -projectPath 'C:\Users\user\Desktop\Prototype3\Philview-Mobile(scaffold)\UnityFurnitureEditor' `
  -logFile 'C:\Users\user\Desktop\Prototype3\Philview-Mobile(scaffold)\unity_export_compile.log'
```

Then export, adding `-executeMethod PhilView.UnityFurnitureEditor.Editor.UnityAndroidExport.ExportUnityLibrary`.

**For the emulator**, use `-executeMethod PhilView.UnityFurnitureEditor.Editor.UnityAndroidExport.ExportUnityLibraryForEmulator`
instead: x86_64 only, into the gitignored `Build/AndroidExportEmulator/` (~430 MB), with the project's
ARM architectures restored afterwards. It never touches the committed export; consume it with
`-PphilviewUnityEmulator` (see *Phone vs emulator*). Warm, it took 76 s.

**Verify the export actually ran — a failed export looks exactly like a successful one.** Unity once had
no active licence, exited **1**, and the wrapping PowerShell command still reported success because
`$LASTEXITCODE` reflected the last statement, not Unity. The build then "succeeded" against the *stale*
export and the changes silently weren't in the APK. Checks:
+ `Select-String` the `-logFile` for `error CS`, `No valid Unity Editor license`, `BuildFailed`; a good run
  ends with `Exiting batchmode successfully now!`.
+ Confirm a string you just added appears in the regenerated
  `unityLibrary/src/main/assets/bin/Data/Managed/Metadata/global-metadata.dat` (IL2CPP interns string
  literals there), and that its timestamp is from this run.
+ **`Unity.exe` keeps running after PowerShell returns**, so a background invocation reports "completed"
  early — wait on the process (`(Get-Process Unity).WaitForExit(...)`) before checking anything.
+ A real rebuild shows hundreds of IL2CPP nodes in the later Gradle run
  (`Build succeeded with 451 successful nodes`); an unchanged export shows ~2.
+ **If the licence lapses, only Bench can reactivate it in Unity Hub** — it cannot be done from here.

After export: verify the generated manifest/activity/theme files still carry the intended behavior, then
rebuild `:app:assembleDebug`.

## GitHub Remote
+ Repo: `https://github.com/Mendii123/PhilViewMobile.git` · default branch `main` · push access confirmed.
+ **`git worktree` does not work in this repo** — both attempts hit the Windows `MAX_PATH` limit against
  the committed `Il2CppOutputProject` tree. It is a static filesystem limit, not a transient failure;
  don't re-attempt. Ask Bench for consent to work directly on `main` instead.
+ **Retarget a stacked PR BEFORE deleting the branch under it**, or GitHub auto-closes it.

## Known False Positives / IDE Quirks
+ **"Cannot resolve symbol 'UnityPlayerActivity'"** — an Android Studio indexing issue, **not** a compile
  error. The build succeeds. Fix: File → Sync Project with Gradle Files (or Invalidate Caches/Restart).
  **Do not change any code.** Root cause: Studio does not always index `unity-classes.jar` from
  `unityLibrary/libs/`.

## Common Pitfalls
Each is a rule a past session learned the hard way. The reasoning, evidence and diagnostic history
behind any of them is in `docs/PROJECT_JOURNAL.md`.

### Unity integration
+ Fixing only `unityLibrary` generated files and forgetting the Unity source/template files.
+ Patching the old native editor when the active bug is in the Unity editor.
+ Breaking the activity-result return flow by reintroducing `singleTask`.
+ Reintroducing Unity splash/theme resources through regeneration.
+ Changing JSON contracts without checking both Android and Unity model classes.
+ Assuming Firebase is accessed from Unity; the Android host prepares and passes session data.
+ **Leaving a bare `return` on any exit of a Unity input handler.** In an editor driven by tapping, a
  rejection that says nothing is indistinguishable from a dead app — people tap harder, not differently.
  `TryPlaceSelectedCatalogItem` has **three reporting exits**, each with its own `ShowStatus` *and* a
  `Debug.Log`, so which branch fired is answerable from logcat without another ~17-minute export. **Two
  sub-rules:** split merged causes when their remedies differ (*"Choose a floor"* vs *"That furniture is
  no longer in the catalog"* were one `if`), and **clear the stale state you just rejected on**, or every
  later tap repeats the rejection.
+ **Hardcoding a raw-pixel input threshold, or collapsing `TapSlopPixels` back into a `const`.** Once the
  finger drifts past it the pointer is reclassified as a drag, so `Ended`'s `!primaryPointerMoved` guard
  skips `HandleTap` and **none of the three reporting exits above is reached** — the gesture falls through
  to `OrbitCamera`, an orbit that small is imperceptible, and the tap does nothing, says nothing and logs
  nothing. **The rule that outlives the constant: when an instrumented path goes *totally* silent, suspect
  the guard above the instruments, not the instruments.** It also killed three hypotheses that varied
  *state* (property, filter, Quick Tour) when the real variable is **how the finger lands**. It now derives
  from `Screen.dpi` at Android's own **8 dp** (`ViewConfiguration.getScaledTouchSlop()`, ~22 px on `rubypro`) and **widens 2.5× while a catalog item
  is armed** — safe structurally, not optimistically: **`Began` only calls `BeginDrag` when *nothing* is
  selected**, so with a placement armed the drift path can only reach the camera.
+ **Calling `ShowStatus` from `UpdateDrag`** or anything per-frame without a throttle — the toast rewrites
  itself for as long as the finger pushes against the wall. The blocked-drag message is gated at **1.8s**.
+ **Making placement or duplicate *refuse* because the spot is occupied.** Both search outward
  (`TryFindFreeLocalSpot`) and **deliberately never refuse**: an overlap is visible and one drag from being
  fixed, while a check that blocks a legal spot leaves the customer with no way forward. **Furniture
  legitimately overlaps** (a chair under a table, a lamp on a nightstand), so "occupied" is a hint. The box
  tested comes from the **catalog footprint** because the model has not loaded yet — an estimate must not be
  authoritative. **The trap that made this live:** duplicate offset the clone by `MoveStepMeters` (0.15 m)
  while a `Couch Large` is over 2 m wide, so the copy landed *inside* the original for nearly every item.
  **Offset from the source's own measured bounds, never from a movement constant.**
+ **Reporting *placed where you asked*, *nudged aside* and *placed overlapping* with the same message** —
  the success-side twin of the bare-`return` rule. Each outcome gets its own severity and wording.
+ **Re-introducing a fixed upper clamp into `ResetCamera()`'s framing maths, or "simplifying" the
  `halfX / aspect` term out.** `orthographicSize` is a half-**height**, so a horizontal requirement is only
  comparable after dividing by aspect; without it every model is under-framed on a portrait phone. Bounds
  are **lower-only** on purpose, and far plane and top-down height are **derived** rather than constant
  because removing the clamps let `orbitDistance` exceed both.

### Unity UI (uGUI layout traps — each shipped a visible defect)
+ **Setting `childControlHeight = false` on any `VerticalLayoutGroup` here.** The group positions rows by
  actual rect height while a `ContentSizeFitter` sizes the container from `preferredHeight`; they disagree
  and the rows collapse onto each other. The catalog is immune by construction now (a `GridLayoutGroup`
  sets each child's rect size directly). **Two sites set the flag today** (`BuildConfirmOverlay`,
  `CreateScrollableList`) — **re-grep for the flag rather than trusting a line number.** And **a
  source-inferred layout defect here is a hypothesis, not a finding**: the confirm-overlay site is
  identical in shape and renders correctly on device. Verify on hardware before a ~10-minute export.
+ **Making the Quick Tour `hintOverlayRoot` active at construction in `BuildGestureHint`.** It must be born
  inactive and shown once, gated on `PlayerPrefs` key `philview.editor.gestureHintSeen`; active, it blocked
  Save/Cancel on every launch and swallowed real taps. **Emptying `ShowGestureHint()` does not fix it** —
  that was tried. **The `?` button's `ReopenGestureHint` looks like it breaks the gate and does not:** it
  ignores the flag on purpose (the flag stops the tour appearing *uninvited*; a `?` tap is an invitation)
  and deliberately does not clear it. Don't "align" the two paths.
+ **Drawing a drag-target marker behind the same guard that decides whether the move is *legal*.** The
  placement ghost's job is to appear when the target is illegal, so behind `TryRaycastActiveFloor` it was
  invisible both ways — hidden under the item on success, never drawn on failure. It needs
  `TryRaycastFloorPlaneUnconstrained`, the only floor raycast that skips the legality check. Hide it
  **unconditionally** on every drag exit, or a drag ending over a blocked spot leaves a red slab behind.
+ **Resizing a status chip by setting only `LayoutElement.preferredWidth`.** In a bar running
  `childControlWidth = false` the `ContentSizeFitter` resolves a pass late and the text visibly overflows
  its neighbour meanwhile — also write `rectTransform.sizeDelta` and call
  `LayoutRebuilder.MarkLayoutForRebuild`. `SetChipText`/`CreateChipLabel` have had **no callers** since the
  redesign, so treat them as the worked example; the rule still binds any new chip.
+ **Generating a UI sprite at runtime with a `pixelsPerUnit` ≠ `Canvas.referencePixelsPerUnit` (100).**
  `Image` divides a 9-sliced sprite's border by `sprite.pixelsPerUnit / referencePixelsPerUnit`, so a
  sprite built at **1 PPU** multiplies every 24px corner by 100, Unity shrinks the slice to fit, and the
  panel renders as a smooth **ellipse**. It compiles, it draws, and **no source review catches it** — only
  the device screenshot did. `GetRoundedSprite`/`GetCircleSprite` pass `100f`.
+ **Letting a `CreateLabel` title share a `childControlWidth` row without pinning `LayoutElement.minWidth`**
  — a bare `Text` reports `minWidth` 0, absorbs all shrinkage, and loses its last glyph ("Catalog" →
  "Catalo").
+ **Turning off `childForceExpandWidth` on a button row without giving the buttons a width.**
  `CreateButton` sets `preferredWidth` **only when passed a non-zero width**, unset reports `-1`, and a
  `Button`/`Image` contributes no layout width — so the buttons size to nothing and *vanish*. Measure from
  the label and floor it with `minWidth`, so the worst case is "narrow", not "invisible".
+ **Sizing an overlay panel against the canvas reference width (1080) or a flat constant instead of
  `Screen.safeArea`** — a wide cutout makes usable width narrower than the canvas, so the panel runs under
  the cutout and the rounded corners. `BuildStatusToast` clamped correctly the whole time the confirm panel
  was a flat `720×360`: **the file disagreed with itself.** Copy the toast, not its neighbours.

### Persistence & failure reporting
+ **Taking `.first()` on a `Flow` that wraps `addSnapshotListener`.** The listener **serves the local cache
  before the server answers**, so `.first()` returns stale data *and* cancels the flow — `awaitClose`
  removes the listener, the server snapshot never arrives, and nothing on that path refreshes the cache.
  It is self-perpetuating; that is why the Unity editor showed **one** furniture item against a 217-item
  collection for three consecutive launches. A caller that reads one value and leaves wants a one-shot
  `get()` (`Source.DEFAULT` — server first, cache only when unreachable, the exact inverse). **Do not
  instead make the shared listener wait for the server:** `ArViewerScreen` and `PropertyEditorViewModel`
  are long-lived and are right to be cache-first.
+ **Letting one collection's failure discard another's results in a multi-collection read.**
  `observeFurnitureCatalog` emitted `data = emptyList()` *alongside* its error, throwing away a good
  217-item result because the legacy collection failed. **Report the error *and* return what you got.**
  *(The furniture catalog stopped being a multi-collection read at Q60, 2026-09-15 — but the rule is
  not retired with it. It is the same principle as the entry below, and the surviving half of it,
  "a failure is never collapsed into an empty result", is still what `FurnitureCatalogReader` and
  its tests pin with one source.)*
+ **Collapsing a failure into a "nothing found" return value.** A `LayoutStore` that resumes `null` (or
  `Unit`) on error recreates the layout-persistence bugs exactly — implementations must throw; only
  `PropertyLayoutSync` decides what a failure means. **The same collapse had a third home in
  `PropertyEditorSpecDataSource`:** `load()` returned `null` for a failed fetch, a failed parse *and* a spec
  with no floors, and `resolvePropertyModel` did `explicit ?: toFallbackPropertyModel()` — so a broken
  `editorSpecUrl` silently became a **different, generated building**, indistinguishable from a property
  that never had a spec. It returns a named `PropertyEditorSpecOutcome` now, and only the three real
  failures log; `NOT_CONFIGURED` is the intended path and stays quiet, or the log stops being worth reading.
+ **Gating a native-code feature on whether its Kotlin/Java class loads.** `abiFilters` filter the `.so`,
  never the classes, so `Class.forName` succeeds on every ABI and answers a different question than the one
  asked. The consequence: this app *already had* a written fallback for "Unity unavailable", and the gate
  could not see the only failure that occurs, so the recovery path was unreachable in the exact case it was
  written for. Check for the **file that goes missing** (`libmain.so` in `nativeLibraryDir`), not an ABI
  name — a device with ARM translation can report a non-ARM primary ABI and still run the library. And
  **fail open**: a false "unavailable" refuses the editor to real customers, a false "available" only
  restores the prior behaviour.
+ **"Simplifying" `submitInteriorForReview()` back to a fire-and-forget `add()`** — it returns `Task<Void>`
  deliberately so callers can detect write failures.
+ **Awaiting a fire-and-forget `POST /api/notify-role` inside the coroutine that dismisses a dialog** — a
  slow network hangs the dialog for up to ~60s after the Firestore write already succeeded.
+ **Relaxing the `notifications` `create` rule back to `if isSignedIn()`** — that let any signed-in user
  forge a notification into anyone's inbox. New notifications go through `POST /api/notify-role`, which
  authenticates the caller and constrains the target; add a case there.
+ **Trusting a Firestore write because the UI updated.** The SDK applies writes to its **local cache
  first**, so a row can disappear (or appear) and *then* be rejected by the server, silently. **Relaunch
  before believing it**, and check `logcat` for `Write failed … PERMISSION_DENIED`.
+ **Discarding the `Task` or completion callback a write returns** — the *client* half of the bug above.
  A sweep of `FirestoreRepository` call sites was **not exhaustive, and each remaining gap was found by a
  different grep than the one before**: two `authUser.updateProfile(...)` calls in `ProfileScreen` (the
  sweep grepped for the repository, not for discarded `Task`s), then `ensureUserProfile(profile)` in
  `PhilviewApp` dropping its `onComplete` while its twin in `AuthScreen` handled it. **Write the check as
  "does anything observe this result?", never "is this a `FirestoreRepository` call?"**
+ **Turning one of those reported failures into a user-facing banner without checking where it runs.** Two
  independent cases reached the same answer — **log, don't surface** — because Firestore had already
  succeeded, the user could not act on it, and the surface was gone or absent anyway: one dialog closes two
  lines later, the other runs on every cold start behind an auth gate rendering only a spinner,
  `AuthScreen` or `MainApp`.
+ **Deleting a Unity activity-result file before checking whether it decoded, or leaving the
  activity-result `else` branch silent.** `decodeUnityResult()` deleted the file **unconditionally**,
  including on a decode failure, so the one payload that would explain a bad return was gone first — and the
  silent `else` made a lost edit look exactly like a clean cancel. **Log the payload's *shape*, never its
  contents** (a returned layout can carry signed model URLs), *before* the delete, and give that branch a
  real customer-facing message.
+ **Logging a silent fallback per item inside a loop over the furniture catalog.** `cacheModelUri` falls
  back to the remote URL when caching fails; at 217 entries that is 217 lines of noise in exactly the
  situation you most need to read the log. `cacheUnityCatalogAssets` passes `quiet = true` and reports **one
  aggregate count**; the property-model buckets hold a handful each, so they keep the per-item line.
  **Neither logs the URL** — it can carry a signed credential in its query string.
+ **Reporting a failed layout save with only a `Toast`.** It vanishes while the screen still says "Waiting
  for Unity furniture editor…", and a *local* save failure reached the customer as a raw `localizedMessage`
  while a cloud failure got careful wording — the **less** recoverable failure had the **worse** message.
  `reportSaveFailure()` sets a persistent error state and words both kinds the same.
+ **Letting `cacheUnityPropertyAssets()` pass a floor's `editorModelUri` through unchanged when caching
  it failed, on the theory that Unity can try streaming it itself (B73).** Unity's own download attempt
  then fails ~1s later with **no retry, no timeout, no message** — the editor sits on a blank scene
  forever, which is what a customer reports as "takes forever to load." `cacheModelUri` returning the
  URL unchanged is already the "download genuinely failed" signal `cacheUnityCatalogAssets` logs by; a
  **required** floor model (`editorModelUri`, unlike the optional `contextModelUri`) now makes
  `cacheUnityPropertyAssets()` return `null` on that signal, and `initialize()` surfaces a customer-facing
  error **before** the 217-item catalog cache runs and before Unity is ever launched — the same "check
  before the expensive/irreversible step" shape as A4's Unity-availability gate. The failure was isolated
  to a mock/seed property's stale GCS-signed URL when found, but the missing failure path was real for
  any property whose model becomes unreachable.

### Push notifications
+ **Switching the server to a `notification` payload, or adding one alongside the data.** **Data-only is
  the contract on purpose**: a `notification` payload is drawn by the system *only* while backgrounded and
  is silently swallowed in the foreground, so data-only plus `onMessageReceived` is the one shape that
  behaves identically foreground, backgrounded or closed. The handler's fallback to `message.notification`
  is a courtesy for a hand-sent test, not the contract.
+ **Registering the token from `onNewToken` alone.** **It fires when the *token* changes, not when the
  *account* does**, so on a device whose token was issued long ago, signing in records nothing and that
  account is never reachable by push. `registerFcmToken()` also runs from a `LaunchedEffect(user?.id)` in
  `PhilviewApp`.
+ **Giving the status-bar icon any colour** — **Android tints the whole shape**, so a colour logo renders as
  a solid blob. `ic_stat_philview` is a flat white silhouette deliberately.
+ **Calling `notify()` without checking `POST_NOTIFICATIONS`.** From Android 13 a customer who declined gets
  a `SecurityException`, not a no-op. The permission is requested **after sign-in**, where the prompt has
  visible context.
+ **Treating a declined permission, or a failed push, as something to surface.** Both are **log-only**: the
  in-app `notifications` document is the record, the push is only the interruption, and the bell and
  Notifications screen work either way. The server likewise treats a send failure as non-fatal.
+ **Force-stopping the app to test a push** — Android will not wake a force-stopped app via FCM, so this
  produces a *false failure*. Background it (Home) instead. Testing against a web deployment that predates
  the push code also fails correctly and proves nothing.

### AR model loading (`ArViewerScreen`)
+ **Passing a *fixed* centring offset to `alignModelToPlane` once a rotation is in play, or applying the
  rotated offset in only one of its two branches.** The function centres the model by moving the *node*, and
  **the node's origin is the rotation pivot** — so a fixed offset makes the building travel in an **arc
  around the anchor** instead of spinning where it stands, further from the customer's chosen spot with
  every tap. `resolveRotatedPlaneOffset()` rotates the offset with the model, and **both** the
  measured-bounds and fallback-bounds branches must call it, or models on one path swing while others spin.
+ **Writing the AR viewing rotation into `PropertyLayoutDocument`** — it is **view state, not layout**, and
  `ArReplayTest`'s tripwires pin that only rotation Y and a uniform scale are read *from a placement*. It
  stays in the composable, per the third `rememberSaveable` carve-out.
+ **Guarding the placement lock on the `hitTestAR` branch alone, or returning `false` from `onTouchEvent`
  while locked. Both were the first version and both were wrong**, and the reason is in the library:
  `SceneView.onTouchEvent` runs
  `if (onTouchEvent?.invoke(...) != true && hitResult?.node?.onTouchEvent(...) != true) { gestureDetector…; cameraGestureDetector… }`,
  so anything short of `true` hands the event to the **node's own** touch handling — and `Node.onMove` walks
  **up the parent chain** until it finds something position-editable, which is the `AnchorNode` the model
  hangs from. Guarding only the re-anchor branch blocked the *tap* and left the *drag* wide open. **The lock
  must consume the whole gesture stream — `return true` — and from `ACTION_DOWN`**, because letting DOWN
  through starts the drag before the first MOVE arrives. **That is not a general input freeze:** rotation,
  view mode, size and the lock toggle are **Compose overlay controls drawn above the scene** handling their
  own touches, so they stay live; only scene-gesture input is frozen. **The lesson is broader than AR:
  `isEditable` defaulting to `false` on the node you are looking at does not mean dragging is off, because
  the gesture is delegated to its ancestors.** And the **label** changes with the state, not just the tint.
+ **Deriving the temp download path from the URL instead of `File.createTempFile(...)`.** The load
  `LaunchedEffect` fires **twice** on entry; a shared temp name means run 2 unlinks run 1's in-flight
  download and the failure is silent. Do not "simplify" it back.
+ **Removing `pruneStaleDownloads()`** — unique temp names mean abandoned downloads are no longer swept by
  the next attempt, so without it the fix leaks up-to-100MB files.
+ **Catching `CancellationException` in the general `catch (ex: Exception)`** — rethrow it *first*, or normal
  recomposition stamps `"The coroutine scope left the composition"` over an already-loaded model.
+ **Logging a model URL whole** — some are **signed** `storage.googleapis.com` URLs whose credential lives
  in the query string. Always go through `redactUrl()`.
+ **Applying `ModelBinaryCache`'s GLB check uniformly across its three entry points.** `loadText` caches the
  editor's JSON spec, so a GLB check there rejects every valid spec. `requireGlb` is per-entry-point on
  purpose: `loadByteBuffer` and `loadCachedFileUri` pass `true`, `loadText` passes `false`.
+ **Keying a model cache on the URL and nothing else, or "unifying" the two invalidation strategies because
  they look like duplication. They differ on purpose and the reason is cost.** A URL hash cannot see a
  re-upload to the *same* URL, so stale bytes are served forever. Not theoretical: a re-upload of all 22
  property models left a device rendering week-old entries, **a production fix could not reach anyone who
  had already opened the property**, and the only recovery was clearing app data.
  - **`ArViewerScreen` revalidates with a conditional `HEAD`** (`util/ModelCacheRevalidation.kt`) — an AR
    session loads one property model plus a handful of items. **Two load-bearing rules:** an entry with **no
    stored validator is refetched exactly once**, which lets already-broken installs self-heal rather than
    only protecting future uploads; and a request that **never completed keeps the cached file**, because
    offline is the common case in AR and failing closed turns a working session into a blank screen.
    Staleness is the lesser failure.
  - **`ModelBinaryCache` keys on a version token instead** (`util/ModelCacheKey.kt`) — its Unity pre-cache
    walks **217** models, so the same `HEAD` would add 217 round trips before the editor opens. The token is
    the catalog row's `updatedAt` **falling back to `createdAt`**, which `mergeFurnitureCatalog` already
    reads to sort by, so it costs **no network at all**. (The fallback is load-bearing: without it every row
    lacking `updatedAt` keys to the same empty token — a constant, not a version.) Its blind spot is
    deliberate: replacing bytes without touching the Firestore row is invisible to it, safe only while every
    writer (`seed_furniture_catalog.js`, web's `saveFurnitureEdits`) writes `updatedAt`. **A path that
    uploads a model without touching the row needs the AR-style revalidation.**
  - **A version in the key requires pruning** — each version writes a new file, so without
    `isSupersededCacheEntry` the directory grows by a whole catalog (~16 MB) per re-seed. Trading a staleness
    bug for a disk leak is not an improvement.
+ **Validating a download only after fetching, and not on cache hit.** Nothing else evicts
  `ModelBinaryCache`'s directory, so one bad response (an HTML error page served with HTTP 200) is permanent
  until someone clears the app's cache. Both caches re-check on hit and delete-then-refetch. The rules live
  in `util/GlbValidation.kt` — **one copy, shared**.

### Compose
+ **Passing a `SnapshotStateList` as a `remember(...)` or `LaunchedEffect(...)` key.** Its object reference
  never changes on `.clear()`/`.addAll()`, so a `remember` cache silently goes stale after the first
  Firestore update and a `LaunchedEffect` **never restarts at all**. `PropertiesScreen`'s
  `filteredProperties` is an unwrapped `val` on purpose; where a key is genuinely needed, key on `.size`.
  **The `ArViewerScreen` instance inverted its own fix, which is the part to remember: the dead effect was
  masking a bad fallback.** Its auto-selection had never once run, and switching it on as written would have
  made the *direct* path silently show a **different property** when the requested one was missing from the
  catalog — replacing today's honest "AR is not available for this property." **When you revive dead code,
  re-read what it will now do rather than assuming its original intent still holds.**
  **Verify a hit before filing it:** `PropertiesScreen`'s `remember(properties)` matches this verbatim and is
  a **false positive** — that `properties` is a shadowing `List<Property>` parameter receiving a fresh
  instance each recomposition, so it compares structurally and is correct.
+ **Letting a retry-on-recompose effect consume its own gating state unconditionally (B76).**
  `AppointmentsScreen`'s prefill effect is keyed `LaunchedEffect(prefill, properties.size)` specifically
  so it can re-fire once the properties listener's first snapshot lands — but it called
  `onPrefillConsumed()` **unconditionally** on every run, and that callback nulls the `prefill` object
  the effect is keyed on. So the first run, landing on an empty `properties` list, consumed the prefill
  before the catalog ever loaded, and the retry the key exists to allow could never fire.
  **Concrete failure:** Philip's voice-booking auto-fill (`submit_appointment`) resolves against an
  empty catalog on a freshly-composed screen, fails its property-query match, and silently writes a
  **confirmed appointment with `propertyId = "n/a"`** — no error, wrong data, persisted server-side.
  **Fix:** mirror `PropertiesScreen.kt`'s own guard for the identical race — `return` **without**
  calling the consume callback when the prefill needs data (`properties`) that isn't loaded yet.
  Any effect keyed to retry on new data must not clear the thing that gates whether it still needs to.
+ **Sharing one `errorMessage` slot between a screen's listeners and a dialog's own validation/write
  errors (B78).** `AppointmentsScreen` read one `errorMessage` from both its screen-level
  `ListErrorBanner` and its booking dialog's inline error text. **The leak runs both ways:** a dialog
  validation message ("Please select a date for the appointment.") left behind by tapping Cancel (which
  only sets `showDialog = false`) became a permanent, false `ListErrorBanner` over the appointments
  list; conversely a listener's `PERMISSION_DENIED` would render *inside* the booking form as if the
  form itself had been rejected. `DocumentRequestsScreen` already had the correct shape — a
  screen-level `errorMessage` plus a dialog-local `dialogError` declared *inside* the dialog's own
  `if (showDialog) { ... }` block, so it resets for free every time the dialog reopens, no explicit
  clear needed. **Any dialog that validates its own input, or can fail its own write, needs its own
  error slot — never the screen's.**
+ **Removing the `isSubmitting` guard on `AppointmentsScreen`'s Submit, or adding a new Firestore-writing
  dialog without one.** `createAppointment()` is an `.add()` — a new auto-ID document every call — and a
  dialog that only closes in `addOnSuccessListener` stays open for the whole *server* round trip, so each
  extra tap writes another identical record. **The disabled state alone is not enough; the label must change
  too**, because a button that looks inert is what provokes the repeat tap.
+ **Guarding a write-in-flight dialog's buttons but not its `onDismissRequest`.** With
  `enabled = !isSubmitting` on Cancel but a bare `onDismissRequest = { showDialog = false }`, the back
  gesture and a scrim tap remain unguarded routes to the same false belief — the dialog closes, the write
  lands anyway, and the customer thinks they cancelled a request that was created. **Guard all three exits
  together.** **This shipped three times**, and the third is instructive: one sweep fixed the two dialogs it
  had been told about, and a later find caught `ProfileScreen`'s Edit Profile dialog — **100 lines below a
  Change Password dialog in the same file that already guarded all three correctly.** **A second consequence
  people miss:** an error assigned from the async callback lands in a dialog that no longer exists, so a
  *failed* write is displayed to nobody. **And check the guard's polarity on device** — an inverted guard
  disables Cancel *and* `onDismissRequest` together and traps the customer. Not every dialog is an instance:
  `ArViewerScreen`'s submit closes *before* the write starts.
+ **Reaching a bottom-nav tab destination with a plain `navController.navigate()`.** Every tab navigation
  goes through the single `navigateToTab` in `PhilviewApp`; only genuine detail destinations (image search,
  profile, AR) get a plain push. A plain push leaves a *duplicate* of a tab above the start destination, and
  the next tab tap's `popUpTo(startDestination) { saveState = true }` **saves** that popped entry while
  `restoreState = true` **restores** it on the way back — so Home lands straight back on the pushed screen
  and the system back gesture becomes the only way out. **The customer-facing shape is the point: they were
  *stuck*, not merely somewhere wrong. Either mechanism alone is fine**, which is exactly why this hid. The
  block was hand-rolled **five times** before the sixth diverged, so it is one definition now; the Dashboard
  asks `bottomNavItems.any { it.route == route }` rather than naming a screen. **Route-walking cannot find
  this shape** — the defect lives in a *combination* of two navigations and no single screen is wrong on
  inspection. Sweep it as the invariant **"from anywhere, can the customer still reach Home?"**
  **Corollary: navigate with `AppRoute` constants, never route literals** — that push-vs-tab decision is
  *string equality*, so a drifted literal silently takes the plain-push branch with nothing failing at
  compile time.
+ **Routing a runtime-decided destination correctly and stopping there — the stranding has a SECOND FACE,
  and correct routing does not fix it.** With routing corrected, an *appointment* notification landed on
  Appointments properly — and **Home then went back to Notifications**. From `[Dashboard, Notifications]`,
  `navigateToTab`'s own `popUpTo(startDestination) { saveState = true }` **saves the popped detail entry**,
  and the next Home tap's `restoreState = true` faithfully restores it. So a tab navigation *arriving from a
  detail screen* must **pop to the start destination without `saveState` first** — what `navigateToRoute`
  does before delegating. **The two helpers are not interchangeable:** `navigateToTab` for a destination
  written at the call site, `navigateToRoute` for one decided at **runtime** (a generic `onNavigate(route)`,
  or `resolveNotificationRoute(notification.type)`). The Dashboard's own `bottomNavItems` check without the
  pre-pop is correct, not a third copy: it *is* the start destination, so the pop is a no-op. **The lesson
  is about verification, not navigation — the first fix compiled, routed correctly, and was still broken;
  only driving it on a device caught it.**
+ **Concluding that a value "goes stale" inside a `composable {}` content lambda. There is no such problem
  in this codebase and the claim was briefly written here as fact — it was wrong.** While the navigation bug
  was live the Appointments back arrow never appeared; the plain `Boolean` parameter looked like the culprit
  and switching it to `MutableState` "fixed" it. It did not — **the navigation was restoring a
  previously-saved entry, so the composition on screen was never the one the value had been written for.**
  Controlled afterwards, the plain `Boolean` works. **The transferable rule is about diagnosis, not Compose:
  a fix that works is not a diagnosis that is right.** Two suspects were changed at once, and only a control
  run separated them.
+ **Relying on `semantics(mergeDescendants = true)` to label a multi-child clickable region** — observed not
  to work here (the node keeps an empty `content-desc`). Use
  `clearAndSetSemantics { contentDescription = … }`; reserve plain `IconButton` for true single-icon buttons.
+ **Putting dynamic text next to a fixed-width badge/icon in an `Arrangement.SpaceBetween` `Row` without
  `Modifier.weight(1f)` on the text.** The text is measured first against the full width, consumes all of
  it, and the trailing element silently gets zero space — it does not clip or wrap, it *disappears*. Shipped
  three times; the **Compose twin of the `CreateLabel`/`minWidth` uGUI pitfall**. Latent by nature — demo
  data is short enough to fit. **A sweep already fixed the 6 genuine risks and checked the rows left
  unweighted** (each holds two short fixed items), so don't redo that audit; just weight any *new* row.
+ **Pinning a text label to a fixed `.width(...)`** — at `font_scale 2.0` "Delete" wrapped to
  **"Dele / te"**, invisible at the default scale. Size from content plus a `heightIn(min = 48.dp)` target.
+ **Giving a list `fillMaxSize()` when something is hoisted above it.** Moving `ListErrorBanner` out of a
  `LazyColumn` only works if the list also drops to `weight(1f)`/`fillMaxWidth()`, and getting that wrong
  **compiles clean and renders a zero-height list** — the purest form of "a compiling Compose pattern is not
  a working one". Both conversions were measured (`uiautomator` node heights) rather than trusted.
+ **Hoisting a screen's error banner *inside* a tab/mode `when`.** While `PropertiesScreen`'s banner sat
  inside the branch, a failed read on the map tab had nowhere to surface at all. It belongs above the branch.
+ **Rendering one piece of state in *two* components that are each correct alone.** `ImageSearchScreen` drew
  **two** "Uploading image…" bars because `SearchStatusBanner` and `SearchProgressCard` both read
  `searchStage` and each carried a `LinearProgressIndicator`. Neither was wrong on inspection — **the defect
  exists only in the pair, so per-component review cannot see it.** **Fix it by deleting the capability, not
  by disabling it:** the banner's `isLoading` parameter *and* its bar were removed rather than left
  always-false, so two bars are impossible **by construction**. **Which half to cut is structural, not
  taste:** the banner's arm was safe to drop because `isSearching` is only set after `searchImage != null`,
  precisely the branch that renders the card. Establish that before deleting either half.
+ **Adding a state that *gates an action* without giving it to every widget that tells the customer they may
  take that action** — the pair-defect above with the opposite remedy: there you delete a duplicated
  capability, here you **wire the state through**. Locked, `ArViewerScreen` said *"Locked. Tapping the floor
  won't move the property…"* in the Controls panel and *"Tap another surface to reposition."* in
  `PropertyArInfoCard` **~200 px below**, because the card was gated on `isPlaced` alone. Its text had been
  right for every build before the lock existed, so **neither widget is wrong alone** — which is why correct,
  untouched unit tests and per-component review both missed it, and why it took a device. **The sweep that
  finds these is "grep every string that instructs the customer about the action the new state gates", not a
  walk of the screen you edited.**
+ **Giving a `DropdownField` an option list narrower than the value domain its `selectedId` can hold.** It
  resolves with `options.firstOrNull { it.id == selectedId } ?: options.firstOrNull()`, so a value the list
  does not contain **displays the first option** while the form still holds the other — it does not blank,
  warn, clamp or fail. That is how a chatbot prefill of *"8pm"* set `time = "20:00"` while a six-slot picker
  showed *"9:00 AM"*. The rule binds wherever `selectedId` can be set from anywhere but the picker itself —
  a chatbot prefill, a `rememberSaveable` restore, a Firestore value: **either cover the whole domain or
  clamp the state into the list.** Today's usages are safe by closure, not luck
  (`normalizeAppointmentType()` clamps to five types, `departmentForType()` maps those onto three roles) —
  check that closure still holds before narrowing any option list.
+ **Copying `DropdownField`'s read-only `Modifier.menuAnchor()` (no-arg) and top-level `DropdownMenu`
  onto a genuinely *editable* `ExposedDropdownMenuBox`.** Both are correct for `DropdownField`'s fixed,
  tap-to-pick lists (Appointment Type, Role, AM/PM), which never need real text input — and both are
  silently wrong once the field is meant to accept typed characters: the no-arg anchor never grants the
  `OutlinedTextField` IME focus, and a plain `DropdownMenu` fights that anchor for it once focus is
  contested, so keystrokes reach neither the field's visible text nor the filter query. It **compiles,
  the menu opens on tap, and typing silently does nothing** — caught only by watching a real device
  accept a keystroke, not by review or by `uiautomator`'s accessibility dump (which does not reliably see
  into the popup once a software keyboard is also up). `SearchablePropertyField` (Appointments' searchable
  property picker) needs `menuAnchor(MenuAnchorType.PrimaryEditable, enabled = true)` plus the box-scoped
  `ExposedDropdownMenu`, not `DropdownMenu`. Any future type-to-filter field copied from `DropdownField`
  needs the same two swaps, not just the one that happens to compile.

### Lists that must agree, with nothing enforcing it
+ **Adding a notification type without updating all three enumerations:** the tab filters in
  `NotificationsScreen`, `notificationTypeColor()` in `util/StatusColors.kt`, and
  `resolveNotificationRoute()`. Two of six types once coloured and filtered correctly while routing to
  nothing, so the card looked tappable and wasn't. `general` returns `null` on purpose. **This shape is
  invisible to per-screen QA by construction** — nothing fails until you tabulate the lists side by side.
  **A fourth thing to keep in step: `notificationTabs`' ORDER is load-bearing** — `filteredNotifications`
  selects by tab **index** (`2 -> appointment`, `3 -> payment`), so the pairing is positional and nothing
  checks it. Reorder or insert a tab and every label keeps rendering while the filters swap places.
+ **Adding a password check at a call site instead of in `util/PasswordPolicy.kt`.** Every Android flow that
  *sets* a password goes through `validatePasswordStrength()` — signup (`AuthScreen`) and change
  (`ProfileScreen`). There were once **four** different answers across the two platforms, and Android
  signup's was *none at all*, so the strict web rule was reachable-around by installing the app. Two further
  rules: **the guard is signup-only — never gate sign-in on password strength**, or every pre-existing
  account is locked out; and **the symbol test must stay `!it.isLetterOrDigit()`**, matching web's
  `/[^A-Za-z0-9]/` (a punctuation list would reject passwords web accepts). The two user-facing message
  strings are duplicated verbatim in web's `passwordPolicy.ts` with **no build-time link** — the tests on
  both sides are the link.
+ **Hand-writing the "can this property open the 3D editor?" condition instead of calling
  `Property.hasEditorEntry()`.** There were once **three** answers across three sites, and one —
  `ArViewerScreen`'s pre-session "Open 3D Editor" button — checked `selectedProperty != null` and nothing
  else, so it stayed enabled for properties the editor cannot open while "Start Property AR" beside it was
  correctly gated. The in-session site is a no-op today and calls the shared gate anyway — that is what stops
  the next one drifting.
+ **Editing `CHAT_SUGGESTIONS` in `ChatbotScreen.kt` without editing web's `src/lib/chatSuggestions.ts`.**
  The five starter chips are duplicated verbatim with **no build-time link**. Two non-obvious rules: every
  chip must map onto a **real** action in `CLIENT_ACTIONS` (`/api/mobile-agent`), because a chip promising
  something Philip cannot do teaches the customer on their first tap that the assistant is unreliable; and
  **no chip may be side-effectful** — `cancel_appointment`, `escalate_inquiry` and `reschedule_appointment`
  are real actions and all deliberately absent, because a starter chip is what someone taps while still
  working out what the thing does, the worst moment to put a cancellation one tap away. **The asymmetry is
  the trap:** web enforces this with `FORBIDDEN_SUGGESTION_VERBS` plus a test that *fails* on
  `cancel`/`escalate`/`reschedule`/`delete`/`submit`. **Android has no such test**, so an Android-only edit
  adding *"Cancel my appointment"* is green on CI and reaches customers. Treat web's test as the control for
  both lists and change them in one pass.
+ **Editing `util/PropertyDetails.kt`'s `SPEC_ENTRY_PATTERNS` without editing web's mirrored
  `propertyDetails.ts`.** Same regex shapes, same order, **no build-time link** — the
  `PasswordPolicy.kt`/`passwordPolicy.ts` arrangement again, and the 20 tests split across both
  platforms (`PropertyDetailsTest.kt` + `propertyDetails.test.ts`) are the only thing keeping them in
  step. The pattern set exists because an accountant's free-text `features` CSV has no link to the
  structured `bedrooms`/`bathrooms`/`parking`/area fields beside it on the same web form, so nothing
  stops "2 Bedrooms" landing in `features` while `bedrooms` says 3 (B71) — and this filter, not the
  source data, is what stops the detail screen showing both numbers at once.
+ **Changing `MAX_PROFILE_PHOTO_BYTES` in `util/ProfilePhoto.kt` alone.** The same cap is written **three
  times** with no build-time link — here, web's `src/lib/uploadLimits.ts`, and web's `storage.rules`. **The
  rules copy is the actual control**; the Kotlin one exists so the customer gets a sentence instead of a
  rejection, and so a phone photo is not pushed at full size over mobile data. Web's suite parses
  `storage.rules` and asserts its caps match the TypeScript constants — **that assertion is the link, and it
  is on the web side only**, so an Android-only edit drifts silently. Related: `ProfileScreen` **decodes and
  re-encodes** the image rather than checking a MIME type and forwarding the original, which makes "this is a
  JPEG" true by construction and sets the `image/jpeg` the live rule demands; `putFile(uri)` only *guessed*
  it from the resolver.
+ **Merging `showBottomNavRoutes` and `showChatFabRoutes` in `PhilviewApp`** because they currently hold
  almost the same routes. They answer different questions ("is this a tab?" vs "should Ask Philip be
  reachable here?") and were one `Set` once — which is how taking Profile off the tab bar silently took the
  chat FAB with it. Keep them separate even when they agree.

### Design system
+ **Passing an explicit `contentColor` to `StatusBadge` "to make it white".** It **derives** its foreground
  from the background's luminance on purpose — hard-coded white put a gold "Pending" badge near 1.7:1 and a
  grey "Sold" badge near 1.1:1 (white on `#D9D9D9`, effectively invisible). Deriving fixes all eight call
  sites at once; an explicit caller colour still wins, so only pass one deliberately.
+ **Leaving a Material 3 color role unset in `Theme.kt`, or reaching for a raw brand `Color`/`dp` where a
  token exists** — the exact regressions the design rebuild fixed.
+ **Assuming gold is a text colour.** In the light scheme the brand gold is `secondaryContainer` (a fill);
  `secondary` is dark enough to be legible as a foreground.
+ **Giving a translucent surface a non-zero elevation.** An elevated `Card` draws its shadow behind the
  container, so a translucent one shows the whole shadow *through* itself and an intended pale tint renders
  as a grey slab. `PhilviewCard` derives elevation from `backgroundColor.alpha`, so this is only reachable by
  hand-rolling a `Card` (as `BalanceScreen`'s `SummaryStatCard` did). **Light mode only** — against a dark background the shadow is invisible, which is
  how it survived a dark-mode pass.
+ **Fixing a shared component and assuming the app is fixed.** The `appBar`/`onAppBar` fix reached
  `PhilviewTopBar` but not the **three screens that hand-roll their own `TopAppBar`** (Properties,
  Appointments, Balance), so those stayed pale blue in dark mode for two days. **When you fix a component,
  grep for the screens that bypass it.**

### Deliberate decisions that look like bugs
+ **A `listenXxx` whose `onError` writes an error slot its `onUpdate` never clears. All 22 of them, across
  12 screens, are false positives** — the grep is trivial to write, the hits look damning, and "fixing" them
  adds dead code to twelve screens. **A Firestore snapshot listener is torn down when `onError` fires and
  never delivers again** (verified against Firebase's own docs), and transient network loss does not call
  `onError` at all — the SDK serves cache and keeps the stream alive. So `onUpdate` *cannot* run again, a
  clear-on-update is unreachable, and the banner is right to persist: the data really is stale until the
  screen is re-entered.
  **The line that separates the real defect from these: whether the state can resolve *and be observed to*.**
  A permission callback fires again on the next request, so it must clear what it set (that was the stale
  *"Camera permission denied"* banner over a live viewfinder); a dead listener never fires again, so it must
  not pretend it will. `ArViewerScreen`'s permission launcher looks like ImageSearch's defect and is also
  fine — its grant branch calls `tryStartAr()`, which opens with `sessionError = null`.
  **Counting note, because this number has drifted three times now:** enumerate by **`listenXxx` call**,
  not raw `onError` hits — the raw grep also catches comments naming `onError = {}` and `ChatbotScreen`'s
  `rescheduleAppointment` callback, which is not a listener. **`ActivityScreen`'s three `xxxFailed` flags are
  genuinely not instances** (its `onUpdate` clears them), and `DashboardScreen`'s badge listener writes
  `unreadNotifications = 0`, which is a *count*, not an error slot. **19 → 22 across 12 screens (C33's
  property-detail work, 2026-09-04):** `PropertyDetailScreen` is a brand-new screen contributing two
  instances (its `properties` and `wishlist` listeners both write `errorMessage` in `onError` with no
  clearing site anywhere in the file — its `isLoading` flag is correctly toggled both ways, but that is
  a *different* slot from the error message, and clearing one does not clear the other); `DashboardScreen`
  gained a seventh listener (`wishlist`, backing the featured-card hearts) that writes into the same
  shared `errorMessage` the other six already use. Same reasoning applies to all three: a torn-down
  listener never fires again, so the omission is not reachable.
+ **The conditional clear in `ImageSearchScreen`'s permission callback** — it looks like a missing
  `errorMessage = null`. That slot has **11 writers**, and per the bullet above a listener error in it is
  *terminal and still true*, so an unconditional clear would hide a real failure behind a granted camera. It
  clears only its own message, compared against `CAMERA_PERMISSION_DENIED_MESSAGE`. **Do not inline that
  constant back to a literal on either side** — the two would drift, the comparison would silently stop
  matching, and the stale banner returns with nothing failing at compile time.
+ **The Philip chat carrying no per-message time**, when every other messaging UI has one. It had one and it
  was **unfixable rather than merely wrong**: the value was `LocalTime.now()` stamped on the **viewing**
  device as the bubble was appended, so it described whoever was looking rather than the message. Two people
  reading one exchange saw different times, an overseas customer saw their own clock against a Philippine
  business, and because chat history is in-memory only every reopen re-stamped the conversation. **No
  timezone work repairs that** — the client never captured a send-time, so any value shown would be invented.
  Removed as a **capability** (label, value, formatter, model field) rather than hidden, so it cannot return
  by someone re-rendering a field still being populated. **Two things that are not this and must stay:**
  `appState.timestamp` in the `/api/mobile-agent` payload (epoch millis, timezone-independent, a
  cross-platform contract), and web's own per-message `timestamp` — web **never renders** it, it persists it.
+ **The two time parsers in `AppointmentsScreen`.** `normalizeTimeValue()` is deliberately lenient and gates
  only the chatbot's auto-submit path, where input is freeform ("8pm", "14:00"); `parseStrictTimeInput()` is
  deliberately strict and gates the manual Submit, requiring `h:mm` with hour 1–12 and minute 00–59 and
  taking the meridiem from the AM/PM selector, never the typed text. **Unifying them makes the typed field
  guess at an ambiguous hour** — the lenient parser would read a bare "8" as already-24-hour — which is the
  one thing a typed field must refuse, for the same reason `date.isBlank()` blocks rather than assuming
  today. `time` stays the single canonical `"HH:mm"`; `timeInputText`/`isTimePm` are UI-only and re-derived
  **from** `time` via `to12HourTimeInput()` wherever it is set programmatically.
+ **"Fixing" the raw `error.localizedMessage` text `ListErrorBanner` passes through.** Raw error text is the
  unmodified convention across 9+ sibling screens. Changing the wording should be a deliberate codebase-wide
  sweep, not a drive-by inside an unrelated fix.
+ **The absence of a confirmation on deleting a notification**, while cancelling an appointment and
  responding to a quotation both confirm. Those two bind the customer to something they cannot undo, whereas
  a row-level tidy-up costs nothing real — and confirming everything trains people to dismiss dialogs unread,
  weakening the two prompts that matter. Any *new* irreversible, consequential action should use
  `ConfirmActionDialog`; not every irreversible one should.
+ **The unconditional `return true` at the end of the Unity editor's `editableArea` polygon check.** It reads
  like a disabled guard and is not: the polygon is **advisory**, and placement is still restricted by
  `EditableBounds` and the blocked areas checked above it. Flipping it to `return false` is the change to
  *not* make on inspection alone — **the risk is asymmetric.** Today's failure is placement being too
  permissive, which the customer can see and undo; making a polygon authoritative when the metadata is "too
  small or out of sync with the visible floor mesh" refuses valid spots with no way around it, which they
  cannot. It is **instrumented instead** — every disagreement counted and the rate logged under the `Unity`
  tag, throttled to 3s because it sits in the per-frame drag path. **Decide it from that number:** one drag
  produced 136 disagreements, so do not make it authoritative on this data.
+ **Clearing the undo stack when the customer switches floors** — **correct**, because the entries reference
  placements on the floor being left. The defect was that it happened in silence; the fix was to say so, and
  only when something was actually lost, so a fresh editor stays quiet.
+ **`BuildWholePreviewContext()` having no caller**, so `wholePreviewModelUri` arrives in the session payload
  and is ignored. It is a written, working implementation of a real feature (the rest of the building drawn
  as context around the floor being edited) and was **kept rather than deleted**; switching it on is a Unity
  change plus a fresh caching decision, and should be checked against the camera-framing maths first. **What
  was *not* harmless was the Android side:** it pre-downloaded that model on every editor launch — **54 MB
  across 7 files**, more than three times the entire furniture catalog — for a function nothing called. That
  download is gone. **The rule that generalises: a field in the session payload is not evidence anything
  consumes it.**
+ **The Unity editor's blank-`activeFloorId` check duplicating the Android host's refusal to launch on an
  empty `floors` list.** Both are wanted: the host's gate is primary and makes the Unity branch unreachable
  through normal use, but with no floor resolved `Update()` early-returns every frame, so orbit, pan, pinch
  and tap-to-place all go dead **while Save and Cancel keep working** — an editor that looks alive and
  ignores every gesture. It `ReturnError`s instead. Don't delete either because the other exists.
+ **Removing the six hardcoded `demo+*@philview.local` self-bootstrap emails** from the Firestore rules —
  intentional demo/QA scaffolding.
+ **Consolidating the per-screen `HttpURLConnection` calls** into a shared network layer.
+ **Tidying away the orphaned comment block in `FirestoreRepository.kt`** (grep `listenInquiriesByEmail` —
  the anchor drifts) — the one sitting where a function used to be, with no code attached. It marks that
  function's grave and is load-bearing: without it the next person re-adds an email-keyed inquiry query,
  which is **the actual pitfall here**. That query is not a weaker version of the right fix, it is an unsound
  one: `clientEmail` arrives as **unvalidated request-body input on a public endpoint** (`/api/contact` takes
  no `Authorization` header at all), so it never encoded ownership. Matching `request.auth.token.email`
  instead would not repair it either, because **password accounts here are not email-verified** (of 46 Auth
  accounts only the 8 Google sign-ins are), so anyone could register an unused address and read that person's
  messages. The gap it recorded is closed web-side: a signed-in submitter's ID token is verified and `userId`
  recorded, so `listenInquiriesByUserId()` already returns those under the **existing** rule. Anonymous
  submissions keep no `userId` and stay staff-only — correct, not a gap.

## Recommended First Read For Most Customization Tasks
+ `ui/unityeditor/UnityFurnitureEditorActivity.kt` · `MainActivity.kt` · `ui/navigation/AppRoutes.kt` ·
  `ui/navigation/PhilviewApp.kt` · `ui/screens/ArViewerScreen.kt`
+ `UnityFurnitureEditor/Assets/Editor/UnityAndroidExport.cs` ·
  `UnityFurnitureEditor/Assets/Scripts/Bridge/UnityAndroidBridge.cs` · `UNITY_FURNITURE_EDITOR_SETUP.md`

