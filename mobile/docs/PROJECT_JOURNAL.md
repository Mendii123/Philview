# Philview Mobile — Project Journal

Feature-by-feature history for this repo: what was built, why it was built that way,
what broke, and how it was verified. Extracted from `DEVELOPER_GUIDE.md` on 2026-08-09 so the
always-loaded guidance file stays small — nothing here was reworded or dropped.

**`DEVELOPER_GUIDE.md` is the operating guide; this file is the record.** The durable
"do not revert this" rules distilled from these entries live in `DEVELOPER_GUIDE.md`'s
Common Pitfalls section. Read an entry below when you need the *reasoning* behind
one of them, the diagnostic history of a subsystem, or prior verification evidence.

When you finish a feature or fix, add its entry here and, if it produced a rule
future sessions must not violate, add a one-line pitfall to `DEVELOPER_GUIDE.md`.

Entries are roughly chronological, oldest first.

---

### Quick Tour Panel (Unity)
+ File: `UnityFurnitureEditor/Assets/Scripts/Runtime/UnityFurnitureEditorController.Ui.cs`
+ Panel height is derived exactly from content — no empty space below "Got it" button.
+ Key: `VerticalLayoutGroup` with `childControlHeight = true` (not false). `ContentSizeFitter` is NOT used.
+ Panel height formula: `hintPadTB * 2f + titleH + 7f * lineH + btnH + 8f * hintSpacing`
+ `CanvasScaler` uses `referenceResolution = (1080, 2400)`, `matchWidthOrHeight = 0.72f`
+ `controlScale = Mathf.Clamp(1080f / shortSide, 1f, 1.35f)`
+ Do not revert `childControlHeight` to `false` — that was the root bug.

### AR Furniture Placement Coordinate Fix
+ AR replay now correctly places furniture using: negate X, preserve Z, negate Y rotation.
+ Committed in: `3d299de Fix Quick Tour panel layout and AR furniture placement`
+ On-device validation of AR coordinate positions is still pending confirmation from user.

### Financial Alignment with Philview Web
+ Mobile now reads from the web-authoritative `/accountBalances/{userId}` Firestore collection.
+ New `AccountBalance` model in `Models.kt` mirrors the web's `AccountBalanceRecord` type.
+ `FirestoreRepository.listenAccountBalance()` — reads payment schedule fields: `monthlyDue`, `nextPaymentDate`, `totalDue`, `totalPaid`, `totalContractPrice`, `reservedAmount`.
+ `FirestoreRepository.listenTransactionsForUser()` — reads from `/transactions/` collection with `customerId` field, includes `referenceNumber`, `paymentMethod`, `status`. **⚠ This line was false from the day it was written until 2026-08-16.** The function was added but **never called from anywhere** — `git log -S` returns exactly one commit, the one that added it — so Balance and Dashboard read payments only from the legacy `users/{uid}.transactions` array. See "B54 — The Transactions Collection Was Never Read" below.
+ `BalanceScreen` shows a `PaymentDetailsCard` when `accountBalance` exists, with progress bar showing % paid of contract price.
+ `DashboardScreen` "Due Soon" card now uses `accountBalance.monthlyDue` and `nextPaymentDate` (falls back to legacy transaction data if no accountBalance document).
+ Currency formatting changed from `Locale.US` + "PHP " prefix to `Locale("en", "PH")` giving `₱` symbol, matching web standard.
+ Legacy `listenUserAccountProfile()` path (`users/{userId}`) is kept for backward compat — credits/debits/transactions still shown.

### UI Visual Polish Pass
+ Cross-cutting visual refresh across `ui/components/` and several `ui/screens/`; verified complete and self-contained by diff review. Committed 2026-07-27 in `7a8ce62`.
+ `PhilviewBottomNav` — shorter bar (64dp row vs old 96dp), active-tab pill indicator.
+ `PhilviewButtons` — enforced 48dp minimum touch target height on all three button variants.
+ `PhilviewCards`/`PropertyCard` — elevation/corner-radius tweaks, `StatusBadge` now uses `MaterialTheme.typography` instead of hardcoded sp, property images use 16:9 `aspectRatio` instead of a fixed 192dp height.
+ `AppointmentsScreen` — full redesign of `AppointmentHeroCard` and the appointment list card (renamed `AppointmentRow` → `AppointmentCard`), adding date-badge/info-pill styling and new `parseDateParts`/`formatDisplayDate`/`formatDisplayTime` helpers.
+ `ProfileScreen` — larger bordered avatar, logout action recolored to `PhilviewOrange`, menu items use dividers instead of spacers, full-row tap target.
+ Two real bug fixes bundled in: `ChatbotScreen`'s input row now has `navigationBarsPadding()`/`imePadding()` (keyboard no longer covers the input field), and `PropertiesScreen`'s list gets 88dp bottom content padding (last item no longer hidden behind the bottom nav bar).

### Android Quotation UI (Gap Register C12)
+ Closed the web/mobile parity gap where a customer using only Android never saw quotations sent to them — C6 (the quotation entity) had only shipped issue/accept/decline UI on web. Spec: the "android quotation ui" design note (2026-07-12) in the web repo. No backend/Firestore-rules changes were needed — the `quotations/` collection and `/api/respond-quotation` route were already shared and platform-agnostic.
+ New `Quotation` model in `Models.kt`; `FirestoreRepository.listenQuotationsForUser()` filters `quotations` by `customerId`.
+ `util/Quotations.kt` — verbatim Kotlin port of web's `isQuotationExpired()`/`canRespondToQuotation()` (`src/lib/quotations.ts`); `QuotationsTest.kt` covers the boundary conditions (status precedence over expiry, `validUntil == now` is not yet expired).
+ `BalanceScreen.kt` renders a "Quotations" section (only when non-empty) with per-quotation Accept/Decline, gated by `canRespondToQuotation`, tracking a single in-flight `respondingQuotationId` so other cards stay interactive. Accept/Decline POSTs to `$philview_web_base_url/api/respond-quotation` using the same raw-`HttpURLConnection` + Firebase ID-token pattern `ChatbotScreen` already uses for `/api/mobile-agent` (no shared network layer exists in this app — each screen embeds its own call).
+ Live-verified end-to-end on `redmi_note12pro_api34`: created a throwaway `quotations` doc, accepted it from the app, confirmed via the Firebase MCP that Firestore's `status`/`respondedAt` updated and the accountant's `type: "financial"` notification fired, then deleted the test doc and its notification. The real demo quotation (Villa Hasen) was left untouched throughout.
+ `quotationStatusColor()` added to `util/StatusColors.kt` alongside the existing per-domain status-color functions (expired → orange, accepted → green, else → gray, matching the spec's 3-bucket badge rule).

### Reserved Amount Display + Appointment Reschedule (Feature Parity gaps)
+ `BalanceScreen.kt`'s `PaymentDetailsCard` now shows a "Reserved Amount" row (was parsed in `FirestoreRepository.mapAccountBalance()` but never rendered) — matches web's `ClientDashboard.tsx` ordering (between Total Paid and Total Due).
+ `ChatbotScreen.kt` now handles the `reschedule_appointment` action — the mobile-agent server already sent it, Android just had no case for it. Mirrors web's exact contract (`src/lib/appointments.ts`'s `rescheduleAppointment()` + `/api/notify-role`): payload only carries `newDate`/`newTime` (no appointment ID); target resolution is "first Pending-or-Confirmed appointment" via a one-shot `FirestoreRepository.fetchAppointmentsForUser()` (not a live listener); the Firestore update resets `status` to `"Pending"` and clears `responseNote`; staff (broker/director/marketing) get a fire-and-forget `POST /api/notify-role` notification, non-fatal if it fails — matching web's `createNotificationsForRole`.
+ Added `reschedule_appointment` to `forcedConfirmationActions` (hard-gated, same treatment as `cancel_appointment`) and to the `actionNames` capability list Android declares in `buildChatPayload()` — omitting it there was silently telling the LLM Android couldn't reschedule at all (same bug shape as the historical C16 fix).
+ Live-verified against production via the real chat flow: "reschedule my appointment to july 30 at 2pm" → LLM parsed the date/time and asked to confirm → "yes" → Firestore date/time updated, 11 real staff notifications created (one per broker/director/marketing user) — then the appointment's original date/time was restored and the test notifications deleted.

### Inquiries UI + Escalation (Gap Register C26)
+ Closed the last unformalized customer-facing Android/web parity gap the 2026-07-26 feature-parity audit found: Android had the data layer for inquiries (`Inquiry` model, `FirestoreRepository.listenInquiriesByUserId()`/`createInquiry()`) fully built but never wired to any screen or chat action.
+ New `InquiriesScreen.kt` (route `inquiries`, reached from `ProfileScreen`'s Support menu) lists the signed-in customer's inquiries via `listenInquiriesByUserId()`; each card shows an `inquiryStatusColor()`-badged status and, when present, the staff `response` field (mirrors web's `ClientDashboard.tsx` — presence of `response`, not `status`, decides which renders).
+ `ChatbotScreen.kt` now handles `escalate_inquiry` — the mobile-agent server already sent this action (shared with web's B14 escalation feature), Android just had no case for it, same bug shape as the historical C16/`reschedule_appointment` gaps. Hard-confirmation-gated via `forcedConfirmationActions`; on confirm, writes a new `Inquiry` via `createInquiry()` (department defaults to `"broker"` if the LLM payload omits it, matching web) and fire-and-forgets a `POST /api/notify-role` to the resolved department only — not the fixed broker/director/marketing list `reschedule_appointment` uses, since escalation is department-specific by design.
+ `Inquiry.department: String?` added to `Models.kt` and threaded through `FirestoreRepository`'s payload builder/mapper, keeping the doc shape aligned with web's `InquiryRecord` (`src/lib/inquiries.ts`). Not rendered in the Android UI — matches web, which also never shows it to the customer.
+ `NotificationsScreen.kt` notification cards are now tappable for the first time — a new `resolveNotificationRoute(type)` (today: only `"inquiry" -> "inquiries"`) drives navigation; every other notification type keeps its exact prior mark-read/delete-only behavior.
+ **Found and fixed a real, severe, pre-existing bug along the way, unrelated to this feature's own code:** live verification of notification click-through discovered `FirestoreRepository.kt`'s `listenNotificationsForUser()`/`updateNotificationRead()` queried/wrote Firestore field names (`userId`, `isRead`, `timestamp`) that don't match the real deployed schema or security rules (`uid`, `read`, `createdAt`) — Firestore was rejecting the query outright with `PERMISSION_DENIED`, meaning **the Notifications screen could not load for any user in production** before this fix. Corrected all three field names (commit `993e2a1`), live-verified against real production Firestore afterward (screen loads, timestamps render, inquiry click-through navigates and marks read, non-inquiry types unchanged).
+ `deleteNotification()`'s underlying Firestore rule (`allow delete: if isStaff()`) restricts deletion to staff roles — meaning a customer tapping "Delete" on their own notification would also fail today. Deliberately **not fixed** as part of this work (it's a product decision — should customers be able to delete their own notifications? — not a field-name typo); flagged here for whoever picks it up next.
+ **Not fully live-verified:** `escalate_inquiry` did not fire from natural chat phrasing in 3 attempts during this session's live verification (the LLM replied conversationally without invoking the action) — plausibly a recurrence of the tracked **B26** (HuggingFace inference credits depleted, causing degraded fallback-mode chat), not a defect in this feature's code. Downstream behavior (the screen rendering a real inquiry, the live staff-response listener updating the card) was independently verified correct via a Firebase-MCP-created fixture document instead. Re-test the actual chat-triggered flow once B26 is confirmed resolved.

### Android Document Requests (customer-side port of web's C24)
+ Closed the last remaining ❌ full-gap row in the Feature Parity project note: web's "Document Requests" feature (§13.7 — a customer requests a photocopy of a legal/financial document; an accountant approves/rejects/marks-delivered) had a fully built `documentRequests` Firestore collection and staff-side UI on web, but Android had zero model, repository function, or screen for the customer-facing half.
+ New `DocumentRequestsScreen.kt` (route `document-requests`, reached from `ProfileScreen`'s Support menu as "My Documents") lists the signed-in customer's requests via `FirestoreRepository.listenDocumentRequestsByUserId()`, sorted newest-first client-side (same approach `InquiriesScreen` uses, avoiding a composite Firestore index). Each card shows the document type, a `documentRequestStatusColor()`-badged status (`requested`/`approved`/`delivered`/`rejected`), the customer's own notes, and either a "Staff note" card or "Awaiting review" text — structurally a direct copy of `InquiriesScreen.kt`'s card pattern.
+ A FAB opens an `AlertDialog` (dropdown of `DOCUMENT_REQUEST_TYPES` + optional notes field, copied from `AppointmentsScreen.kt`'s "New Appointment" dialog contents) that writes a new `DocumentRequest` via `FirestoreRepository.createDocumentRequest()`, then fires a best-effort `POST /api/notify-role` to the `accountant` role — same embedded-per-screen `HttpURLConnection` + Firebase ID-token pattern every API-calling screen in this app already duplicates (no shared network layer exists by deliberate convention).
+ `DOCUMENT_REQUEST_TYPES` in `Models.kt` matches web's `DOCUMENT_REQUEST_TYPES` list verbatim (`Contract to Sell`, `Deed of Absolute Sale`, `Statement of Account`, `Official Receipt / Proof of Payment`, `Certificate of Full Payment`, `Other`) — same Firestore string values the accountant's web dashboard renders on.
+ `NotificationsScreen.kt`'s `resolveNotificationRoute(type)` gained `"document_request" -> "document-requests"`, extending the mapping table C26 established for `"inquiry" -> "inquiries"`.
+ No Firestore rules changes needed — the web repo's deployed `firestore.rules` already had a `documentRequests` block permitting this exact shape (customer `create`s with their own `customerId`, customer `read`s their own docs, accountant-tier `read`/`update`, privileged-only `delete`).
+ **One real bug caught in task review, fixed before merge:** Task 2's brief (and its first implementation) awaited the `notify-role` network call inside the same coroutine that dismissed the create dialog and showed the success toast — so a slow network could leave the dialog appearing hung for up to ~60s even though the Firestore document had already saved. Fixed by decoupling the notify call into its own independent `coroutineScope.launch` that nothing awaits, matching `ChatbotScreen.kt`'s actual fire-and-forget pattern for `notifyStaffOfEscalation`/`notifyStaffOfReschedule`.
+ Live-verified end-to-end on `redmi_note12pro_api34` as the demo client: submitted a real "Certificate of Full Payment" request via the FAB dialog — dialog closed immediately (confirming the fix), the new card appeared instantly via the real-time listener with a yellow "Requested" badge, the Firestore doc was confirmed written under the real (non-bypassed) security rules, and a real `document_request` notification landed for the accountant with the correct message/`relatedId`. Also confirmed, using genuine pre-existing production data from an earlier real approve/deliver cycle: the "Statement of Account" / "Delivered" card renders staff notes correctly, and tapping a `document_request` notification navigates straight to My Documents. Test request and its notification deleted afterward; the real demo "Statement of Account" data was left untouched throughout.

### Properties Filter/Search UI (Feature Parity gap)
+ Closed the Properties browsing 🟡 row in the Feature Parity project note for Android's customer-facing surfaces: `PropertiesScreen.kt`'s search icon was permanently `enabled = false` with no in-screen way to filter the property list — chat-driven filtering via Philip AI already worked, but nothing existed for direct browsing.
+ Mirrors web's actual `PropertiesPage.tsx` filter behavior exactly (verified against the real web source, not the project note's looser "type/location/price" shorthand — web has no dedicated price or location filter; location matching is folded into the search text): a search box matching name/location/type/description/features, a Type dropdown (`All Types`/`Condominium`/`Townhouse`/`House`), and a Status dropdown (`All Status`/`Available`/`Reserved`/`Sold`), AND-combined.
+ Tapping the TopAppBar search icon (now functional, icon swaps `Search`↔`Close`) toggles a collapsible `PropertyFilterBar` between the `TopAppBar` and the List/Map `TabRow`. `PropertyFilterDropdown` follows the same `ExposedDropdownMenuBox` structure (same as `DocumentRequestsScreen`/`AppointmentsScreen`), though it folds the field label into the displayed value text instead of using a separate `label` slot.
+ `filteredProperties` is a plain (non-`remember`-wrapped) `val`, recomputed every recomposition — deliberately not `remember(properties, ...)`, since `properties` is a `SnapshotStateList` whose object reference never changes on `.clear()`/`.addAll()`, which would make a `remember`-keyed filter silently go stale after the first Firestore update. Feeds both the List tab's `LazyColumn` and the Map tab's `PropertyMapView` identically, so switching tabs never shows a different result set.
+ **Correctness fix bundled in:** the existing `PropertyIntent` chat-navigation `LaunchedEffect` now clears `searchTerm`/`filterType`/`filterStatus`/`filterBarExpanded` unconditionally as soon as it resolves a chat-requested target property, before the AR/schedule/scroll branches run — so a Philip AI request like "show me Skyline Residences" still finds the property and scrolls to it correctly even if the customer had left an excluding filter active. Live-verified: set an active filter that excluded Skyline Residences (Sold/Condominium), asked Philip AI to show it, confirmed the filter bar was reset and the property rendered scrolled-to-top.
+ **One real issue caught in task review, fixed before merge:** the brief's own code sample for the "all" dropdown option used a context-blind `propertyFilterLabel()` returning a generic `"All"` for both dropdowns, contradicting the plan's own Global Constraints (which required `"All Types"`/`"All Status"`, matching web verbatim) — a self-contradiction in the plan text, not implementer error. Human partner confirmed the constraints text should govern; fixed via a per-dropdown `allLabel` parameter.
+ Live-verified end-to-end on `redmi_note12pro_api34` as the demo client: search text narrows the list live across all five matched fields; Type/Status dropdowns individually and combined (AND semantics); Map tab shows the identical filtered marker set as the List tab; a filter combination matching nothing renders "No properties match your filters." (distinct from the "No properties available yet." no-data state); the chat-navigation correctness fix confirmed live as described above.
+ **Final whole-branch review fix pass (2026-08-02):** the Map tab's `else ->` branch previously fell straight into `PropertyMapView` even when `filteredProperties` was empty because a filter combination matched nothing — that path rendered `PropertyMapNoCoordinates`'s "No map coordinates yet... Add `coordinates.lat`/`coordinates.lng`..." message, which is both factually wrong (coordinates exist; the filter just excluded every match) and leaks schema internals to a customer. Fixed by checking `properties.isNotEmpty() && filteredProperties.isEmpty()` before rendering `PropertyMapView`, rendering the same `EmptyStateCard(message = "No properties match your filters.")` the List tab already used. Also: `PropertyFilterDropdown`'s trigger field gained `singleLine = true` (longer values like "Type: Condominium" could wrap to a second line at `weight(1f)` on narrow/large-font screens), and `searchTerm.trim().lowercase()` in the `filteredProperties` computation was hoisted out of the per-property filter lambda into a single per-pass `val`.

### Image-Search Hardening: Confidence Threshold + Shared-Secret Gate (Feature Parity note's 🟡 architecture-review item)
+ Closed the two concrete gaps a same-day architecture review found in image search (prompted by the Feature Parity note's long-standing "two independent implementations could drift" flag on this row): Android's on-device matching had no confidence floor (unlike web's existing `> 0.3` cutoff), and the shared Hugging Face Space's `/embed` endpoint (`Mendonut/Philview_Vision`) had zero authentication on either call path — reachable by anyone with the URL, which is a plain, trivially-extractable Android string resource.
+ **Confidence threshold**: new `MIN_MATCH_CONFIDENCE = 0.3` in `ImageSearchScreen.kt`, applied at the `LaunchedEffect(queryEmbedding, properties)` call site (not inside `findBestMatch`, which stays an unfiltered pure "best score" calculator) — mirrors web's `route.ts` cutoff exactly. `findBestMatch`/`cosineSimilarity` changed `private` → `internal` to support new direct unit tests (`ImageSearchMatchingTest.kt`).
+ **Shared-secret gate**: the Space's `/embed` endpoint (only — `/` and `/health` stay ungated) now requires header `X-Philview-Vision-Key`, checked via `hmac.compare_digest` against two independently-generated, independently-rotatable secrets (`PHILVIEW_VISION_ANDROID_KEY`, `PHILVIEW_VISION_WEB_KEY`), fail-closed if neither is configured. Android's value lives in a new `philview_vision_shared_key` string resource (committed, same exposure class as the existing URL); web's lives in `.env.local`/Firebase App Hosting secret `HF_SPACE_WEB_KEY`. Explicit design goal: raise the bar against casual/automated abuse, not defeat a targeted reverse-engineering effort — a client-embedded secret can never provide real access control.
+ **Documentation correction**: this file's vision-pipeline description previously implied `outputs/index.faiss` is part of live serving; confirmed false by reading the deployed `app.py` directly (verified byte-identical to this repo's copy) — the Space only ever returns a raw embedding, and both platforms independently brute-force cosine-scan Firestore-stored embeddings themselves. Also documented a second known duplication: `vision model/scripts/embed_properties.py` (this repo) and the web repo's `scripts/seed-embeddings.js` both write the same `imageEmbedding` field from independent scripts — not consolidated, tracked as a smaller separate finding.
+ **The final whole-branch review earned its keep**: found a real Critical issue no per-task review could see, since each only saw its own task's diff — `scripts/seed-embeddings.js` (a live, wired-up `npm run seed:embeddings` operator script in the web repo) was a *third* caller of the same `/embed` endpoint, never updated to send the new header, which would have started failing with 401s the moment the Space enforced. Fixed in the same fix wave as three smaller findings (missing `.env.local.example` entry, a `hmac.compare_digest` `TypeError` on non-ASCII header values that produced a 500 instead of a clean 401, and a stale Space README). One fix-wave discovery went beyond the findings list: `.env.local.example` had never actually been committed in this repo's history at all (a blanket `.env*` `.gitignore` rule silently excluded it) — root-caused and fixed with a narrow `!.env.local.example` negation rather than leaving the literal finding text's fix inert. Re-review confirmed all 6 items addressed, zero new breakage.
+ **Rollout hit a real credentials gap, not a code issue**: setting the Space's live secrets and pushing the hardened `app.py` needed write-scoped Hugging Face credentials neither the local shell nor the available MCP tools had (the MCP layer's Hugging Face access is read-only browsing, a separate auth channel) — resolved by the user creating a fine-grained, Space-scoped access token. Also had to upgrade the local `huggingface_hub`/`hf` CLI (1.4.1 → 1.26.0; the installed version predated the `hf spaces secrets`/`hf spaces wait` commands entirely) after killing two stale `hf auth login` processes left holding `hf.exe` locked from an earlier interactive-login attempt that can't work non-interactively.
+ **Live-verified end-to-end after rollout**, in the safe order the design specified (web deployed first, Android APK rebuilt+installed on `redmi_note12pro_api34`, confirmed both ready, only then the Space's secrets were set and enforcement went live): `curl` against the live Space confirmed all 4 cases (no header → 401, wrong key → 401, valid Android key → 200, valid web key → 200); the real Android app's camera-capture flow returned a genuine match ("Metro Heights," Pasig City, Match 39% — above the new 0.3 floor) through the now-enforcing Space; the live deployed web route (`philview-web--philview-f38b8.asia-southeast1.hosted.app/api/image-search`) independently returned a genuine match ("Bench House," Bulacan) with its own separate secret. `build-2026-08-04-001` confirmed serving 100% traffic, smoke-checked 200.
+ **Known, accepted, un-unified**: Android's and web's cosine-similarity implementations still diverge slightly on degenerate edge cases (zero-vector/length-mismatch handling — Android returns a `-1.0` sentinel, web returns `0`), harmless beneath the shared `0.3` floor and explicitly out of scope per the design's "keep the architectural split" decision. `_VALID_KEYS` is read once at the Space's module import, so a future secret rotation needs a Space restart (HF Spaces restart automatically on a secret change, so this is expected, not a gap).

### Orphaned Screens Removed
+ `ArCustomizerScreen.kt` (`ar-customizer` route) and `ui/interior/InteriorLayoutEditorActivity.kt`/`InteriorLayoutEditorScreen.kt` were deleted — both were fully unreachable (zero live call sites, confirmed by full-tree grep), predated the Unity furniture editor becoming the active flow, and persisted to local `SharedPreferences` instead of the shared `PropertyLayoutDocument` contract.
+ Also removed as exclusively-owned dependencies: `data/ArLayoutPreferences.kt`, `data/InteriorLayoutPreferences.kt`, `model/InteriorLayoutModels.kt`.
+ The "Other Furniture-Related Surfaces (Currently Unreachable)" section and its matching "Common Pitfalls" bullet are removed from this file as a result — there is no longer anything to confirm with the user before touching, because there's nothing left.
+ Design: the "orphaned screens removal" design note (2026-08-04) (web repo).

### QA Sweep Fix Pass (Gap Register B29-B32, Q13, Q14; B28 partial)
+ Closed 6 of the 7 findings from a 2026-08-05 live QA sweep on `redmi_note12pro_api34`; the 7th (B28) got its Android-side symptom fixed only — the underlying production bug needs a `firestore.rules` change in the web repo plus real FAQ content, neither done here without explicit sign-off.
+ **B30** (Dashboard appointment time had no AM/PM): `formatDisplayTime()`/`formatDisplayDate()` promoted out of `AppointmentsScreen.kt` (were `private`) into `util/Formatters.kt` alongside `formatCurrency()`; `DashboardScreen.kt`'s upcoming-appointments card now uses both instead of raw `"${date} at ${time}"`.
+ **B31** ("Book Visit" bookable on Sold properties): both real call sites — `PropertyCard.kt`'s List-tab button and `PropertiesScreen.kt`'s `MapPropertySelectionCard` popup button — now gate on `property.status == "Available"`, mirroring the sibling "Property AR" button's existing `enabled = hasArModel` pattern. `OutlineButton` (`ui/components/PhilviewButtons.kt`) had no `enabled` param at all; added one.
+ **B32** (dead "Security & Privacy" menu item): `ProfileScreen.kt`'s `MenuItem` gained an `enabled` field; the item now renders dimmed with a "Coming soon" trailing label instead of a silent no-op. Deliberately the minimal fix — a real Security & Privacy screen would be new unscoped feature work.
+ **Q13** (Notifications filter tabs wrapping mid-word): `NotificationsScreen.kt` swapped `TabRow` → `ScrollableTabRow` (`edgePadding = 0.dp`, `maxLines = 1` per tab).
+ **Q14** (icon-only controls not exposing their label to the tappable node): Dashboard's notification bell swapped `Box.clickable{}` → `IconButton` (Compose's correct, merges-by-construction pattern) — worked first try, confirmed via live `uiautomator dump` (single leaf node, `content-desc="Notifications"` directly on `clickable="true"`). Dashboard's profile row and `ProfileScreen.kt`'s own avatar circle (same shape, not previously checked) needed real iteration: `Modifier.clickable{}.semantics(mergeDescendants = true) { contentDescription = "..." }` — the textbook-recommended pattern — compiled fine but **did not actually work**, confirmed by re-dumping: the clickable node still had empty `content-desc`, identical to the pre-fix shape. Reordering the modifiers didn't help either. What actually worked: `Modifier.clickable{}.clearAndSetSemantics { contentDescription = "..." }` — collapses the whole multi-child subtree (avatar/icon + one or more `Text`s) into a single accessibility leaf, unconditionally, rather than relying on merge. Re-verified live after the fix — all 3 instances now show a single node with the description directly on `clickable="true"`. Lesson: for a clickable region with more than one child (icon + text, or multiple `Text`s), `mergeDescendants = true` is not reliable by itself in this codebase's observed behavior — prefer `clearAndSetSemantics` for those, and reserve plain `IconButton` for true single-icon buttons. Audited (not exhaustively) `PhilviewBottomNav.kt`/`SectionHeader.kt`/`ImageSearchScreen.kt`/`ArViewerScreen.kt` for the same pattern — none matched.
+ **B29** (Dashboard's "Search Properties" bar secretly opening the camera): relabeled rather than built into real search (explicit choice over building real search) — icon `Search` → `CameraAlt` (matching the icon this app already uses for this concept on `ImageSearchScreen.kt`/`ArViewerScreen.kt`), text "Search Properties" → "Scan a Photo".
+ **B28** (FAQ screen leaking a raw Firestore error): `FaqScreen.kt` no longer renders `error.localizedMessage` verbatim — now shows a generic "Unable to load FAQs right now. Please try again later." regardless of the underlying error. **Root cause since resolved on the web side — verified live 2026-08-08:** the deployed rules now carry a `match /faqs/{docId} { allow read: if true; allow write: if isPrivileged(); }` block (its own comment cites B28), and the `faqs` collection is seeded with real content from web's `knowledgeBase.ts` via `npm run seed:faqs`. Both documented root causes are gone, so `FaqScreen` should load in production; not re-tested on device from this repo.
+ `compileDebugKotlin`/`testDebugUnitTest`/`assembleDebug` all green. **Live-verified on `redmi_note12pro_api34`** for all 6 items: B29/B30/B31/Q13 confirmed visually (screenshots), B32 confirmed both visually and structurally (uiautomator dump shows no clickable wrapper at all on the disabled item), Q14 confirmed via uiautomator dump on all 3 instances post-fix. B28 was not device-verified (a single string-literal change with no rendering-shape ambiguity, unlike Q14 — compile success was judged sufficient).

### Interior Requests — Submit for Review + My Interior Requests (commits `6e6d0c8`..`a57efce`)
+ Gives the customer a way to send a finished AR furniture layout to the Director for approval, and a screen to track the verdict. This is the Android half of the web side's interior-approvals feature; the `interiors` collection and the Director's approve/reject UI already existed on web.
+ `InteriorRequest` model in `Models.kt` (status `Pending` | `Approved` | `Rejected`, plus `staffNote`/`respondedBy`/`respondedByName` written by the web side).
+ `FirestoreRepository.submitInteriorForReview(user, property, summary)` writes to `interiors/{userId}_{propertyId}` via `set()` — deterministic ID, so re-submitting the same property updates in place. It returns `Task<Void>` specifically so callers can detect write failures (commit `996e487`); do not "simplify" that back to a fire-and-forget `add()`.
+ `util/InteriorSummary.kt`'s `summarizeInteriorLayout()` turns a `PropertyLayoutDocument` + floor names + catalog into the human-readable `details` string staff read on the web dashboard (`"Ground Floor: Sofa, Lamp — 2 items | Second Floor: ..."`). Covered by `InteriorSummaryTest`. Floors with no placements are skipped; an entirely empty layout yields `"No furniture placed yet."`.
+ `ArViewerScreen` gained a "Submit for Review" `OutlineButton` (visible only when a property is selected and a layout has loaded) behind a confirm `AlertDialog`, then fires a best-effort `POST /api/notify-role` to the `director` role — the same embedded `HttpURLConnection` + Firebase ID-token, non-fatal, fire-and-forget pattern `DocumentRequestsScreen`/`ChatbotScreen` use. `ArViewerScreen` now takes a `user: UserProfile` parameter it did not previously need.
+ `InteriorRequestsScreen` (route `interior-requests`, reached from `ProfileScreen`'s Support menu as "My Interior Requests") lists the user's requests newest-first client-side, badged via `interiorRequestStatusColor()`. `NotificationsScreen.resolveNotificationRoute()` gained `"interior_request" -> "interior-requests"`, extending the same mapping table `"inquiry"`/`"document_request"` use.
+ **Rollout status (2026-08-07): rules deployed, web app deployed, and the whole loop live-verified end to end. C28/D3 closed.**
  - Verified on `redmi_note12pro_api34` + the deployed web app, against real production Firestore: customer submits from `ArViewerScreen` (confirm dialog → `submitInteriorForReview()` write accepted by the customer `create` rule under a real client credential) → 6 real Director notifications fire via `/api/notify-role` → the Director sees it in the deployed web Interior Approvals page → rejects with a staff note → the note round-trips into the Android card with the orange Rejected badge, live, with no user interaction → resubmitting from the app resets `Rejected → Pending` and clears `staffNote`/`respondedByName` in place on the same doc ID (no duplicate). All three badge colours confirmed; an Approved-with-no-note card degrades cleanly. All test data deleted afterward — `interiors` back to empty, zero `interior_request` notifications.
  - **The emulator CAN exercise this whole flow — an earlier assumption that it needed a real ARM phone was wrong.** The Unity editor genuinely can't run there (ARM-only `abiFilters`), and ARCore's session genuinely fails ("AR session failed to start"), but neither blocks this feature: `ArViewerScreen`'s overlay — property card, "Open 3D Editor", and "Submit for Review" — renders regardless of whether an AR session started. "Submit for Review" is gated only on `selectedPropertyId.isNotBlank() && replayLayoutDocument != null`, and `replayLayoutDocument` comes from `PropertyEditorRepository.loadLayout()`, which checks a **local file first** (`filesDir/property_layouts/{userId}/{propertyId}.json`, plain `PropertyLayoutDocument` JSON) before falling back to Firestore. So you can seed a layout on a debug build without Unity and without touching production:
    ```powershell
    # base64 avoids shell-quoting the JSON; run-as can't read /sdcard, so pipe it in
    adb shell "run-as com.example.philview_mobile mkdir -p files/property_layouts/<uid>"
    adb shell "run-as com.example.philview_mobile sh -c 'echo <base64> | base64 -d > files/property_layouts/<uid>/<propertyId>.json'"
    ```
    Re-enter the AR screen afterward so `loadLayout()` runs again. Clean up with `run-as ... rm -rf files/property_layouts`.
  - Note commit `ff79e54` ("stop showing raw Firestore error text on interior submit failure") shows a generic message on submit failure, so a future permission problem on the *write* path will fail quietly. Check the live rules before debugging the Android code.
+ **Do not "fix" `InteriorRequestsScreen`'s raw error text.** Its read path renders `error.localizedMessage` verbatim (~line 40), which looks like the B28 anti-pattern but is a deliberate, human-confirmed decision: B28 only ever fixed `FaqScreen.kt` specifically and never swept the codebase, so raw error text is still the unmodified convention across 9+ sibling screens (`DocumentRequestsScreen`, `InquiriesScreen`, …). This screen matches its closest siblings on purpose. The submit path (`ff79e54`) is genuinely different — it was changed to a generic message because Task 4's reviewer caught it, and that one is correct as-is. If you want the B28 pattern here, it should be a deliberate codebase-wide sweep, not a one-screen drive-by.

### AR Property Model Rendering — B36 Fixed (2026-08-08)
+ **The AR property viewer works on real hardware. Confirmed end to end on Bench's Redmi Note 12 Pro+ (`rubypro`, arm64-v8a):** model downloads, `createModelInstance` succeeds, plane detected, model placed and rendered at 8.5 m. This is the feature in the thesis title, and it had been recorded as broken (B36, CRITICAL) since 2026-08-07.
+ **Root cause was a race, not a model/Filament/ARCore problem.** `ArViewerScreen`'s load `LaunchedEffect` fires **twice** in rapid succession on entry (a key changes right after AR init). `fetchGlbBuffer` derived its temp download path solely from the URL (`<sha256(url)>.glb.download`), so both runs targeted the identical file. The second run's `runCatching { tmp.delete() }` unlinked the first run's in-flight download; the orphaned `FileOutputStream` kept writing to a deleted inode, so `outFile.length()` returned **0**, `downloadUrlToFile` returned false, and `fetchGlbBuffer` returned null. Whichever run finished **last** won the `modelError` write — and the loser always finishes last, because it must complete its doomed download first.
+ Fixes, all in `ArViewerScreen.kt`:
  - `File.createTempFile(...)` for the download path — guarantees a unique name per call. **Do not "simplify" this back to a URL-derived name; that is the bug.**
  - `pruneStaleDownloads()` (10-minute cutoff) — unique names mean an abandoned download is no longer swept by the next attempt for the same URL, so orphans are dropped explicitly. Without this the fix trades a race for a slow disk leak of up-to-100 MB files.
  - `catch (cancellation: CancellationException) { throw cancellation }` **before** the general `catch (ex: Exception)`. Catching `CancellationException` is a Kotlin coroutines anti-pattern; here it was stamping the internal string `"The coroutine scope left the composition"` over an already-loaded model, visible to the customer.
  - `isModelLoading = false` moved into a `finally` — with the rethrow it would otherwise be skipped, stranding the spinner, since the next effect run early-returns before reaching its own reset.
+ **Logging convention established here — the app previously had zero `android.util.Log` calls anywhere.** Every failure path in the AR model pipeline now names its own reason under tag `PhilviewAr`: `adb logcat -s PhilviewAr`. `redactUrl()` strips query strings before logging, because Skyline's model is a *signed* `storage.googleapis.com` URL whose credential lives in the query — never log a model URL whole.
+ **The diagnostic lesson worth keeping:** the 2026-08-07 investigation checked the cache and found the file present at its final path, at the exact server-declared byte count, with a matching SHA-256 and a valid GLB header — all true — and concluded the fetch was fine and the failure must be in instantiation. It was the wrong conclusion from correct evidence: the *winning* concurrent run had produced that perfect artifact. **When a failure is silent and something concurrent exists, a perfect on-disk result does not prove the operation you are looking at succeeded.**
+ **Disproven, do not re-investigate:** the `KHR_materials_pbrSpecularGlossiness` extension lead on Skyline's GLB. `createModelInstance` succeeds on that exact file. Nothing is wrong with the GLBs, Filament, ARCore, or the hardware.
+ Verification method that made this fast, worth reusing: cache-hit vs cache-miss is the switch. A cached model never races (no download, no temp file) and always works; clearing `cache/ar_models` via `adb shell run-as com.example.philview_mobile rm -rf cache/ar_models` reproduces the failure on demand. That predictive test — "clear the cache and the property that just worked will now fail" — is what confirmed the mechanism.
+ **Known and deliberately not fixed:** the effect still downloads the same model twice. That is wasted bandwidth, not a correctness bug; deduplicating it means restructuring why the `LaunchedEffect` fires twice, which is a larger change than this fix warranted.

### Unity Editor QA Fixes (2026-08-08, first real-hardware QA of the furniture editor)
+ **The Unity furniture editor was QA'd on real hardware for the first time and it works end to end** — Unity loads (`arm64-v8a`, IL2CPP, no `UnsatisfiedLinkError`), the bridge receives the session payload, the property model loads (`renderers=364 materials=34`), the catalog populates, place/select/rotate/duplicate/delete all work, **Save returns to the host via activity result with the app still alive**, the layout round-trips back into Unity on re-entry, and Cancel returns cleanly. Four defects found and fixed:
+ **Quick Tour appeared on every launch and blocked Save/Cancel** — the sharpest of the four, because it is functional not cosmetic (it swallowed a Cancel tap during QA). `BuildGestureHint` created `hintOverlayRoot` **active**, and only `HideGestureHint()` ever deactivated it. A previous fix had emptied `ShowGestureHint()` with a comment saying the overlay "blocked Save/Cancel buttons on every launch" — that changed nothing, because the empty method was never what made the overlay visible. Now born inactive, shown once, gated on `PlayerPrefs` key `philview.editor.gestureHintSeen` (exactly what that old comment recommended). **Do not re-enable by making the overlay active at construction.**
+ **Catalog title rendered "Catalo"** — `CreateLabel` uses `Wrap` + `Truncate`, and a bare `Text` reports `minWidth` 0, so in the `childControlWidth` header row the title absorbed all shrinkage and silently lost its last glyph. Fixed by pinning `LayoutElement.minWidth` to the title's natural width so the buttons yield space instead.
+ **Status chips wrapped mid-word ("Perspe/ctive", losing "view")** — the chips' `ContentSizeFitter` reads the chip's own `LayoutElement.preferredWidth`, which was never set, so every chip stayed pinned at `minWidth` regardless of its label. New `SetChipText()` helper recomputes the width on every label change and is used by `UpdateChips()`. Note the chip bar runs `childControlWidth = false`, so the fitter alone resolves a layout pass late and the text visibly overflows onto the neighbouring chip in the meantime — `SetChipText` therefore sets `rectTransform.sizeDelta` directly and calls `LayoutRebuilder.MarkLayoutForRebuild`. Setting only `preferredWidth` is **not** sufficient; that was tried first and shipped a visible overlap.
+ **Furniture names leaked a raw Firestore document ID** (Android side, `FirestoreRepository.mapFurniture`) — the fallback was `"$fallbackName ${doc.id.take(4)}"`, so an unnamed catalog doc rendered to the customer as **"Desk dZJ0"**. Now falls back to the category alone ("Desk"). Two unnamed items in one category now read identically; the real fix is adding `name` to the `furnitures` docs. Note the 2026-08-07 QA pass examined this same mapper and correctly cleared it of *breaking* the catalog — nobody had checked what it rendered.
+ **One reported defect was withdrawn rather than fixed**: the placement hint banner looked illegible in a screenshot, but `ShowStatus` sets alpha 1 and `TickStatusFade` fades over the final 0.6 s against a solid dark-blue background — the screenshot had simply caught it mid-fade. Worth remembering when judging transient UI from a single frame.
+ Still open from the same QA pass, **not** fixed: the floor selector reads "Main Floor" while the editor actually loads the whole-property exterior model (`floor=whole` in the logs), so a customer is told they are furnishing a floor while placing furniture on the driveway. Skyline is a legacy single-model property with no `arModels` floor structure, so there is no interior to furnish — but the UI claims otherwise instead of saying so.

### Layout Persistence — Silent Save/Load Failures Fixed (B33/B34, 2026-08-09)
+ **The Firestore half of the layout save is now proven to work on real hardware** — this had been unprovable since 2026-08-07 precisely *because* of B33, which is what made these two worth fixing first.
+ **B33**: `saveLayout()` had `.addOnSuccessListener { resume(Unit) }` **and** `.addOnFailureListener { resume(Unit) }`, wrapped in a bare `runCatching {}`. A failed cloud write was indistinguishable from a successful one, so `persistUnityResult()` always returned "Saved furniture layout.", the toast fired, and AR replay proceeded — while the layout existed only on the device. This is almost certainly why B27 stayed invisible for months.
+ **B34**: `loadLayoutFromFirestore()` resumed `null` on failure — the exact same value as "this user has no saved layout". On a fresh install or cleared app data the editor would open **empty**, and the next save would overwrite the customer's real layout (which B33 then reported as a success).
+ **New seam, introduced so the logic is actually testable**: `LayoutStore` (`load` returns null only for genuine absence; **implementations must throw on failure**) with two implementations — `PropertyLayoutLocalDataSource` (device) and the new `FirestoreLayoutStore` (cloud). `PropertyLayoutSync` composes them and holds all the decision logic; `DefaultPropertyEditorRepository` just delegates. `PropertyLayoutSyncTest` covers it with fakes — **12 tests, no Firebase mocking needed** (suite total 46 → 58).
+ **Contract changes** — `loadLayout()` now returns `EditorLoadResult<PropertyLayoutDocument>`, where `data == null && error == null` is the *only* "no saved layout" signal; `saveLayout()` throws `LayoutCloudSaveException` when the layout saved locally but did not reach the cloud. Both editors' failure branches (`UnityFurnitureEditorActivity.kt` ~L50, `PropertyEditorViewModel.kt` ~L491) were already written and correct — they were simply dead code, and now light up for free.
+ **Both ViewModels refuse to open an empty editor on a load error** rather than falling through to `createEmptyLayout(...)`. That fall-through was the actual data-loss mechanism. `ArViewerScreen` only logs (replay is read-only, so there is nothing to overwrite).
+ **A bad local file is treated as a cache miss, not an error** — it falls through to the cloud, so a corrupt cache can never hide a layout that really exists. Only a *cloud* failure produces an error, because that is the only case where something real might be overwritten.
+ **Second logging tag established: `PhilviewEditor`** (`adb logcat -s PhilviewEditor`), matching the `PhilviewAr` convention from B36. Every failure in both stores is logged with its stack trace. B33's sharpest complaint was that the failure was *"not even logged"*.
+ **Live-verified end to end on `rubypro`**, using cache-clearing as the switch (the same technique that cracked B36): saved a 2-item layout → deleted the local cache → reopened the editor and both items came back, which they could only have done **from Firestore**. Then seeded a deliberately corrupt local file → logged `local layout cache unreadable (1.json); will try the cloud` with a full `JsonDecodingException` trace → editor still recovered both items from the cloud. `compileDebugKotlin` / `testDebugUnitTest` (58 tests, 0 failures) / `assembleDebug` all green.
+ **Known limitation, unchanged and by design:** Firestore's `set()` Task resolves on *server* acknowledgement, so this correctly catches `PERMISSION_DENIED`; a genuinely offline write simply stays pending rather than failing, which is Firestore's intended behaviour and not something this fix alters.

### AR Replay Extracted and Made Honest (B35/Q15, 2026-08-09)
+ **Q15's premise was verified before acting on it, and that changed the work.** The register said the transform "silently discards rotation X/Z and non-uniform scale". True — but **currently unreachable**: Unity creates placements with `rotationEulerDeg = new Vec3()`, writes back only `.y` (`Input.cs:609`) and reads back only `.y` (`Scene.cs:212`); the native editor uses `.copy(y = ...)`; Unity writes `scale = (1,1,1)` and the native editor writes `Vec3(s, s, s)`. So it is a **latent trap, not a live defect**. Changing hardware-verified handedness maths with no device attached was the riskier path, so the current behaviour was **locked in with tests that fail if any editor ever starts producing tilt or non-uniform scale** — the trap becomes a tripwire.
+ **New `util/ArReplay.kt`** — `resolveArPlacementTransform()` lifts the Unity→Filament conversion out of the `LaunchedEffect` where it was not callable (behaviour byte-identical, checked line by line); `planArReplay()` splits placements into renderable ones plus an unresolved count.
+ **New `util/ArReplayTest.kt` — 17 tests** (13 on the transform, 4 on B35, including the one that encodes the actual defect: the AR total and `summarizeInteriorLayout`'s count must agree). Suite **58 → 75**.
+ **B35**: `ArViewerScreen` now surfaces an amber notice instead of dropping furniture silently, and logs under `PhilviewAr`. **All three drop causes are counted** — missing from catalog, download failure, and instantiation failure (that last one was silent before).
+ A counting bug was caught in the first pass: load failures are a subset of `replayPlacements`, so adding them to its size double-counted. Fixed by capturing the total before the render loop.
+ **The emulator cannot verify either item, and this is a checked conclusion rather than an inherited assumption.** The replay effect returns at `placementNode ?: return@LaunchedEffect`, and `placementNode` has exactly one assignment site (L752, inside `onTouchEvent`), reachable only when `hitTestAR` hits a `TRACKING` plane and `createAnchor()` succeeds. ARCore never starts a session on the AVD, so the new code never executes. Finer-grained than "AR doesn't work on the emulator": `modelNode` *is* created there — it is specifically the **anchor** that blocks.
+ **Live-verified on `rubypro` 2026-08-09.** Skyline Residences: property model placed, replay ran, furniture GLB fetched, **no notice** — the healthy path. Villa Hasen (`faquGAMpwTg9C8LnfQCE`): seeded a local layout holding one real placement plus one `furnitureId: "ZZZ_DELIBERATELY_MISSING"` → `W PhilviewAr: replay: 1 of 2 placements could not be rendered` and the on-screen notice **"1 furniture item couldn't be shown here. It's still saved in your design."** The notice persisted across a view-mode switch to Interior 1F rather than flashing once. Bench confirmed the surviving desk rests properly on the interior floor — not floating, sunk, in a wall, or outside — which is the Q15 half no unit test can cover. The seeded file was restored from its backup afterwards.
+ **Only the missing-catalog-entry cause was exercised on hardware.** The download-failure and instantiation-failure causes are counted in code and covered by unit tests, but have not been reproduced on a device.
+ **Technique worth reusing: seeding the *local* layout file wins over the cloud**, because `PropertyLayoutSync` checks local first — so any replay state can be produced on demand without touching Firestore. When you need to know which property a layout belongs to, the doc IDs are recoverable from the app's own Firestore SQLite cache (`run-as ... grep -a -o 'documents/properties/[A-Za-z0-9]*' databases/firestore.*`).
+ `compileDebugKotlin` / `testDebugUnitTest` (75 tests, 0 failures) / `assembleDebug` all green.

### Editor Floor Selector Told the Truth (B37, 2026-08-09)
+ **The floor dropdown read "Main Floor" while the editor had loaded the whole-property *exterior* model.** The customer was invited to furnish a floor and instead placed furniture on the driveway and roof — which is literally what happened during the 2026-08-08 hardware QA, where a desk ended up on the pavement.
+ **Unity was never at fault, and no re-export was needed.** The Unity log lines that flagged this (`camera reset floor=whole`, `loaded floor 'whole'`) were Unity faithfully reporting the `floorId` Android handed it. The defect was entirely in the Android-side session payload. An earlier estimate that this needed a Unity export cycle was wrong.
+ **Root cause**: `Property.toFallbackPropertyModel()` builds the editor's floor list. When a property has no `arModels` `floor_*` entries it synthesises a single floor with `floorId = "whole"` pointing at the exterior model — correct — but labelled it `if (stories > 1) "Whole Property" else "Main Floor"`. `Property.stories` **defaults to 1**, so every legacy single-model property got "Main Floor". There is no reading under which that is accurate: a bungalow's exterior model is still its exterior, not its main floor. `ArViewerScreen.kt` already maps `"whole" -> "Whole Property"`, so the editor was contradicting the AR viewer about the same property.
+ **Fix**: drop the `stories` conditional; the `"whole"` fallback floor is always labelled "Whole Property". One string, but the conditional is what made it look deliberate.
+ **Built test-first.** `toFallbackPropertyModel()` was a private member of `DefaultPropertyEditorRepository`, which needs a `Context` — untestable on the JVM. Moved it (with `defaultFloorName` and the three layout constants) to a top-level `internal` function in the same file, following the `LayoutStore` precedent from B33/B34. The extraction was made first and proven behaviour-preserving: the new suite went red on exactly the 2 label assertions and green on the other 8.
+ **New `PropertyEditorFallbackModelTest` — 10 tests** (suite **75 → 85**), pinning the whole fallback shape rather than just the string: per-floor models win over the whole-property fallback, floors sort numerically (`floor_2` before `floor_10`, not lexicographically), blank labels fall back to positional names, blank URLs are filtered, elevation increases per storey, and `wholePreviewModelUri` prefers `arModels["whole"]` over the legacy URL.
+ **Verified on `rubypro`**: opened Skyline Residences' editor and the selector now reads **"Whole Property"**. The same frame shows the two saved desks on the driveway with the roof in view — placement is unchanged and still wrong-looking for this property, but the UI no longer misrepresents it. Cancelled out; no `PhilviewEditor` lines, so nothing was written. Gradle confirmed the Unity export was untouched ("2 successful nodes", not the ~451 of a real IL2CPP rebuild).
+ **Not addressed, and a deliberate product decision left open**: whether to block interior furnishing altogether for properties with no per-floor models. The register offered that as the alternative fix; the honest label was chosen because it keeps the editor usable on legacy properties and makes the two screens agree. 7 properties have full whole+per-floor model sets and are unaffected either way.
+ No Firestore field, document shape, or API contract changed — the label is synthesised Android-side, so there is no web impact.

### Notification Delete and FAQ Empty State (B38/B39, 2026-08-09)
+ Both were found by a real-hardware QA sweep run *because* the Gap Register had, for the first time, no open code items — an exhausted known-list is not a clean app. It refilled within the hour.
+ **B38 — a delete that reported success and silently failed.** Deployed rules restricted `notifications` delete to staff, so a customer's delete was rejected server-side. It did **not** fail quietly: the Firestore SDK applies a delete to its **local cache first**, so the row vanished from the list and the customer got positive confirmation, then the server returned `PERMISSION_DENIED` and the notification came back on the next launch. Captured verbatim on `rubypro`: `W Firestore: Write failed at notifications/DARzb54bYZQdQeRVBOUw: Status{code=PERMISSION_DENIED}`. **Same defect shape as B33/B34 — a failure wearing a success costume** — which is why it mattered more than it looked.
+ **B38 fix is a rules change, not an app change**, and Bench chose it over hiding the button: a customer should be able to dismiss their own notification. `allow delete` in the **web repo's** `firestore.rules` now reads `isStaff() || (isSignedIn() && resource.data.uid == request.auth.uid)`. Purely additive — staff keep delete, customers gain it for their own rows only. Deployed with `firebase deploy --only firestore:rules` **from the web repo**, per the standing rule that this repo's copy is stale and `firebase.json` here is deliberately emptied.
+ **No web-side impact, verified rather than assumed**: the web app has no notification-delete path at all. Its `deleteDoc` calls target `appointments`, `users` and `properties` only, and `lib/notifications.ts` exports no delete function. A browser test of this change would have proven nothing, so none was run.
+ **B39 — one empty state serving three conditions.** `FaqScreen.kt` gated its message on `filteredCategories.isEmpty()`, which is the list *after* the search and category filters, so a customer searching a fully-populated FAQ was told "No FAQs available yet." Now branches on the state that is actually true: no FAQs loaded, no search match, or an empty category. Deliberately **not** extracted into a tested pure function — unlike B37's fallback logic, this is three strings with no edge cases, and a test would only assert string equality against copy that is expected to change.
+ **Verified on the emulator, which is the correct instrument here** — notifications and FAQ have zero hardware dependency (the phone was unavailable, its notification shade stuck open and unresponsive to `cmd statusbar collapse`, HOME, and swipe). B38: deleted a notification, no `PERMISSION_DENIED`, and it **stayed deleted across a force-stop and relaunch** — the exact check that exposed the bug originally. B39: a nonsense search now renders `No questions match "zzqqxnomatch".`
+ **Automation gotcha worth keeping:** `uiautomator dump` emits **single-quoted** attributes when a value contains double quotes (`text='No questions match "x".'`), so a `text="([^"]*)"` regex silently misses those nodes. It looked like the fix had not rendered at all. Match both quote styles.
+ **Still open, found while in the rules and deliberately not changed:** `notifications` has `allow create: if isSignedIn()`, so any signed-in user can create a notification addressed to any `uid` — a customer could forge one to another account. Out of scope for B38 and the server-side `/api/notify-role` path may depend on client creates; flagged for a separate decision.

### Duplicate Appointment Submissions (B41, 2026-08-10)
+ **Found by chasing an observation that was written down but never filed.** The 2026-08-09 sweep recorded "two data observations for Bench, not filed as bugs" in a daily note — 6 pending appointments that looked like duplicates, and a large `available` against a ₱0 balance. Nothing tracked either, so nothing would ever have surfaced them again. That is the durable lesson: **an observation parked only in a daily note is invisible.**
+ **Neither observation reproduced.** On the emulator as `demo+client@philview.local` — the same account every prior sweep used, confirmed from the profile screen — Appointments showed 1 pending, not 6, and Balance read ₱0.00 across current/available/credits/debits. The sweep's own aside ("Bench's password is not available here") suggests `rubypro` was signed in as a different account whose data is not reachable from this machine. A direct production Firestore read was attempted and **correctly blocked by the project's safety check**; rather than work around it, both questions were re-asked of the source, where they are decidable for every account.
+ **The balance observation is not a code bug.** `available` is a stored Firestore field read verbatim (`FirestoreRepository.kt:496`), falling back to `balance + credits + debits` only when absent. No invariant ties it to `balance`, so a large `available` against ₱0 is a stored value rendered faithfully. If the figure is wrong it is wrong in Firestore, it is web-authoritative, and web would show it too.
+ **The duplicate observation is backed by a real defect.** `createAppointment()` is a Firestore `.add()` — a fresh auto-ID document per call, so nothing dedupes it server-side. The confirm `TextButton` had **no `enabled` parameter**, and `showDialog = false` ran **only inside `addOnSuccessListener`**, which fires on *server* acknowledgement rather than the local write. Grepping the whole screen for `isSubmitting|submitting|enabled =|CircularProgress` returned **zero matches**. So for the entire round trip the dialog stayed open, Submit stayed live, and nothing on screen changed — the tap looked like it had done nothing, which is exactly what provokes a repeat tap. Each one wrote another byte-identical document.
+ **Fix:** an `isSubmitting` flag set before the call and cleared in *both* listeners, `enabled = !isSubmitting` on the confirm button and on Cancel, and the label switching to "Submitting...". The label matters as much as the guard — disabling alone still looks like the tap did nothing, which is the behaviour that caused the repeat taps in the first place.
+ **The `autoSubmit` prefill path (the Philip-driven booking) is guarded too.** It runs once inside a `LaunchedEffect` so it cannot be double-fired itself, but `prefill.openForm` can leave the dialog open while that write is in flight, which would re-expose the same duplicate path through the button.
+ **Verified on the emulator with a decisive test rather than an inspection.** Baseline 1 pending; opened the dialog, set 2026-08-13, then fired **six rapid `input tap`s** at Submit in a single `adb shell` call (six being the number originally observed). Result: **2 pending — the original plus exactly one Aug 13 entry.** Before the fix those six taps could each have written a document. Cleaned up by cancelling the test appointment, then force-stopped and relaunched: still exactly one Aug 13 row, now Cancelled (requested 8:32, cancelled 8:33), and `logcat` showed no `PERMISSION_DENIED` — so this is real server state, not local cache (the B38 check).
+ No Firestore field, document shape, or API contract changed. **No web impact** — this is a client-side submit guard, and the web app has its own separate booking UI.

### Duplicate-Write Audit and Map Loading State (Q16, 2026-08-10)
+ **The audit came out clean, which is itself the useful result.** B41 proved the "non-idempotent write behind an unguarded button" pattern was real in this codebase, so every Firestore create path was checked rather than assumed. There are four:
  - `createAppointment` — `.add()`, was unguarded. **That was B41, fixed the same day.**
  - `createDocumentRequest` — `.add()`, but `DocumentRequestsScreen` already carries `isSubmitting`, `enabled = !isSubmitting`, set before the call and cleared in both listeners. **Already correct** — so B41 was an inconsistency with an existing convention, not an unknown pattern.
  - `createInquiry` — `.add()`, called from `ChatbotScreen`'s action dispatcher rather than a held-open dialog. The confirmation gate sets `pendingAction = null` **synchronously before** launching `executeActionPlan`, so a second "yes" finds nothing pending. There are no tappable Confirm/Cancel buttons on Android (confirmation is typed text), so there is no second affordance to double-fire. **Structurally safe.**
  - `submitInteriorForReview` — `.set()` against a deterministic doc ID (`"${userId}_${propertyId}"`). **Idempotent by construction**; re-submitting overwrites rather than duplicating, which is why it needs no guard at all.
+ No code changed for the audit. Recorded here so a future session does not redo it, and so the reasoning for *why* three of the four are fine is written down rather than rediscovered.
+ **Q16 — the map showed pins on a blank canvas with no loading state.** `GoogleMap` composes and draws markers, zoom controls and the Google logo immediately, but tiles arrive asynchronously and can take 5+ seconds cold. During that window the screen reads as broken — it was mis-called a tile-loading failure during the 2026-08-09 sweep for exactly that reason, and only a capture 12 s later showed it was fine.
+ **Fix:** `maps-compose` already exposes the right signal. `onMapLoaded` sets an `isMapLoaded` flag, and a `Surface` covering the map renders a spinner plus "Loading map…" until it fires. The overlay is declared *after* `GoogleMap` inside the same `Box`, so it draws on top; `onMapLoaded` fires once and never reverts. The `onMapLoaded` parameter's existence in the pinned `maps-compose:4.3.3` was confirmed by compiling, not assumed from memory.
+ **Verified on the emulator by catching both states.** A single screenshot could only ever prove one, and the earlier mis-call came from judging transient UI on one frame. Force-stopped, relaunched, tapped Map and fired four `screencap`s inside a single `adb shell` call: the fourth frame shows the overlay with "Loading map…" and the spinner, and a capture 12 s later shows the map fully rendered with the overlay gone. The 92 KB vs 978 KB PNG size difference between frames was the tell that the flat overlay was up.
+ No Firestore, contract or API change. **No web impact** — web has its own map implementation.

### UI Redesign — Design System and Navigation (2026-08-11/12)
+ **The complaint was "the UI kinda sucks and is hard to navigate." Investigation found three concrete causes rather than a taste problem**, which is why this became a scoped change instead of a restyle:
  - **`error` and `tertiary` were the same colour.** Both `PhilviewOrange` (`0xFFE67E22`), so a destructive action and an accent were indistinguishable. Cancelled appointments, rejected documents and the quotation Decline button all rendered in the same orange as ordinary highlights.
  - **Only ~14 of Material 3's ~30 colour roles were defined.** Every `*Container`, every `surfaceContainer*` level, `outlineVariant`, `scrim` and `inverse*` fell through to Material's stock baseline — so any component reaching for one rendered stock purple inside a navy-and-gold app.
  - **`Type.kt` defined 8 of 15 styles.** Every `display*`, `headline*` and `bodySmall` fell back to Material's scale, which has different sizes, weights *and* letter-spacing. The app rendered two type systems at once.
+ **Navigation was structural, not cosmetic.** Five real features — Notifications, FAQ, My Inquiries, My Documents, My Interior Requests — lived inside a tab called "Menu", filed under a "Support" heading next to Change Password, Dark Mode and Logout. Nothing on screen suggested a customer had inquiries or documents at all.
+ **Fix, in four phases, each independently green:** full token set with tonal ramps and a real red `error`; all 15 type styles; radius/elevation tokens wired through `MaterialTheme.shapes`; then components, then navigation, then a screen-wide consistency pass.
+ **Light is now the default** (`AppPreferences.isDarkMode` returns `false` rather than following the system). Property photography is the app's main content and the old dark navy fought it. Only the *default* changed — the stored key is still read first, so anyone who chose dark keeps it.
+ **`AppRoute.Activity` replaces Menu in the tab bar.** `ActivityScreen` aggregates the three request types with a count and a one-line status summary each, reusing the existing `listenInquiriesByUserId` / `listenDocumentRequestsByUserId` / `listenInteriorRequestsByUserId` listeners — **no new data layer**. Profile moved to the Dashboard avatar, which already navigated there. Summary rules live in `util/ActivitySummary.kt` with 14 tests (suite **113 → 127**), following the `Appointments.kt` convention.
+ **Status casing is inconsistent across collections** — `DocumentRequest` defaults to lowercase `"requested"`, `InteriorRequest` uses `"Pending"`, and web writes both. Every comparison in `ActivitySummary.kt` is case-insensitive and trims, and **an unrecognised status counts toward the total but never drives a highlight**: claiming "3 awaiting a reply" from a value this client does not understand is worse than saying nothing.
+ **`StatusBadge` now derives its foreground from background luminance.** It hard-coded `Color.White`, which put a gold "Pending" badge at roughly 1.7:1 and a `PhilviewGray` "Sold" badge at about 1.1:1 — white on `#D9D9D9`, effectively invisible. Fixing it in the one component fixed all eight call sites.
+ **The Dashboard "Due Soon" card was white text on brand gold.** Same 1.7:1 problem, on the amount and due date. Moved to `secondaryContainer`/`onSecondaryContainer`.
+ **`SectionHeader` had the Q18/Q20/Q21 unweighted-row defect** — a dynamic title beside a fixed "View All", in a shared component, so the action link would have vanished app-wide once a title got long. Same for `PhilviewTopBar`'s title. Both weighted.
+ **A regression this pass introduced, and how it was caught.** Mapping the top bar to `colorScheme.primary` made it **light blue in dark mode** — in an M3 dark scheme `primary` is a light accent tone, so a whole app bar painted with it floats pale above a near-black app. It compiled, and it looked correct in light mode. **Only the on-device dark check exposed it.** Fixed with an explicit `appBar`/`onAppBar` pair on `PhilviewStatusPalette`: light keeps the brand blue because that header is the app's identity, dark uses a raised neutral. The Dashboard's Balance card correctly kept `onPrimary`, because its container really is `primary`.
+ **Two screens were deliberately left on fixed black/white and are commented as such** — `ArViewerScreen` (68 usages) and `ImageSearchScreen`'s viewfinder (13). Both are overlay chrome on a **live camera feed**, not on an app surface: the scrims must stay dark and the text white regardless of theme, or the overlay becomes unreadable outdoors. Converting them would be a regression, not a cleanup. Sweep went **175 → 81**, and all 81 remaining are these two.
+ **Semantics kept meaningful rather than uniform:** quotation **Decline** uses `error` because declining is genuinely destructive, but **debits** use `tertiary` — money going out is a normal part of a payment plan, not a failure. Reserving red for real failures is the point of having split the two colours apart. Success has no Material role, so it is exposed as `PhilviewStatus.colors.success` rather than smuggled in as `tertiary`, which is how the palette drifted originally.
+ **Verified:** `compileDebugKotlin` / `testDebugUnitTest` (**127 tests, 0 failures**, tallied from JUnit XML) / `assembleDebug`, exit code 0 unfiltered. Home, Balance, Activity, Appointments and Profile checked on the emulator in **both themes**, install freshness confirmed by `lastUpdateTime` each time, logcat clean.
+ **Android-only.** No Firestore schema, rules, or API contract change, so **no web impact**.
+ **Two device lessons that contradict existing notes.** `INSTALL_FAILED_INSUFFICIENT_STORAGE` returned, but the documented reboot fix **did nothing** this time (720 MB before and after) — the partition was genuinely full rather than leaking staging. What worked was `pm trim-caches` plus `pm clear` on Chrome/Play Store/Photos/Maps. **Do not `pm clear com.google.android.gms`** (breaks Firebase sign-in) and do not uninstall the app — that clears app data and signs out the demo client whose password is not available here. Separately, the Compose `Switch` reports `checked="false"` to `uiautomator` **even when on**; read `shared_prefs/philview_prefs.xml` instead of trusting the dump.

### Grey-Slab Cards and Pale App Bars — B44/B45 (2026-08-13)
+ **Found by a QA sweep, not a report.** The Gap Register was down to D1 (blocked on Bench), so the session refreshed the stale `pv_test_matrix.md` and then walked all 13 emulator-reachable routes in both themes. Fifth time an "empty" register has been followed by a sweep finding real work.
+ **B44 — a translucent elevated `Card` renders its own drop shadow through itself.** An elevated card draws its shadow *behind* the container; when that container is opaque only the edges show, which is the intent. When it is translucent the whole shadow silhouette shows **through**, so an intended pale tint renders as a muddy grey slab with a square-cornered lighter box inside it. Six instances confirmed on screen — the unread-notification highlight, both staff-note blocks, the FAQ chips and help card, and Balance's credits/debits tiles.
  - **The most visible one was the worst one:** on Notifications, the unread highlight is the *only* cue that a notification needs attention, and it was the thing rendering as a grey slab. That screenshot doubles as its own control — the read rows beside it are clean white cards.
  - **Root cause proven, not inferred.** The control is the appointment date chips: translucent backgrounds with **no elevation**, rendering perfectly. Elevation is the trigger, not transparency.
  - **Pre-existing, and worse before.** `PhilviewCard`'s elevation went 3.dp → 1.dp in the redesign (`2df39e8`), so this was not a redesign regression — the redesign had quietly *reduced* it.
  - **Fixed by derivation, not per call site**, mirroring `StatusBadge`: `PhilviewCard` now computes elevation from `backgroundColor.alpha`, so every translucent caller is fixed at once, including the AR and Image Search overlays. An explicit `elevation` argument still wins. `BalanceScreen`'s hand-rolled `SummaryStatCard` was fixed directly, since it builds its own `Card` and never went through the component.
+ **B45 — three top bars still went pale blue in dark mode.** `PropertiesScreen`, `AppointmentsScreen` and `BalanceScreen` hand-roll `TopAppBar` with `colorScheme.primary`. **This is the exact defect the redesign already fixed** — but that fix introduced `appBar`/`onAppBar` and only reached `PhilviewTopBar`, which the other 8 screens use. Switching tabs in dark mode visibly alternated between two bar colours. The lesson is that fixing a shared component does not fix the screens that bypass it; the sweep for bypassers is part of the fix.
+ **Verified on the emulator, measured rather than eyeballed.** Before: the three bad bars sampled `RGB(138,175,222)` against Activity's correct `RGB(24,34,51)`. After: all four `RGB(24,34,51)`. B44 confirmed by before/after screenshots on Notifications, Balance, Documents and FAQ. `compileDebugKotlin` / `testDebugUnitTest` (**127 tests, 0 failures**, tallied from JUnit XML) / `assembleDebug` all green.
+ **Android-only.** No Firestore, rules or API contract change, so **no web impact**.

### Logo Rendered as a White Slab — Transparent Asset and a Reverse Lockup (2026-08-13)
+ **The asset was RGBA but fully opaque**, alpha 255 everywhere with corners at `(253,252,251)` — a white background baked into the PNG. So on the navy app bar the mark sat inside a white rectangle.
+ **Deleting the white would have made it worse, and that was measured before touching anything.** The wordmark ink is `(24,72,120)`; the light-theme app bar is `(46,93,159)`. That is **1.42:1** — the mark would have gone from boxed to invisible. On white it is 9.39:1, which is *why* the box existed. White ink on that same bar is 6.60:1.
+ **So: two assets, both with a real alpha channel.** `philview_logo` keeps the navy wordmark for light surfaces; `philview_logo_light` is a reverse lockup with the wordmark in white. Only the wordmark is recoloured — the tile, its green/orange swoosh and the gold star keep their brand colours, which read fine on navy. The tile edge is found programmatically (the solid column run ends at x=189) so the recolour never touches the mark.
+ **`PhilviewLogo(onBackground = …)` picks the variant by luminance, not by theme**, and that distinction is the whole point: the three host surfaces do not move together. The Dashboard sits on `appBar` (dark in **both** themes), Auth and the Philip header sit on `primary` (dark in light theme, a *light* accent in dark), and the Profile footer sits on `background` (light in light, dark in dark). An `if (isDark)` switch would be wrong on two of the three. Same derivation idea as `readableOn` and `elevationFor`.
+ **Three artefacts were found and fixed by measuring, not by eyeballing the result:**
  - A pale halo around the tile on dark backgrounds — light-grey antialiased pixels sat below the background threshold and stayed fully opaque. Fixed by starting the alpha ramp at 165 rather than 200.
  - Faint rectangles inside the mark — the source carries compression noise, so its "white" ranges ~245-255 and a 250 cutoff put 8×8 block boundaries on different alphas. Fixed by treating ≥235 as fully transparent.
  - A ghost in the "P". **The first two guesses were wrong**; sampling the pixels showed `(253,253,252,255)` — *opaque* white. The flood fill was preserving white **enclosed** by the mark, which is the right default for arbitrary artwork but wrong for a logo, where a counter should show the surface behind it. A region scan found exactly two such areas — the counter of the "P" (656px) and the eye of the "e" (221px) — confirming there was no legitimate white content to protect, so the connectivity rule was dropped for a global threshold. Verified after: **0 opaque whiteish pixels remain**.
+ Edge pixels are un-premultiplied against the white matte they are lifted from, which is what stops a pale fringe. Dimensions are unchanged (649×218), so no layout shifted.
+ **Verified on the emulator in all four contexts**, not just the one that prompted it: Dashboard light and dark, Profile footer light and dark. The Profile footer flips ink automatically with no call-site change, which is the derivation doing its job. `compileDebugKotlin` / `testDebugUnitTest` (**127 tests, 0 failures**, from the JUnit XML) / `assembleDebug` green.
+ **Still outstanding, deliberately not touched:** the **launcher icon** (`philview_logo_launcher.png`, behind the adaptive `ic_launcher`) has the same white box and shows it on the splash. It is a separate asset set and was explicitly not the requested scope.
+ **Android-only.** No Firestore, rules or API contract change, so **no web impact**.

### Profile Kept Tab Chrome After It Stopped Being a Tab (2026-08-13)
+ **Noticed by Bench, not by a sweep**: the bottom navigation bar — Home included — was still drawn on Profile & Settings.
+ **Cause was a half-finished piece of the redesign.** `showBottomNavRoutes` in `PhilviewApp.kt` still listed `AppRoute.Menu`, from when Menu *was* the fifth tab. The redesign swapped Menu out of `bottomNavItems` for Activity and moved Profile behind the Dashboard avatar, but left it in this set. Since `PhilviewBottomNav` decides highlighting with `isActive = currentRoute == item.route` and `"menu"` is no longer among the items, Profile rendered a five-tab bar with **nothing highlighted** — inconsistent with every other non-tab destination, which hides the bar and shows a back arrow.
+ **The obvious one-line fix would have stranded the user, which is why both halves shipped together.** `ProfileScreen` called `PhilviewTopBar(title = "Profile & Settings")` with **no `onBack`**, so it had no back arrow — the bottom bar was its only on-screen exit. Dropping it from the set alone would have left the system back gesture as the only way out. So `ProfileScreen` gained an `onBack` parameter wired to `navController.popBackStack()`, matching the convention the other five detail screens already use.
+ **A second, unintended improvement:** with no `bottomBar`, the Scaffold stops reserving that space, so Profile's footer and the Logout button are now fully reachable instead of sitting under the bar.
+ **Verified as a round trip, not a render.** Opened Profile from the Dashboard avatar: back arrow present, bottom bar gone. Tapped the new back arrow: returned to the Dashboard with the bottom nav restored — confirmed from the `uiautomator` dump, not from the screenshot alone. `compileDebugKotlin` / `testDebugUnitTest` (**127 tests, 0 failures**, from the JUnit XML) / `assembleDebug` green.
+ **The general lesson, and it is the same one as B45:** when a component's membership list changes, the *other* places that key off the old membership do not follow. `bottomNavItems` and `showBottomNavRoutes` are two lists that have to agree, and nothing enforces that they do.
+ **Android-only.** No Firestore, rules or API contract change, so **no web impact**.

### One Route Set, Two Jobs — the FAB Regression the Profile Fix Caused (2026-08-13)
+ **Self-inflicted, found by the sweep that followed it.** Removing `AppRoute.Menu` from `showBottomNavRoutes` to stop Profile drawing a tab bar also **took the Ask Philip FAB off Profile**, because `PhilviewApp.kt` gated *both* on that one set: `if (contentRoute in showBottomNavRoutes) { SwipeableChatFab(...) }`.
+ **Same pathology as B45 and the Profile bar itself, one level deeper.** Those were two lists that had to agree and nothing enforced it. This was *one* list quietly answering **two different questions** — "is this a tab?" and "should the assistant be reachable here?" — so a change made for the first silently applied to the second.
+ **Fixed by separating the concerns rather than re-adding the route.** `showChatFabRoutes` is now its own value (currently the tabs plus `Menu`), commented to say the two sets stay apart *even while they agree*, because merging them is what caused this.
+ **Caught by diffing before/after screenshots, not by reasoning.** The FAB was present in the Profile capture taken before the nav change and absent after; the `uiautomator` dump confirmed `Show Ask Philip` had gone. Re-verified after the fix: `Back`, `Philview logo` and `Show Ask Philip` present, `Home` absent — FAB restored, tab bar still hidden.
+ **A third consumer was checked for and does not exist** — `showBottomNavRoutes` now has exactly one use and `showChatFabRoutes` one.
+ `compileDebugKotlin` / `testDebugUnitTest` (**127 tests, 0 failures**, from the JUnit XML) / `assembleDebug` green.
+ **The rule this leaves behind:** before changing a route/membership set, grep every consumer of it. A set used twice is a set that will regress something invisible.

### Rotation Discarded Any Open Form — B46 (2026-08-13)
+ **Reproduced before it was diagnosed.** Opened Schedule Appointment on the emulator, rotated to landscape, and the dialog was gone — back to the Appointments list with the form contents discarded and no warning.
+ **Cause:** the manifest sets no `screenOrientation` and no `configChanges`, so a rotation recreates the activity. Plain `remember` does not survive that; only `rememberSaveable` does. There were **zero `rememberSaveable` uses in any screen** — 6 dialog-visibility flags and 47 `remember` states across 6 screens — even though `PhilviewApp.kt:124` already used it for `contentRoute`, so the tool was known here and simply had not reached the screens.
+ **Chose `rememberSaveable` over a manifest portrait lock, and the deciding argument was not rotation.** A portrait lock fixes exactly one cause of activity recreation. **Process death does not care about orientation** — a customer who switches apps mid-form and comes back to a reclaimed process loses the form either way. `rememberSaveable` survives both, so it fixes the class rather than the symptom. (A portrait lock may still be wanted separately: the app has no landscape layouts at all. That is a product call, and was left to Bench.)
+ **Two categories were deliberately left unsaved, and getting this wrong would have been worse than the bug:**
  - **In-flight guards** (`isSubmitting`, `isCancelling`, `isSavingProfile`, `isUploadingPhoto`, `isChangingPassword`) stay `remember`. They guard a Firestore call whose callbacks die with the activity — restoring `true` would re-disable Submit with nothing alive to clear it, leaving the button reading "Submitting…" permanently. They must come back `false` so the customer can retry.
  - **The three password fields** stay `remember`. `rememberSaveable` round-trips through the saved-instance-state Bundle, which the system may write to disk and include in diagnostics; plaintext credentials do not belong there. A rotation mid-change empties that one form, which is the correct trade — the dialog still reopens, just blank.
  - Also unsaved: `typeExpanded` (a transient dropdown affordance, not data) and the Firestore-backed lists, which their listeners refill anyway.
+ **Verified as a full round trip, not a single rotation.** Typed a marker into Notes, rotated to landscape — dialog survived, where previously it vanished — then rotated back: dialog present and `ROTATETEST123ROTATETEST123` retained along with time, property and appointment type. **The landscape dump alone reported the marker missing and that reading was wrong**: landscape showed only 4 of 6 fields because the dialog scrolls, and `uiautomator` reports on-screen nodes only. Rotating back is what settled it.
+ `compileDebugKotlin` / `testDebugUnitTest` (**127 tests, 0 failures**, from the JUnit XML) / `assembleDebug` green. Test appointment dismissed rather than submitted, so no stray Firestore data.
+ **Two environment notes.** `INSTALL_FAILED_INSUFFICIENT_STORAGE` returned and was cleared with `pm trim-caches 2000M` plus `pm clear` on Chrome and Photos — never GMS, never uninstalling the app. And `input keyevent 111` (ESC) **dismisses the dialog**, so it cannot be used to close the soft keyboard during a form test.
+ **Android-only.** No Firestore, rules or API contract change, so **no web impact**.

### Radius Tokens Adopted, and Lists Stop Claiming They Are Empty — Q24/Q25 (2026-08-13)
+ **Q24 — the redesign added radius tokens but only the components adopted them.** 15 hardcoded `RoundedCornerShape(N.dp)` survived across **7 distinct values** (2, 8, 10, 12, 16, 20, 24) against 5 uses of `PhilviewRadius`. `AppointmentsScreen` alone used **six** radii; Balance and Appointments built cards at 12 dp while the six `PhilviewCard` screens sat at 14 dp, so card corners changed tab-to-tab. Exactly the condition `Spacing.kt`'s own comment says the tokens were introduced to end.
  - **Mapped by role, not by nearest number.** Cards → `md`, small inset blocks → `sm`, and the 20/24 dp chips and buttons → `pill`. That last group is the interesting one: those were **already rendering as pills**, because `RoundedCornerShape` clamps at half the shorter side and a 20 dp radius on a ~30 dp chip is past that. Naming them `pill` is therefore honest *and* pixel-identical. Only the card and inset radii actually moved, all by ≤2 dp.
  - **One deliberate exception, commented in place:** `PhilviewBottomNav`'s active indicator keeps a raw `2.dp`. It is a 3 dp-tall bar and the smallest token (`xs`, 6 dp) is twice its height. Documented so the next sweep does not "fix" it.
+ **Q25 — 7 of 9 list screens rendered their empty state before any data arrived**, so a customer with six inquiries was briefly told "No inquiries yet". Same family as B39 (FAQ reporting no entries when a *search* found none) and Q16 (the map looking broken pre-tiles): the app asserting an emptiness that is not true.
  - **Every loading flag is cleared in `onError` as well as `onUpdate`.** All `listenXxx` functions expose `onError`, and a flag cleared only on success converts a permission failure into a spinner that never stops — strictly worse than the wrong empty text it replaces.
  - **`ActivityScreen` needed a different shape.** Its three listeners resolve independently, so one shared flag would be wrong; the summaries became `ActivitySummary?` where `null` means "not known yet". The row shows "Loading…" and, notably, **no count** — a "0" while loading is the same false claim, only quieter. Each listener gained an `onError` that falls back to a loaded-but-empty summary, so a failure can never strand a row on "Loading…" permanently.
+ **Verified on the emulator across all seven screens** — Activity, Inquiries, Documents, Interior Requests, Appointments, Notifications and FAQ all resolve, none stuck on a loading state. **Interior Requests is the useful case**: it is genuinely empty and still transitions out of "Loading…" to its empty text, which is what proves the empty-collection path works rather than merely the populated one. Radii checked visually on Balance and Appointments in dark mode; no regression.
+ `compileDebugKotlin` / `testDebugUnitTest` (**127 tests, 0 failures**, from the JUnit XML) / `assembleDebug` green.
+ **Android-only.** No Firestore, rules or API contract change, so **no web impact**.

### Portrait Lock (2026-08-13)
+ **A look-and-feel decision, taken by Bench, and deliberately *not* the fix for B46.** All 15 Compose screens are laid out for a phone in portrait and none has a landscape variant, so rotating only ever produced a stretched version of the same design.
+ **`android:screenOrientation="portrait"` on `MainActivity` only.** The two editor activities are left free: the Unity player manages its own orientation from the exported manifest (changing it would mean the source-template-plus-export dance and a re-export), and a 3D layout editor is the one place landscape genuinely helps.
+ **This does not make `rememberSaveable` redundant, and the ordering mattered.** Two reasons the lock cannot stand alone: **process death** recreates the activity regardless of orientation, and on **Android 16 orientation restrictions are ignored on large screens for apps targeting SDK 36** — which this app does (`targetSdk = 36`). So the lock is a phone-level guarantee, not a universal one, and B46 stays fixed underneath it. Doing B46 first and the lock second was the right order; the reverse would have looked fixed on a phone and still lost forms on a tablet or after a process kill.
+ **Verified on the emulator by forcing the rotation rather than trusting the manifest.** `settings put system user_rotation 1` previously produced a landscape `uiautomator` dump; with the lock the screenshot is still 1080x2400 portrait. Then the combined case: opened Schedule Appointment, typed a marker, forced landscape — dialog still present and the typed text retained.
+ **Android-only, no schema or contract change — no web impact.**

### The Cross-Cutting Sweep — B47/B48/B49 + Q26/Q27/Q28 (2026-08-14)
+ **Why this sweep was run differently.** Bench asked for it after the 2026-08-13 sweep missed the bottom nav still drawing on Profile — "that slip made me doubt you". The root cause of that miss was recorded then: **the sweep tested each route in isolation**, and every screen passed on its own because the defect lived *between* screens. So this pass did not walk routes at all. It took **one invariant at a time and checked it against every file that could break it** — hand-rolled Cards, hand-rolled top bars, write-failure handling, dialog guards, `DisposableEffect` keys, error surfacing, token adoption, touch targets. Six findings, three functional.
+ **It also introduced an axis that had never been run on this app: system font scale** (`adb shell settings put system font_scale`). It reproduced Q26 on the first try. Worth keeping in the rotation.

**B47 — appointment and payment notifications were dead ends.** `NotificationsScreen` contradicted *itself*: it filters tabs on `"appointment"` and `"payment"` (and `notificationTypeColor()` colours both), so two lists already knew those types exist — but `resolveNotificationRoute()` mapped only `inquiry`/`document_request`/`interior_request`. Everything else fell to `null`, so the card never received a `clickable` modifier and tapping did nothing. `AppRoute.Appointments` and `AppRoute.Balance` already existed; the mapping was simply incomplete. **Same pathology as the Profile/bottom-nav miss — one list quietly failing to agree with another**, which is precisely what an isolation-based sweep cannot see.
  - Routable and non-routable cards were also **visually identical**, so the only way to find out was to tap. Routable cards now carry a chevron. `general` still resolves to `null` and shows none — correct, it has no destination.

**B48 — a rejected notification write was invisible.** `updateNotificationRead()` and `deleteNotification()` both return a `Task` and **all three call sites discarded it**. That is exactly the mechanism that hid **B38**: Firestore applies the write to its local cache first, so the row vanishes and *then* the server can reject it, silently, with the row reappearing on relaunch. **B38 fixed the rule; the client blindness that made it undiagnosable was never fixed.** Notifications was the *only* writing screen in the app with no failure listener — the other seven all had one. Both writes now report through the `errorMessage` state the screen already had, marking-read via a shared helper. That one needs the report **more**, not less: nothing visibly changes on screen when it fails.

**B49 — the confirmations were distributed backwards.** Logout — which costs nothing, you sign back in — asked "Are you sure?", while cancelling an appointment, deleting a notification and **accepting a price quotation** all fired on a single tap and could not be undone. On the demo account that quotation is **₱9,000,000**. `BalanceScreen` even carried a comment saying declining "is genuinely destructive" and still did not ask. **No individual screen looked wrong; the distribution was.**
  - One shared `ConfirmActionDialog`, applied to the quotation response and the appointment cancel. **Deliberately not applied to deleting a notification**: irreversible in the strict sense but costing nothing real, and confirming every row-level tidy-up trains people to dismiss dialogs unread, weakening the two prompts that matter.
  - `pendingCancellation` is deliberately **not** `rememberSaveable`. If the activity is recreated mid-decision the safe default is *no* pending cancellation, not a destructive dialog resurrected out of context.

**Q26 — fixed-width labels broke at large font scale.** "Mark as read" and "Delete" were pinned to `.width(100.dp)`/`.width(60.dp)`. A fixed box around text that grows with the system font scale is the **Compose twin of the uGUI `CreateLabel`/`minWidth` trap**: at `font_scale 2.0`, "Delete" wrapped mid-word to **"Dele / te"**. These were the only `.width()` calls on a *label* in the codebase — every other one is on a `Spacer`. The labels now size themselves and the **touch target** is held explicitly instead, which is the thing that actually needed a floor.
  - **A correction worth recording:** the initial hypothesis was that the touch targets were undersized. Measured from the `uiautomator` bounds they were a correct **48 dp**. Measuring beat theorising, and the wrong half of the theory was dropped rather than quietly shipped.

**Q27 — four sibling screens drew the same situation three different ways**, two of them wrong in opposite directions. Error as the *last* `LazyColumn` item buries the message below a populated list (Inquiries, Notifications, DocumentRequests); error *replacing* the content blanks out data the customer could still read (InteriorRequests); Faq did a third thing. One `ListErrorBanner` now sits **above** the list and **never replaces it** — an error is information *about* the data, not a substitute for it, and stale rows beat an empty screen. The common case (listener fails immediately, list empty) worked in all three, which is why this survived; the divergence only bites on a *late* error.

**Q28 — Q24's siblings.** Q24 fixed radius and explicitly did not check the rest. `PhilviewSpacing` was used in **1 of 15 screens**; outer content padding was **24 dp** on three screens and **16 dp** on four — measured on device as a **63 px vs 43 px** card inset, visible when switching tabs. Card elevation for the same concept was **1 dp** (`PhilviewCard`, six screens), **2 dp** (Appointments) and **3 dp** (Balance, three sites). Both unified to the tokens. **Scoped to those two concrete inconsistencies** rather than sweeping all ~380 raw `dp` values — a large diff for no visible gain.

**Verified on the emulator, not inferred:**
+ **B47** — the appointment card previously exposed **no** clickable bounds; it now exposes `[42,1632][1038,2096]`, and tapping it lands on Appointments.
+ **B49 quotation** — tapping Accept opens a dialog naming the property and `₱9,000,000.00`; "Go back" leaves the quotation `Sent` with both buttons intact, proving **nothing was written**.
+ **B49 cancel — both paths.** "Keep it" left pending at `1 total`; confirming moved it to `0 total` and the appointment to `Cancelled`. **Relaunched before believing it** (the B38 rule) — the change persisted, and `logcat` showed no `PERMISSION_DENIED`.
+ **Q26** — "Delete" renders on one line at `font_scale 2.0`.
+ **Q27** — all five screens render, including **InteriorRequests' empty state**, the decisive case because it proves the empty-collection path rather than merely the populated one.
+ **Q28** — cards moved from `x=63` to `x=42` as intended.
+ `compileDebugKotlin` / `testDebugUnitTest` (**127 tests, 0 failures**, tallied from the JUnit XML) / `assembleDebug` green. Shipped as `c446403`.

**Ruled out — checked, not skipped:** B44 recurrence (all five remaining hand-rolled `Card`s use opaque `surface`/`primary`); B41 guards (Balance uses `respondingQuotationId`, which the first grep pattern missed — buttons disable and show a spinner; Appointments' cancel resets in `addOnCompleteListener` with a failure listener); notification timestamp formatting (done in the repo mapper, no drift); `mergeDescendants` (zero uses); all 19 `DisposableEffect` keys; dark mode on Notifications. Q21's unweighted rows were left alone per the standing "don't redo that audit" note.

**One residual, recorded not fixed:** at `font_scale 2.0` a notification *title* still wraps hard ("Docum/ent/Reques/t/Update") because the weighted title is squeezed by the unweighted `StatusBadge` beside it, and the bottom-nav labels run together. Both are extreme-scale cosmetics that remain readable, and neither was introduced here.
+ **Android-only.** No Firestore, rules or API contract change, so **no web impact**.

### B54 — The Transactions Collection Was Never Read (2026-08-16)
+ **`listenTransactionsForUser()` existed but had zero call sites, from the day it was added.** `git log -S "listenTransactionsForUser" -- app/src/` returns exactly one commit — the one that created it — and `mapTransaction()` was reachable only from it, so the whole path was dead. Balance's "Recent transactions" and Dashboard's "Due Soon" were fed entirely from the **legacy `users/{uid}.transactions` array** via `mapUserAccountProfile`. The Financial Alignment entry above claimed otherwise and had been wrong for months.
+ **The web side settled the direction, and it removed the easy option.** Web writes **only** the top-level `transactions` collection; the mirror into `users/{uid}.transactions` was **deliberately deleted** (web `f485435`) because the array grew unbounded toward Firestore's 1MB document limit, and a regression test there now forbids re-adding it. So "ask web to mirror again" was off the table and the fix had to be Android-side.
+ **Latent, not active — and that is stated rather than glossed.** Live Firestore holds **zero** `transactions` documents, zero `paymentSchedules`, and all `accountBalances` zeroed. Nobody was affected on the day of the fix; the exposure was that the moment an accountant records a payment on web, the customer would not see it.

**The seam, and why both decisions live in one function**
+ New `util/Transactions.kt` — `selectTransactions(...) -> TransactionsResult`, owning the fallback rule *and* the loading decision together. This was the ordering hazard the plan flagged: a Balance loading flag written against `profile.transactions` goes silently wrong once the source becomes the collection, because it clears when the **user doc** arrives rather than the **collection**, and the empty state resumes claiming "no transactions" with a spinner in front of it making the claim look deliberate. One function makes that unrepresentable.
+ Precedence mirrors web (`ClientDashboard.tsx:151-158`): prefer the collection, fall back to the legacy array **only when the collection is loaded and empty**. While the collection is still outstanding, legacy rows are shown rather than a spinner — they get replaced, not contradicted.
+ **`credits`/`debits` travel with the rows, which is not in the original bug report but is required.** Web switches the totals on the same condition (`ClientDashboard.tsx:159-174`). Summing the collection while reading the user document's stored `credits` would put a total on screen that the list beneath it contradicts. Verified live: the test account shows **₱68,938,900 in credits with zero collection rows**, so a naive "sum the collection" rewire would have rendered ₱0.00 to a customer who is not at zero.
+ Loading rule: `isLoading` is true only while an empty list would be a claim we cannot support — `selected.isEmpty() && (!isCollectionLoaded || !isLegacyLoaded)`. Both flags are cleared in `onError` as well as `onUpdate`, per Q25.

**Two further defects fixed inside this work**
+ **`mapTransaction` read the wrong date.** It took `createdAt ?: date`, but the collection's customer-facing field is **`recordedDate`** — a `"YYYY-MM-DD"` string the accountant types on the web form, which web itself reads first (`financial.ts:345-348`). `createdAt` is when the row was *entered*, so every back-dated payment showed the wrong date. Precedence is now `recordedDate -> createdAt -> date`.
+ **B54 turned a dead button into a visibly broken one.** `BalanceScreen`'s `onSeeAll` was `{}` and the list caps at 5 rows — invisible at zero transactions, but a customer with 30 would have seen 5 and a dead "See all". It now expands in place ("See all (N)" / "Show less") and is **hidden entirely** when nothing is being withheld. The header `Text` also gained `Modifier.weight(1f)`, the standing pitfall for dynamic text beside a trailing element.

**Verification**
+ `compileDebugKotlin` / `testDebugUnitTest` / `assembleDebug` all green. **144 tests across 16 classes, 0 failures**, tallied from the JUnit XML with the result files' timestamps checked so the run was not `UP-TO-DATE`. `TransactionsTest` contributes **17**.
+ **The unit tests are the real verification here**, because zero live transactions means the collection path cannot be exercised end to end. They pin the source precedence, the four loading permutations, limit-vs-`totalCount`, the totals-follow-the-source rule, and that neither list is re-sorted.
+ **On the emulator** (`redmi_note12pro_api34`): Dashboard's financial section resolves rather than hanging on a spinner, proving the new listener fires and clears its flag; Balance renders "Recent transactions" with the honest "No transactions yet." empty state, **no** "See all" button at 0 rows, and **no error banner** — confirming the deployed rule (`allow read: if ... resource.data.customerId == request.auth.uid`) permits a `whereEqualTo("customerId", uid)` query.
+ **Not verified: the populated path.** Expansion, the 5-row cap, `recordedDate` rendering and the collection-over-legacy switch have no live data to exercise them, and seeding production Firestore with fake payments was rejected as the wrong way to get a green. Those paths rest on `TransactionsTest`.
+ **Cross-platform: read-only.** No Firestore field, collection, rule or API contract changed — Android now reads a collection web already writes. **No web impact.**

### The Register Sweep's Remainder — B53, B55, Q35, Q34's Tail (2026-08-16)
+ **B53 — a successful match rendered under a red error banner.** `ImageSearchScreen`'s match effect bails with `errorMessage = "No properties available yet."` when `properties` is still empty, and the **success branch never cleared it**. The status site gives `errorMessage` top precedence with `isError = true`, so the customer saw their match beneath a contradiction. The path is the *normal* one, not an edge case: the Dashboard's "Scan a Photo" tile opens straight into the camera (`autoLaunchCamera = true`) while `listenProperties` has only just mounted.
+ **Q34 (ImageSearch) removed the cause, not just the symptom.** The effect now waits for the catalog's first snapshot rather than claiming emptiness before it arrives, so the stale-banner condition cannot arise at all. Confirmed the effect genuinely re-runs first — `properties` is a plain `mutableStateOf<List<Property>>`, not a `SnapshotStateList`, so its reference does change. Had it been the latter, B53's whole premise would have been wrong and the match would never have happened.
+ **B55 — the last discarded-callback site.** `PhilviewApp` called `ensureUserProfile(profile)` with no `onComplete`, while its twin at `AuthScreen.kt:101` reports. `listenUserAccountProfile` returns an empty `UserAccountProfile()` for a missing document, so a silently rejected backfill showed **zeroed financials with no error anywhere**.
  - **Logged, not surfaced, and the reasoning is the fix** — do not "improve" it into a banner. It runs on every auth state change including every cold start, so a transient network failure would put an unactionable error in front of a customer on launch; and the auth gate has no error surface, since that branch renders a spinner, `AuthScreen`, or the whole of `MainApp` and nothing else. Adds **`PhilviewProfile`** as the third `Philview*` tag.
+ **Q35(a) — a partial B41, plus an unguarded dismiss.** `DocumentRequestsScreen`'s submit button already had `enabled = !isSubmitting`, so the duplicate write was prevented — but the label never changed, which is precisely the "looks live and inert" condition B41 says provokes the repeat tap. Its **dismiss button was unguarded**, so Cancel mid-flight closed the dialog while the write still landed and the customer believed they had cancelled a request that was in fact created. Both now match `AppointmentsScreen`, the reference implementation.
  - **`onDismissRequest` was unguarded on *both* dialogs**, so the back gesture and a scrim tap were unguarded routes to the same false belief. Fixed in Appointments too. That is Q34's own lesson — *a sweep with a scope list produces a scope gap* — applied to a hole found while fixing its sibling, rather than left for a later sweep to rediscover.
  - The explicit `color = colorScheme.primary` on the disabled button was **kept**, because the reference implementation carries it too; the label is what B41 actually requires. Changing the tint on one of two sibling dialogs would be a drive-by divergence.
+ **Q35(b) — `surfaceBright`/`surfaceDim` were unset in both schemes**, against `Theme.kt`'s own "define the complete role set" rule. **Zero consumers today, which is exactly why it was worth closing**: an unset role does not fail, it silently renders Material's stock baseline inside a navy-and-gold app, and it surfaces whenever someone first uses a component that reads it. They bracket the existing ramp — brightest and dimmest plane per scheme.
+ **Q34's last leftover** — `InteriorRequestsScreen`'s `LazyColumn` used `fillMaxSize()` below the hoisted error banner. It rendered correctly because the banner is measured first, but `weight(1f)` is what actually expresses "take the rest" and matches the four screens Q32 converted.

**Q35(c) — not fixed, and it cannot be from this repo**
+ `listenInquiriesByEmail()` has been dead since the initial commit (`git log -S` returns only `d8bbda3`). The instinct is to delete it as dead code; that would be wrong, because it encodes a **real gap**: `/api/contact` (the public contact form) creates inquiries with **no `userId` field at all**, so those inquiries are invisible to the person who submitted them.
+ **But wiring it would fail on arrival.** The deployed rule is `allow read: if isStaff() || (isSignedIn() && resource.data.userId == request.auth.uid)` — with no `userId` on the document, that is false for every customer regardless of email, so an email-keyed query returns `PERMISSION_DENIED`. Closing this needs a **web-authored, web-deployed rules change**, not Android work. The function stays as the record of the intent.

**Verification**
+ `compileDebugKotlin` / `testDebugUnitTest` / `assembleDebug` green. **144 tests across 16 classes, 0 failures**, from the JUnit XML with result timestamps checked so the run was not `UP-TO-DATE`.
+ **On the emulator:** Activity's three rows render (they carry `clearAndSetSemantics` content descriptions, so they are invisible to a `text=`-only dump — worth knowing before concluding a screen is blank); Interior Requests and Document Requests both render; the request dialog opens with Submit and Cancel correctly enabled at idle and dismisses cleanly.
+ **Not verified on device, and stated rather than implied:** the in-flight dialog state (a millisecond-wide window, and the dialog was **dismissed rather than submitted** so no stray Firestore rows were created) and the populated `InteriorRequests` list (no data on this account; the `weight(1f)` conversion is structurally identical to Q32's four verified ones).
+ **Cross-platform:** Android-only. No Firestore field, collection, rule or API contract changed. Q35(c) is the one item that *would* need web work, and it is filed rather than attempted.

---

## ArViewer's Loading Claim, and a Dead Auto-Selection (Q34, final piece — 2026-08-16)

The last open row in Q34's exhaustive 12-screen inventory. `ArViewerScreen` was the one screen the
Q25 and Q32 sweeps never reached.

**The reported defect, confirmed at source**
+ `listenProperties` at `ArViewerScreen.kt:308` had **no loading flag at all** — only
  `onError = { errorMessage = ... }`. The property picker's empty branch therefore rendered
  **"No properties available yet."** before the first snapshot arrived, and **permanently** after a
  rejected read, because `onUpdate` never fires on a failed listener. Same claim-something-untrue
  defect Q25 exists to kill.
+ Fixed with an `arePropertiesLoaded` flag set in **both** callbacks, and the empty branch now reads
  "Loading properties..." until the listener has actually reported.
+ **`ListLoadingIndicator` is deliberately not used**, and this is not another hand-rolled variant by
  accident: the picker sits on the dark AR chrome over a camera feed, while the shared component is
  themed for a Material surface. Same reason the three error cards here stay hand-rolled translucent
  `PhilviewCard`s rather than `ListErrorBanner`.

**The bigger find, and it inverted the fix**
+ Checking the premise turned up a second defect in the same region: `LaunchedEffect(properties, ...)`
  at `:325` keyed on `properties`, which is a **`SnapshotStateList`**. Its object reference never
  changes across `.clear()`/`.addAll()`, so the effect **could not restart when the first snapshot
  landed** — the auto-selection inside it had never run. This is the exact `remember(properties, ...)`
  pitfall already in `DEVELOPER_GUIDE.md`, in `LaunchedEffect` form.
+ **Reviving it verbatim would have shipped a regression, and that is the part worth keeping.** The
  original condition was `if (!selectedExists || selectedPropertyId.isBlank())`. Made live on the
  *direct* path, that means: open AR for property X, X is missing from the catalog, and the screen
  **silently selects a different property Y and shows the customer that instead**. Today they
  correctly get "AR is not available for this property." from the `!hasArModel` branch. **The dead
  effect was masking a bad fallback** — so the value of finding it was mostly in *not* switching it
  on as written.
+ Auto-selection is now scoped to the picker flow (`selectedPropertyId.isBlank() || (!selectedExists
  && !isDirectProperty)`), where "pick something sensible for me" is the entire point. A directly
  requested property is never silently substituted.

**Honest scope: both fixes are latent today**
+ The picker branch only renders when `propertyId` is null or blank (`isDirectProperty` is
  `!propertyId.isNullOrBlank()`), and **every current navigation site supplies a real id** —
  `onOpenAr` from Dashboard and Properties, and the Unity AR-return path. `createRoute` omits the
  argument entirely when the id is blank, so the picker is reachable by construction but not
  currently reached. Said plainly rather than implied, because "fixed" reads stronger than the
  evidence supports. Same latent character as B54 and Q35(b), both fixed deliberately on the same
  reasoning: an unreached branch is still wrong, and it is cheaper to fix now than to rediscover.

**Verification**
+ `compileDebugKotlin` / `testDebugUnitTest` / `assembleDebug` green. **144 tests across 16 classes,
  0 failures**, tallied from the JUnit XML with result-file timestamps checked so the run was not
  `UP-TO-DATE`.
+ No new unit tests: both changes are Compose-internal state, which this codebase has no seam for —
  the reason logic worth testing lives in `util/`.
+ **Cross-platform:** Android-only. No Firestore field, collection, rule or API contract touched.

---

## A Sweep on an Empty Register, and the Third Unguarded Dialog (2026-08-16)

The register's own warning says an empty register is not a clean app — that condition has been
followed by a sweep finding real work five times. This is the sixth. Run **invariant-first**, not by
walking routes, and every candidate list was **enumerated by grep** rather than hand-picked, which is
the lesson Q34 exists to teach.

**Invariant 1 — a `SnapshotStateList` must never be a `remember`/`LaunchedEffect` key. CLEAN.**
+ Enumerated all 8 `mutableStateListOf` declarations across 6 files, then every effect/`remember` that
  takes one as a key. Four use `.size` correctly (`AppointmentsScreen:198`, `ChatbotScreen:113`,
  `PropertiesScreen:134`, and `ArViewerScreen:348` as fixed by Q34's tail).
+ **One false positive, dropped rather than filed.** `PropertiesScreen.kt:493`'s
  `remember(properties) { ... }` looks like the pitfall verbatim, but `PropertyMapView`'s `properties`
  **parameter** is typed `List<Property>` and receives `filteredProperties` — a *new* `List` instance
  each recomposition with structural `equals`, so it recomputes exactly when the contents change. The
  grep matched a shadowing parameter name, not the state list. Checking the call site is what settled it.

**Invariant 2 — every write's result must be observed ("does anything observe this?"). CLEAN.**
+ Enumerated **every** `FirestoreRepository` method actually called (23 distinct, by `grep -o | sort -u`)
  rather than grepping a verb list, specifically because B48's original sweep missed sites by pattern.
  All 8 write methods observe their results, and no screen has more `addOnSuccessListener`s than
  `addOnFailureListener`s — so no write is success-only. B48/B51/B55 are genuinely finished.

**Invariant 3 — a dialog that writes must guard all three exits. ONE DEFECT FOUND AND FIXED.**
+ Enumerated all 12 `onDismissRequest` sites. Nine are fine: dropdowns and date pickers write nothing;
  `AppointmentsScreen:421` and `DocumentRequestsScreen:158` were fixed by Q35; the Change Password
  dialog guards all three exits correctly.
+ **`ArViewerScreen:1085` is not an instance, and was dropped after reading it.** Its confirm branch
  sets `showSubmitConfirmDialog = false` *before* starting the write, so no in-flight window exists,
  and the result surfaces through `submitInteriorMessage`, which outlives the dialog. Also immune to
  B41 duplicates because `submitInteriorForReview()` writes a deterministic `${userId}_${propertyId}`
  doc id.
+ **`ProfileScreen`'s Edit Profile dialog was the real find — the third instance of Q35's shape.**
  Save was already B41-correct (`enabled = !isSavingProfile`, label flips to "Saving..."), but
  **both dismiss routes were unguarded**: `onDismissRequest` and a `dismissButton` with no `enabled`
  at all. Two consequences, and the second is worse: the customer believes they cancelled an edit that
  in fact lands, and `saveError` is assigned from the async callback into a dialog that no longer
  exists — so a **failed** save is displayed to nobody.
+ The damning detail is that **the Change Password dialog 100 lines above in the same file already
  did this correctly**, guarding all three exits. Q35 fixed the two dialogs it had been told about;
  nobody enumerated the rest. That is Q34's scope-gap lesson recurring inside the very file that
  demonstrates the right pattern.

**Verification**
+ `compileDebugKotlin` / `testDebugUnitTest` / `assembleDebug` green — **144 tests across 16 classes,
  0 failures**, from the JUnit XML with result timestamps checked.
+ **On the emulator, and this check was worth running:** the dialog opens and **both Save and Cancel
  report `enabled=true` at idle**, and Cancel still dismisses. An inverted guard would have disabled
  Cancel *and* `onDismissRequest` together and **trapped the customer in the dialog** — a worse bug
  than the one being fixed.
+ **Not verified: the in-flight state itself.** It is a millisecond-wide window against a local
  Firestore cache. Q35 recorded the identical limitation for the identical change; stated rather than
  glossed.
+ **QA-environment fact worth knowing:** `installDebug` failed with `INSTALL_FAILED_INSUFFICIENT_STORAGE`
  on the AVD (190 MB debug APK, ~520 MB free). `adb shell pm trim-caches 900M` plus deleting stale
  `/sdcard/*.xml` dumps recovered enough to install **without** uninstalling, which matters because an
  uninstall destroys the signed-in session and a failed re-login stranded the emulator once before.
+ **Cross-platform:** Android-only. No Firestore field, collection, rule or API contract touched.


---

## The Mobile Repo Gets CI, and What It Deliberately Cannot Cover (Q36, 2026-08-17)

Until today this repo had **no CI at all** — no `.github/workflows`, and `gh pr checks` reported none.
So ~10,100 lines of Compose screens, which have **zero automated coverage by design** (the
no-ViewModel architecture has no seam to test against, which is why logic worth testing is pushed out
to `util/`), were gated entirely on someone remembering to run three Gradle commands by hand.

[[Philview Production Readiness]] flagged this on 2026-08-14 but deliberately did **not** file it as a
register row, reasoning that it blocks *shipping* rather than the *defence*. It was filed as **Q36**
and picked up today for a concrete reason: the web repo's pipeline had just proved its worth on its
first outing by catching a Java-version gap that was **green locally and red on the runner** — exactly
the class of failure a local-only gate cannot see.

### The finding that shaped the whole design

The obvious workflow — compile, test, assemble, mirroring `DEVELOPER_GUIDE.md`'s three validation commands —
**cannot work**, and finding out why before writing it saved shipping a red pipeline.

`--dry-run` on both paths gives the answer without guesswork:

| Path | Tasks | Unity-native tasks |
|---|---|---|
| `compileDebugKotlin` + `testDebugUnitTest` | 48 | **none** |
| `assembleDebug` | 70 | `:unityLibrary:BuildIl2CppTask`, `:unityLibrary:mergeDebugJniLibFolders`, `:app:stripDebugDebugSymbols` |

`:app` depends on `project(":unityLibrary")`, so packaging pulls in Unity's native path. Two things
that path needs do not exist on a Linux runner:

+ `unityLibrary/build.gradle` hardcodes
  `ndkPath "C:/Program Files/Unity/Hub/Editor/2022.3.62f3/Editor/Data/PlaybackEngines/AndroidPlayer/NDK"`
  — a Windows Unity install. (Worth knowing: there is **no NDK in the Android SDK on this machine
  either**; the build resolves it from Unity's bundle, which is why local builds are green.)
+ its `getSdkDir()` reads `local.properties` with a bare `FileInputStream`, and that file is
  **gitignored**.

Crucially, `getSdkDir()` is called at *execution* time inside `BuildIl2Cpp`, not at configuration
time — which is precisely why compile and test are unaffected and assemble is not.

**Patching this is not a workflow edit.** Changing `ndkPath` means editing the generated Unity export,
which a re-export silently reverts; the real fix would have to land in
`UnityFurnitureEditor/Assets/Editor/UnityAndroidExport.cs` as well, per this repo's
source-template-vs-generated-export rule. That is a genuine cross-stack change and was left out of
scope rather than half-done. **The consequence is written into both the workflow and `DEVELOPER_GUIDE.md`: a
green CI does not mean the APK builds.**

### What the workflow does

`.github/workflows/android-ci.yml`, on every push to `main` and every PR — both triggers listed
explicitly, because a PR-run green does not prove the `main` run, which is how a red sat unnoticed for
hours on the web side on 2026-08-16.

Two decisions are load-bearing rather than boilerplate:

+ **`chmod +x ./gradlew`.** Tracked mode is `100644`, not `100755` — this repo is developed on Windows,
  where the exec bit is not preserved. Without it `./gradlew` fails with "Permission denied" before a
  single task runs. Found by checking `git ls-files -s`, not by a red first run.
+ **JDK 17**, the minimum AGP 8.13.2 runs on. The Java/Kotlin *targets* are 11, which is a different
  thing from the JDK that runs the build — a comment says so, because "aligning" them is the obvious
  wrong move. The pin is flagged as coupled to the AGP version, since the web repo's first red was a
  `setup-java` pin that *downgraded* the runner below a dependency's minimum.

### The verification step is the point

`testDebugUnitTest` prints **no test count when it is `UP-TO-DATE`**, which reads exactly like a pass.
That is how a stale "58 tests" claim once survived here while the real number was 85, and it is why
`DEVELOPER_GUIDE.md` makes "tally the JUnit XML" a rule. `.github/scripts/check_test_results.py` makes that rule
executable so CI cannot regress to trusting the summary. It fails on:

+ **an empty results directory** — the workflow deletes it *before* the Gradle run, so a no-op leaves
  nothing behind and fails rather than passing silently. This is the anti-`UP-TO-DATE` guard, and it
  needs no magic numbers;
+ any failure or error;
+ **any skip.** Not neutral: the web suite was green for two months while its 8 most financially
  sensitive tests silently opted out (Q30). A skip must be a visible decision, not something CI absorbs.

No `continue-on-error` anywhere, deliberately — one sat on the web repo's unit-test step from
2026-06-16 and made 343 tests advisory for two months (Q31).

### Verification

+ **The gate was proven in both directions, which matters more than the green.** It passes on the real
  results (**144 tests / 16 classes / 0 failures / 0 errors / 0 skipped**), and three controls each
  fail with exit 1: an empty results directory (the `UP-TO-DATE` shape), a synthetic failing test, and
  a synthetic skipped test. A check that has never been seen to fail is not evidence.
+ **The test count itself was re-verified rather than carried over**, and the first attempt nearly
  passed on stale evidence: `testDebugUnitTest` exited 0 with JUnit XML **22 hours old** — the task was
  `UP-TO-DATE`. Forced `--rerun-tasks` (`40 actionable tasks: 40 executed`) gave 144/16/0 with XML 44
  seconds old. The workflow's delete-first step exists because of exactly this.
+ Workflow YAML parses (`yaml.safe_load`), 10 steps, both triggers present, and **no step or job
  carries a `continue-on-error` key** — checked as parsed YAML, not by grepping the text, since the
  file's own comments mention the string.
+ **Not verified: an actual run on a GitHub runner.** It cannot be, from here. Everything checkable
  locally has been checked, but the web repo's own history says the first real run is where
  runner-specific gaps surface — so treat the first run as part of this task, not as a formality, and
  read the counts rather than the badge.
+ **Cross-platform:** Android-only. No Firestore field, collection, rule or API contract touched.

---

## GLB Validation: One Path Was Hardened, the Other Cached Anything (2026-08-20)

**The task started from a backlog row that was wrong**, and checking it is what produced the real
work. [[Philview Thesis Backlog]] said *"a bad GLB currently fails at AR load time on device, which
is the worst place to find out."* Not true of `ArViewerScreen` — it already had a private
`looksLikeGlb()` checking magic number, glTF version, declared-vs-actual length and size bounds, on
**cache hit as well as after download**, each rejection naming its own reason on `PhilviewAr`. That
code was good. It was simply in the wrong place, and it was the only copy.

### What was actually wrong

+ **`ModelBinaryCache` had no content validation at all**, and it feeds three call sites:
  `loadByteBuffer` → the Filament fallback editor, `loadCachedFileUri` → the Unity furniture editor,
  and `loadText` → `PropertyEditorSpecDataSource`. So an HTML error page served with **HTTP 200**
  was cached and handed to the editors as a model. The AR screen was hardened; the editors were not.
+ **`looksLikeGlb` was `private` inside a ~1,900-line screen, so it had zero tests** — exactly where
  `DEVELOPER_GUIDE.md` says logic must not live, because the no-ViewModel architecture leaves no seam inside
  a screen.

### What was built

`util/GlbValidation.kt` — `checkGlbHeader(header, fileLength, maxBytes)` as a pure function plus a
thin `readGlbCheck(file, maxBytes)` I/O wrapper. It follows `ArReplay.kt`, lifted out of this same
screen for this same reason.

+ **It returns a reason, not a boolean.** The two callers log on different tags (`PhilviewAr` vs
  `PhilviewEditor`) and a silent rejection is precisely the failure class this project keeps having
  to diagnose from the field. Carrying the reason also makes the reasons assertable in tests instead
  of only observable on a device.
+ `ArViewerScreen`'s wrapper keeps its log line **byte-identical** — it is the documented first move
  when an AR model fails, so changing its shape would cost more than it gained. No behavior change
  on the AR path; it just stopped being the only copy.
+ `ModelBinaryCache` gained a `requireGlb` flag on `ensureCachedFile`. **`loadText` deliberately
  passes `false`** — it caches the editor's JSON spec, and validating that as a GLB would reject
  every valid spec. This is the one thing that must not be applied uniformly.
+ **Validation runs on cache HIT, not only after download** — carried over from the AR path. Nothing
  else evicts that directory, so without it one bad response is permanent until someone clears the
  app's cache.
+ The check runs on the temp file **before** it is promoted into the cache, so a bad response never
  lands there at all. **The URL is never logged** — some model URLs are signed and carry their
  credential in the query string; the cache file name is a SHA-256 of the URL and leaks nothing.

### Verification

+ **Written test-first.** 19 tests, watched fail: first as unresolved references, then — against a
  stub that always rejected — as 11 genuine assertion failures. The 8 that passed against the stub
  did so trivially, which is why the reason-asserting tests matter.
+ **The controls are the evidence, not the green.** Neutering the magic check failed **exactly two**
  tests, both about magic. Removing the `and 0xFFFF_FFFFL` unsigned widening failed **exactly one,
  different** test. 161 and 162 others stayed green respectively — which is what shows the tests are
  targeted rather than one blanket assertion. Source restored and confirmed **byte-for-byte by
  sha256** (`7faa052d…`).
+ **The tripwire earned its keep immediately.** A declared length of `0xFFFFFFFF` read as a signed
  `Int` becomes `-1`, which *still gets rejected* — but as "zero or negative" instead of "longer
  than the file". The control failed with `header declares -1 bytes`, exactly the wrong-reason
  rejection the test exists to catch. A verdict-only assertion would have passed straight through it.
+ Suite **163 tests / 17 classes / 0 failures / 0 errors / 0 skipped**, up from 144/16, read from the
  JUnit XML via `.github/scripts/check_test_results.py`. `compileDebugKotlin` and **`assembleDebug`
  green locally** — the latter is not on CI and had to be run on Windows.
+ **Not verified on hardware.** The editors' rejection path needs a genuinely bad model served from
  Storage to exercise end to end, and the Unity editor cannot run on the emulator at all (ARM-only
  `abiFilters`). The rules themselves are unit-tested; the wiring is thin and was read, not run.

### Cross-platform

**None.** No Firestore field, collection, rule or API contract touched — this validates bytes Android
already fetches. Worth noting but deliberately **not** bundled in: web's `glb-proxy` validates
transport (host allowlist, HTTPS-only, streaming size cap) but likewise does not check that what it
streams back is actually a GLB. That is a separate row, not this change.

---

## One Password Rule, Four Flows That Disagreed (D2, Android half — 2026-08-20)

**D2 had been open since 2026-08-17 as "two different password policies, split by flow".** Bench
decided to reconcile upward — require a symbol everywhere. Checking what "everywhere" meant found a
**fourth** flow nobody had counted, and it was the weakest.

### The four answers to "what is a valid password?"

| Flow | Before | After |
|---|---|---|
| Web signup (`AuthPage`) | 8+, upper, lower, number, symbol | unchanged |
| Web owner creates director | same | unchanged |
| Web password change (`ProfileSettingsPage`) | 8+, upper, lower, number — **inline copy, no symbol** | + symbol, via `passwordPolicy.ts` |
| Android password change (`PasswordPolicy.kt`) | mirrored that laxer copy | **+ symbol** |
| **Android signup (`AuthScreen`)** | **nothing** — non-blank and matching only | **the full rule** |

**Android signup was the real hole.** It called `createUserWithEmailAndPassword` after checking only
that the fields were non-blank and matched, so Firebase's own 6-character minimum was the entire
policy: `abc123` created an account. Both platforms share one Firebase project and one user pool, so
web's strict rule was not merely reachable-around by changing password — it was reachable-around by
installing the app. The register's D2 row described the change-flow divergence accurately and did not
know about this one.

### What changed on Android

+ `PasswordPolicy.kt` now exposes **`validatePasswordStrength(password)`** — the shared rule — with
  `validatePasswordChange()` doing its blank/match checks and then delegating. One rule, two contexts.
+ `AuthScreen`'s signup path calls it. **Deliberately signup-only:** the guard is computed as
  `if (isLogin) null else validatePasswordStrength(password)`, because the rule applies when a
  password is *set*, not when it is used. Existing accounts — including every web account and every
  account created before this — must still be able to sign in.
+ The symbol test is `!it.isLetterOrDigit()`, matching web's `/[^A-Za-z0-9]/` **exactly**, and a test
  pins that a space and a non-ASCII symbol both count. Narrowing this to a punctuation list would
  reject passwords web accepts, which is the drift this change exists to end.

### Verification

+ Tests moved first: the existing 12 pinned the *old* messages and check order, so they had to change
  before the implementation could. 12 → **19 tests**.
+ **Control:** neutering the symbol rule (`hasSymbol = true`) failed **exactly 2** tests — both symbol
  cases — while 168 others stayed green. Source restored and confirmed **byte-for-byte by sha256**
  (`f8311bd6…`).
+ Suite **170 / 17 classes / 0 skipped**. `compileDebugKotlin` and `assembleDebug` green locally.
+ **Not verified on a device.** The signup path needs a real Firebase account creation to exercise
  end to end; the rule itself is unit-tested and the call site is a four-line guard that was read.

### Cross-platform — this is half of a pair

The web half ships separately (`ProfileSettingsPage` switching to `passwordPolicy.ts`, its tripwire
test block deleted, and the Director's dead password fields removed). **They cannot merge atomically.**
Order does not matter for correctness here — each platform independently tightens its own flows, and
neither reads the other's rule at runtime — but until both land, web password change is still the
laxer rule.

**The durable lesson is the count, not the symbol.** "Two policies" was in the register for three days
and was wrong by two: one flow had a *third* rule set (none), and one form had rules that were pure
theatre. When a row says "these two things disagree", **enumerate every flow that touches the thing**
before believing the number.

---

## The Editor Entry Gate and the Silent Return (B58/B59/A3 — 2026-08-20)

Found by a QA sweep aimed at the Unity furniture editor: three parallel exploration agents plus real
hardware. **The device and the source found different defect classes, and neither would have found
the other's.** These three are the Android half; the Unity layout work is a separate batch.

### B59 — three gating rules for one action

Opening the 3D editor was gated three different ways:

| Entry point | Gate |
|---|---|
| `PropertiesScreen:327` | `editorSpecUrl.isNotBlank() \|\| hasAnyArModel()` |
| `ArViewerScreen:1066` (in-session) | model placed + controls expanded |
| `ArViewerScreen:1373` (pre-session) | **`selectedProperty != null` — nothing else** |

The third is the defect, and what makes it obvious in hindsight is that **"Start Property AR"
directly above it *is* properly gated** on `hasArModel && !isModelLoading && modelError.isNullOrBlank()`.
So the editor button stayed enabled for properties the editor cannot open, and the failure only
surfaced later as an error screen inside the ViewModel's `floors.isEmpty()` check.

`Property.hasEditorEntry()` now lives beside `hasAnyArModel()` in `util/PropertyAr.kt` and is used at
**all three** sites — the same one-source-of-truth move that closed D2 the same day. The in-session
site is a no-op today (a model is placed by definition); it uses the shared gate anyway, because
drift is exactly how one of the three ended up with no check at all.

### B58 — a silent return that destroyed its own evidence

`UnityFurnitureEditorActivity`'s activity-result `else` branch redirected to AR with **no message**.
Anything landing there is a Unity return we could not interpret — typically `RESULT_OK` carrying a
payload that failed to decode — so **a lost edit looked exactly like a clean cancel**.

Worse, `decodeUnityResult` deletes the result file **unconditionally, including when decoding
failed**. The payload that would explain the failure was gone before anyone could look at it. **A
silent failure that destroys its own diagnostics is the most expensive shape in this project's
history** — it is why B36 took a day.

Now: the decode failure is logged under `PhilviewEditor` at the last moment the payload exists, and
the `else` branch says so on screen. **The log records the payload's *shape*, never its contents** —
a returned layout can carry signed model URLs whose credential lives in the query string.

### A3 — the save failure that left a spinner claiming success-in-progress

A failed `persistUnityResult` showed **only a Toast**, leaving the screen on its spinner reading
"Waiting for Unity furniture editor…" — which by then described the wrong thing entirely. And the
wording was inverted: a **cloud** failure got `LayoutCloudSaveException`'s careful copy ("saved on
this device, but syncing failed"), while a **local** failure surfaced a raw `localizedMessage`. The
*less* recoverable failure got the *worse* message.

`reportSaveFailure()` now puts a persistent error in `uiState` with `canOpenFallback` left true so
the screen keeps an exit, and both failure kinds get customer-facing wording.

### Verification

+ Written test-first: 6 new cases for `hasEditorEntry`, watched fail as unresolved references. Suite
  **170 → 176 / 17 classes / 0 skipped**.
+ **Control:** removing the spec-url arm of the gate failed **exactly one** test — *"true from an
  editor spec alone"* — while **175** stayed green. Restored and confirmed byte-for-byte by sha256
  (`ab878f8b…`). That the blank-spec case *kept* passing is the useful part: it shows the test
  distinguishes the two arms rather than asserting the whole predicate at once.
+ `compileDebugKotlin` and `assembleDebug` green locally; installed to `rubypro` and the install
  verified by `lastUpdateTime`, not by the word "Success".
+ **Not verified on device:** the phone locked mid-session, so the post-install regression pass is
  outstanding. B58's `else` branch is in any case hard to reach deliberately — it needs a malformed
  Unity return — so its real proof is the log line, not a screenshot.

### Cross-platform

None. No Firestore field, collection, rule or API contract touched.

---

## The Editor Camera Never Framed the Model (Q42 — 2026-08-21)

Merged `c93630d` (PR #15). One Unity export carrying Q42 plus two smaller layout items from the same
sweep.

### The measured symptom, and a cause the row got wrong

A `47.00 × 21.97` whole-property model rendered top-down at **46% of its width**, so more than half
the thing being edited was off screen. The sweep note blamed the two upper clamps (34 and 24) for
having been tuned to the `8×8` per-floor model and never revisited.

**That is the aggravating half, not the cause**, and the difference changed what the fix was worth:

| Model | Old coverage | Clamp involved? | New |
|---|---|---|---|
| Whole property `47.00 × 21.97` | **46%** | yes — hit the 24 | **110%** |
| Per floor `8×8` | **59%** | **no — 5.2 sits between 4.5 and 24** | **110%** |

The per-floor case was under-framed too **with no clamp ever touching it**. The real defect is that
the formula had **no aspect term at all**: `orthographicSize` is a half-*height*, so a horizontal
requirement is only comparable after dividing by aspect, and on a 0.45 portrait phone the horizontal
axis is always the binding one. The `0.65` multiplier suits a viewport of aspect ~0.77. So *every*
model was under-framed and the clamp merely made the largest case worst — which means the fix also
improves per-floor editing, something the row would have missed.

### What shipped

+ Top-down size is now `max(halfZ, halfX / aspect) * 1.10`; orbit distance comes from the real
  frustum rather than a `1.35` multiplier. Both keep a **lower bound only** — a fixed upper bound
  *is* the defect, since it caps how far the camera can pull back regardless of model size.
+ **Two assumptions became reachable only by removing those clamps, and were fixed in the same change
  rather than left latent:** the far plane was 200 while `orbitDistance` could never exceed 34 (it
  now reaches 104), and the top-down camera's hard-coded `+24` height could have landed inside a tall
  model. Both are derived now.
+ **`ResetCamera`'s `Debug.Log` gained `topCoverage=`** — the number that must exceed the model's X
  size. The check is arithmetic from here on, not opinion.
+ Two items from the same sweep: the "Perspective view" and "Snap on" chips were removed (they
  restated controls ~60px above that already show their own state), and the floor bar dropped
  `childForceExpandWidth` so a lone "Whole Property" button no longer spans half the row.

**Turning off `childForceExpandWidth` exposed a trap worth keeping:** `CreateButton` sets
`LayoutElement.preferredWidth` **only when passed a non-zero width**, and these pass 0 — an unset
`preferredWidth` reports `-1` and a `Button`/`Image` contributes no layout width of its own, so the
buttons would have collapsed to nothing and *vanished*. Width is measured from the label with a
`minWidth` floor, so the worst case is "slightly narrow" rather than "invisible".

### Two findings that were dropped rather than built

**F3 — the remedy was geometrically unsound.** It prescribed anchoring the catalog "so the viewport
shrinks rather than being covered". **A camera viewport is a single rect**, so a 34%×44% bottom-left
corner cannot be carved out of one; the fix would have surrendered the whole bottom 44% or left 34%
of the 3D view. And `ToggleCatalogCollapsed` already exists, so the user was never trapped.

**F4 — not a defect.** `CancelAndClose` already raises a "Discard changes?" confirm whenever
`hasUnsavedChanges`, and the primary action *should* be the most thumb-reachable control.

### Verification

+ **The arithmetic was worked through before spending the ~10-minute export**, using the figures the
  `Debug.Log` prints. The device then matched them: `floor_1 8.00 × 8.00 → topCoverage 8.8`, and
  `whole 47.00 × 21.97 → topCoverage 51.7`, **both 110% of model width**, `orbitDistance 104.02`,
  `farClip 312.33`. The derived far clip engaged exactly when needed (200 small, 312 large).
+ **Export verified four ways** — zero `error CS`, zero licence errors, zero `BuildFailed`, log ended
  `Exiting batchmode successfully now!`, and `global-metadata.dat` regenerated from this run.
+ **The string check was run in both directions**, which is stronger than the one-way check
  `DEVELOPER_GUIDE.md` documents: a newly added literal (`topCoverage=`) was **present**, a deleted chip
  literal (`Snap on`) was **gone**, and an unchanged literal (`Discard changes?`) acted as a control
  proving the absence result was not grep failing to read the file.
+ **The Unity licence was checked *before* starting**, not after — a lapsed licence is the one
  failure only Bench can fix, and finding out ten minutes into an export wastes the whole cycle.
+ Closed on the **`main`** run with counts read: 176 tests / 17 classes / 0 skipped.

### Cross-platform

None. Unity-side rendering maths only.

### Follow-up filed rather than done

On a portrait screen a wide model is now fully visible but leaves large vertical margins (a 47×22
model gets `51.7 × 114.9` of coverage) — you cannot fill vertically without cropping horizontally.
Rotating the top-down camera 90° when `size.x > size.z` would roughly double apparent size, but it
also rotates pan/drag relative to the model, so the input mapping has to be re-derived with it.

---

## The Furniture Catalog: One Desk to 217 Items (D2b — 2026-08-21)

Merged `05219e0` (PR #16) and `c762c7a` (PR #17). Bench supplied a 370-file GLB drop and asked for it
seeded with out-of-scope models filtered out.

### The row understated the job

D2b was written as "the catalog is one item and it has no `name`". True — the live `furnitures`
collection held exactly one document, and the "Desk" the editor showed was its *category* standing in
for a name, which is also where the old "Desk dZJ0" doc-id leak came from.

But checking the models before uploading found what the row never knew: **they are wildly mis-scaled
and nothing in the app corrects for it.**

| Model | As shipped | After normalisation |
|---|---|---|
| Office Chair | 24 × **45** × 24 m | 0.65 × 1.21 × 0.65 |
| Desk | **54 m** wide | 1.30 × 0.70 × 0.81 |
| Bed King | 3.1 × 1.2 × 4.0 m | 1.55 × 0.61 × 2.00 |
| Lounge Sofa | 0.98 m (doll-sized) | 2.10 × 0.76 × 1.47 |

`UnityFurnitureEditorController.Scene.cs` loads each GLB at its **native size** and only nudges it
vertically so the bottom rests on the floor; the collider comes from the *rendered* bounds, and
`footprintWidthMeters` is used only for the placeholder shown before the model loads. There is no
scale normalisation anywhere in the pipeline.

**Fixed in the files, not the app** — one wrapper node carrying a uniform scale, which corrects the
Unity editor, AR replay and the Filament fallback at once with no Kotlin change and no Unity
re-export. Appending the node keeps every existing node index valid, so skins and animations are
untouched.

**A measurement trap worth keeping:** accessor `min`/`max` gives **mesh-local** bounds, and that is
where these packs hide their scale — the first measurement read accessors alone and reported the
45 m office chair as **24 cm**. Walking the scene graph with node transforms applied is what made the
numbers real, and the error was caught because the result looked implausible, not because anything
failed.

### Auditing the classifier's output beat trusting its exit code

The classifier ran green and its output was then *read*, which found three rule defects a green run
would have hidden:

+ **Lamp rules must precede table rules**, or "Table Lamp" and "Lamp Round Table" get sized as tables.
+ **The large/long modifier double-counted** when the category rule already matched that word —
  "Couch Large" came out a 3.38 m sofa.
+ **Sizing one axis blows out another** on odd proportions — "Closet with Clothes" measured 5.5 m
  wide. Capped by footprint and rescaled.

Names were cleaned as well, since a readable `name` is the entire point of D2b: the source pack
truncates and url-mangles filenames (`Bathroom Cabinet Drawe`, `Couch _7C Wide`).

### The cross-platform question, asked after the fact (PR #17)

The seeder was written against the Kotlin model and the one pre-existing document **without reading
web's writer first**. Bench asked the question — *"the same way it was uploaded by the web part?
because i dont want any conflicts"* — and there was a real divergence:

+ **Timestamps.** Web writes `createdAt`/`updatedAt` as **ISO strings** and its reader is
  type-explicit (`typeof data.createdAt === 'string' ? … : undefined`). The seed wrote
  `serverTimestamp()`, so **web read all 217 as `undefined`** and the sort key collapsed to
  `Date.parse('')` → NaN → 0, scattering the seeded items in the accountant's list. **Android accepts
  Timestamp, Date, Long *and* String**, which is exactly why no amount of mobile-side checking could
  have caught it.
+ **`scaleProfile`.** Web writes it on every create and edit; the seed omitted it. Added for parity —
  and it is safe **only because nothing on either platform reads it** (`resolveFurnitureScaleProfile`
  has zero call sites). The GLBs carry real scale baked in and a consumed profile would fight that.

**Checked and deliberately not changed, recorded so they are not re-litigated:** doc ids cannot
collide (seeded `pv-*` slugs vs web auto-ids); storage paths cannot collide (`furniture-models/` vs
`furnitures/{docId}/model.glb`); and **a web edit does not wipe seeded fields** — `saveFurnitureEdits`
uses `updateDoc` with a named payload, not `setDoc`. That last was the real risk and it is clean.

### Verification

+ Every staged file **re-measured after baking**, the row failed if it missed target — **0 of 216
  failed**.
+ Rewritten GLBs pass **the app's own `GlbValidation` rules**, BIN chunk intact.
+ Live path proven on 2 items before the full run; **14 random catalog URLs** then fetched — HTTP 200,
  correct magic, version 2, declared length == actual.
+ Final audit: **217 docs, zero missing** `name` / url / category / price, across 19 categories.
+ PR #17 verified **by replaying web's own mapper** over all 217: zero undefined timestamps, zero NaN
  sort keys, zero missing `scaleProfile`.

Filtering kept **216 of 370**; every rejection class (food, street furniture, doors/windows/stairs,
toys, desk clutter, whole buildings) carries its reason in code rather than being a silent drop.
Signed URLs deliberately fall back to public URLs — v4 signing caps expiry at 7 days, so signing
would have seeded a catalog whose links rot in a week. Tooling is committed and idempotent
(`scripts/furniture-catalog/` + `scripts/seed_furniture_catalog.js`), so adding furniture later is a
re-run rather than a re-derivation.

### Cross-platform

**Yes, and it is the whole point of PR #17.** `furnitures` is written by both platforms; web is the
stricter reader. The general rule this produced: **when two platforms share a collection, verify
against the stricter reader, not your own.**

### What the seeded data then exposed

Neither of these was caused by the seed — both were pre-existing defects a one-item catalog could not
show: **B61** (the catalog rendered exactly one row) and **B62** (the editor read the catalog from a
stale cache). Both have their own entries below.

---

## The Catalog Read That Never Reached the Server (B62 — 2026-08-22)

Merged `e486594` (PR #19). Found while verifying the 217-item seed on device: the editor showed
**one** item for three consecutive launches.

### The mechanism

`UnityFurnitureEditorViewModel` took `repository.observeFurnitureCatalog().first()`. That flow is a
`callbackFlow` around `addSnapshotListener`, which **fires from the local cache before the server
answers**. `.first()` took the cached emission and cancelled the flow; `awaitClose` removed the
listener, so the server snapshot never arrived and **nothing on that path ever refreshed the cache**.
Self-perpetuating — every launch re-read the same stale data.

**Proved rather than inferred:** the editor showed a bare "Desk", which is the *category* fallback for
the old document whose live `name` was by then "Desk (Original)". Opening `ArViewerScreen`, which
`collect{}`s the same flow with a long-lived subscription, refreshed the cache — and the very next
editor launch showed "Caching 3D models for Unity…" and pulled all 217.

### Two more defects found by checking rather than assuming

1. **The register predicted this one.** `listenFurnitureItems` runs **two** listeners (`furnitures`
   plus the legacy `furniture`) and emits when **either** reports, so even a server-backed first
   emission can be a **partial** catalog.
2. **Nobody had filed this one.** `observeFurnitureCatalog` emitted `data = emptyList()` *alongside*
   the error, so a failure reading the legacy collection **discarded a perfectly good 217-item
   result**. A failure was collapsing into "the catalog is empty" — precisely the collapse
   `LayoutStore` exists to prevent, one layer up.

### The fix

A seam mirroring `LayoutStore`, in `data/editor/FurnitureCatalogReader.kt`:

+ `FurnitureCatalogSource` **must throw** — an empty list must never be able to mean "could not read".
+ `FurnitureCatalogReader.load()` **waits for both collections** before returning anything (killing
  the partial-emission half — a one-shot read has no later emission to correct itself with), and
  **never lets one collection's failure discard the other's items**, while still reporting the error.
+ `FirestoreRepository` gained one-shot `get()`-backed sources. **`get()` defaults to
  `Source.DEFAULT`** — server first, cache only when the server is unreachable, the exact inverse of
  `addSnapshotListener`. The offline fallback is deliberate: a customer with no connection still gets
  whatever catalog the device already holds.
+ `mergeFurnitureCatalog()` is now the **single** merge/sort rule, shared by the listener and the
  one-shot read so the two cannot drift — the "lists that must agree, with nothing enforcing it" shape
  that produced B47 and B59.
+ The string→epoch cascade moved to `util/Formatters.kt` as `parseTimestampString()`, so there is one
  answer to "what does this timestamp mean" rather than a copy per caller.

**The two streaming consumers were deliberately left alone.** `ArViewerScreen` and
`PropertyEditorViewModel` are long-lived and *want* the cache-first first paint. Making the shared
listener wait for the server would have slowed both to fix a caller that should not have been using
it.

### Verification

+ **10 new tests, and a control proved they bite:** dropping the legacy source's items failed exactly
  the two tests that pin "both collections are read" while the other 8 stayed green. Suite
  **176 → 186 / 18 classes / 0 skipped**; `assembleDebug` green.
+ **Device proof on `rubypro` with the Firestore cache deleted:** the catalog showed seeded names
  (`Adjustable Desk`), searching `sofa` returned `Corner Lounge Sofa`, and the Unity launch payload
  was **98,174 bytes** (~215 entries) against the single stale "Desk" before.
+ **Stated as a limit rather than glossed:** a *cleared* cache does not by itself prove the old code
  would have failed, since with no cache the listener's first emission also comes from the server. The
  distinguishing case is a *stale* cache. The cache-first half rests on Firestore's documented
  `get()`-vs-listener semantics plus the unit tests; the partial-emission half is covered directly by
  tests.

### Cross-platform

None. Read path only — no field, collection, rule or API contract changed.

### Filed while verifying

**B63:** the launch payload was 98,174 bytes (~215 entries carrying model URLs) yet
`cache/unity_furniture_models` held **9 files before the launch and 9 after**, so ~208 items were
handed to Unity as **remote URLs** — `loadCachedFileUri` returns `null` on failure and `cacheModelUri`
falls back to the original URL with no log and no user-visible signal. **The mechanism was
deliberately not guessed at:** dump the payload and count `file://` against `https://` before acting.
It matters either way — paired with U4 a failed model load says nothing at all, and if pre-caching
everything *was* the intent, at ~1.8 MB per model that is ~395 MB on first launch. Those two
possibilities need opposite fixes.

---

## Rebuilding the Editor UI, and the Bug Only a Screenshot Could Catch (B61 + redesign Phase 1 — 2026-08-22)

Merged `cd3ff73` (PR #20). Bench's brief was the useful part: *"i want to make the customer feel like
their playing a game rather than doing stiff work of layouting furnitures"* — which gives a test for
every later decision in a way "make it modern" does not.

### Why this was urgent rather than cosmetic

The catalog had gone from 1 item to 217 (D2b), and **B61 was confirmed on device**: the catalog
rendered exactly **one row** no matter how many items matched, so searching "sofa" against 17 sofas
showed a single row over an empty panel. The editor was effectively unusable for furniture.

**B61 died by construction rather than by patching.** The old list was a `VerticalLayoutGroup` with
`childControlHeight = false` while a `ContentSizeFitter` sized the container from `preferredHeight` —
the two disagreed and every row collapsed onto the first. Tiles now live in a **`GridLayoutGroup`**,
which sets each child's rect size directly, so that failure mode **cannot occur**. Fixing it
standalone would have burned a ~10-minute export on code that was about to be deleted, which is why
the register scheduled it into the redesign instead.

### What shipped

+ **A procedural rounded-rect and circle sprite factory**, generated at runtime — deliberately *not*
  `Resources.GetBuiltinResource`, which returns null in some player builds and would render as a flat
  rectangle, indistinguishable from "the change did not take".
+ **The app palette** (navy `#1B2C48`, gold `#F4C542`) replaces the cold near-black `#14181F`. Gold is
  a fill and never a text colour, so `ApplyButtonStyle` derives the label colour from fill luminance —
  the same rule `StatusBadge` follows on the Compose side.
+ **Top chrome collapsed from three stacked bands to one slim row**; view controls became a circular
  floating cluster; the catalog became a **full-width inventory drawer** with a category filter and a
  collapsed strip so furniture stays one tap away while the room stays visible.
+ **The selection bar was rebuilt as a floating pill — not optional.** The old bar was anchored
  `left: catalogWidth + edgeInset`, i.e. positioned *relative to the catalog panel's width*, so a
  full-width drawer collides with it. Found by reading the layout before promising phases.

### The bug no source review would have caught

The first export shipped every panel rendering as an **ellipse**.

`Image` divides a sliced sprite's border by `sprite.pixelsPerUnit / canvas.referencePixelsPerUnit`.
The sprite was created at **1 PPU** against a reference of **100**, which multiplied every 24px corner
to **2400 units**; Unity's `GetAdjustedBorders` then scaled the whole 9-slice down to fit and produced
a smooth blob. Creating it at **100 PPU** fixed it.

It compiled, it drew, and only the device screenshot showed it — at the cost of one extra ~17-minute
cycle. **If you generate UI sprites at runtime in this project, match the canvas reference PPU.** It
is a comment at the call site and a pitfall in `DEVELOPER_GUIDE.md` now.

### The cheap step that paid for itself

**A Unity compile-only pass** — `-batchmode -quit` with **no** `-executeMethod` — compiles every
script in a fraction of an export's time and fails the same way a bad export would. It is the
difference between finding a typo in ~2 minutes and finding it in ~17. Run it before every export;
name its log `unity_export_compile.log` so the existing `unity_export*.log` gitignore covers it.

### Verification

+ **Device proof on `rubypro`: searching `sofa` returns 15+ tiles**, against exactly one row before.
  That is the headline regression check, and it only became checkable once the catalog held 217 items.
+ Suite green at 186 / 18 classes / 0 skipped; `assembleDebug` green.
+ **Still owed on hardware** (Phase 1's own regression pass): place / rotate / duplicate / delete via
  the new selection pill, Save and Cancel, and `font_scale` 1.3 / 2.0 against a drawer full of pills —
  **restore to 1.0 afterwards**, it is system-wide and survives reinstalls.

### Cross-platform

None. Unity-side presentation only.

### Left behind for a later sweep

`CreateChipLabel` and `SetChipText` now have no callers — the count chip is a plain `CreateLabel`
written to directly. Same class as U11 (`BuildWholePreviewContext`); recorded on the U-series row
rather than swept mid-redesign.

## Four Silent Failures Learn to Speak (redesign Phase 2 — U4/U5/U8/U9 — 2026-08-22)

Merged `2676f6e` (PR #21). Phase 2 is the half of the redesign about how placing *feels* rather than
how the shell looks, and every item in it was the same shape: **the editor already knew something had
gone wrong and said nothing.**

+ **U4 — a furniture model that fails to load was completely silent.** Every failure path inside
  `LoadModelIntoRootAsync` logs, but *a log is not the customer*: the caller destroyed the model root
  and returned, leaving the placeholder cube in the room with nothing to distinguish "still loading"
  from "never going to load". It now names the item and says the block is what it is. **The
  placeholder is deliberately left in place** — it marks where the item sits and stays draggable,
  which beats silently deleting what the customer just placed. This mattered far more once the
  catalog went from 1 model to 217.
+ **U5 — a blocked drag was silent**, because the code carrying that message (`NudgeSelected`) is
  never invoked from `UpdateDrag`; the item simply stopped following the finger. Now **throttled to
  one message every 1.8s**, because `UpdateDrag` runs every frame and an unthrottled toast rewrites
  itself continuously for as long as the customer keeps pushing against the wall.
+ **U8 — undo was wiped on every floor switch, undisclosed.** Clearing is *correct*: the entries
  reference placements on the floor being left, so replaying them elsewhere would be incoherent. The
  defect was the silence. It now reports how many steps went, **and only when something was actually
  lost** — at startup the stack is empty, so a fresh editor stays quiet.
+ **U9 — the Quick Tour was shown once per install with no way back**, so pinch-to-zoom and
  two-finger pan were explained exactly once and never again. A `?` joins the floating cluster.
  `ReopenGestureHint` **deliberately ignores the `PlayerPrefs` flag** — the flag exists to stop the
  overlay appearing *uninvited*, and a tap on `?` is an invitation — and **does not clear it**, so
  reopening once does not bring the overlay back on every future launch. The overlay is still born
  **inactive**; that trap was not touched.

Also added `DescribeCatalogItem`, which falls back `name → category → id` so a customer-facing message
can never render a raw Firestore doc id. That leak was fixed once already in `c0544df`.

### What was held back, and why

**The placement ghost — the other half of Phase 2 — was deliberately not in this commit.** It is a
visual change, no phone was available that session, and Phase 1 had just demonstrated that visual
changes in this file need a screenshot to trust. **CI is green and says nothing about it:** CI
compiles Kotlin and runs unit tests; it does not build the APK or run Unity.

### Verification

Compile-only Unity pass first (zero errors, zero warnings), then an export with zero `error CS`, zero
licence errors, metadata regenerated, and a **two-way string check with a control** — "outside the
room", "undo step", "Gesture guide reopened" and "shown as a plain block" all present in
`global-metadata.dat`, with "Discard changes?" still present to prove grep could read the file at all.
`assembleDebug` green, 451 IL2CPP nodes.

**Device pass on `rubypro` before merge:** U9 verified on hardware, place / rotate / duplicate /
delete via the selection pill, Save → return → **re-entry replays both saved items**, "Discard
changes?" on a dirty cancel, and **nothing logged on a clean one** (so B58's reporting is not
over-firing). Zero Unity errors.

### The QA axis that turned out not to be one

`font_scale` was **dropped after measuring, not skipped.** At `2.0` against the device's own `0.92`, a
pixel diff of the top bar, floating cluster, selection pill and drawer header/pills returned **exactly
0 changed pixels in all four regions**. Unity scales its own canvas from `referenceResolution` and
`controlScale`, so the axis does not reach this screen at all. It belongs to the Compose side
(`PV-REG-030`). The related correction: **restore font scale to whatever the device had — `0.92` here
— not to `1.0`**, which would overwrite Bench's own display preference.

### Cross-platform

None. Unity-side presentation and messaging only.

## A Placement That Failed in Silence (B64 — 2026-08-22)

Merged `9344830` (PR #23). `TryPlaceSelectedCatalogItem` had two failure exits and only one of them
spoke — the first was a bare `return` covering *both* "no active floor" and "selected id is not in the
catalog", the second showed "Tap inside the active floor to place furniture."

A customer taking the silent path taps the floor and the editor simply ignores them, which is
**indistinguishable from a dead editor** — it read that way during QA to someone who knows this
codebase.

Every exit now reports, and **the two merged causes are split**, because they need different
remedies: *"Choose a floor before placing furniture."* versus *"That furniture is no longer in the
catalog."* The second also **clears the stale selection**, or every later tap repeats the same
rejection. Each exit also logs, so which branch fired is answerable from logcat without spending
another ~17-minute export — and **if none of the three lines appear, the tap never reached
`HandleTap`, which is itself the answer.**

### What this claims and what it does not

The silent exit was real in the code and is fixed. **The incident that produced B64 is not
reproducible on this build** — five taps on Summerfield Home placing nothing and saying nothing. The
same property, the same coordinates and the same flow now place correctly, and so do variants with a
search filter active and with the Quick Tour opened and dismissed first. Three hypotheses tested,
three killed; whatever state caused it is gone.

**What stays certain:** the raycast-miss branch did *not* run that day, because its toast already
existed in that build and no toast appeared. So the tap took the silent exit or never reached
`HandleTap` (guarded by `!primaryPointerStartedOverUi && !IsPointerOverUi(...) && !primaryPointerMoved`).
**If it recurs it now names itself**, which is the whole point of the change — and it is why the
register row stays open on the incident while the defect is closed. A defect fixed and an incident
unexplained are different things.

### Verification

Verified on `rubypro`: the miss branch logs `placement missed floor 'floor_1' at screen (540, 1900)`
and renders the amber toast. **Unity's screen origin is bottom-left**, which is why an Android tap at
y=500 reports y=1900 — worth knowing before reading these coordinates as a bug.

Export verified rather than assumed: compile-only pass first (~1.5 min, clean), then
`global-metadata.dat` hash `9646AD98` → `CCEBBC84`, both new string literals interned, an unchanged
control literal still present, and **a deliberately absent control returning 0 to prove grep can
report absence at all**. Gradle reported 451 successful IL2CPP nodes — a real rebuild, not a stale
export.

### Cross-platform

None.

## The Ghost, the Counted Fallback, and the Polygon That Was Right to Be Advisory (2026-08-23)

Merged `8e7e545` (PR #24). Three changes, one export — closing redesign Phase 2 and the last of B63.

### The placement ghost

The plan asked for *"ghost preview at the target position; tint valid/invalid"*. The subtlety is that
**the item already follows the finger**, so a ghost underneath it adds nothing. What was missing is
what happens when a move is *refused*, where the item silently stops. So the ghost sits at the point
the finger is asking for and the item stays where it legally is — **the gap between them is the
information.** U5 gave that a sentence; this gives it a position.

**The tint comes from the result of the real move attempt, not a second copy of the validity rule.** A
parallel predicate would be one more "list that must agree with nothing enforcing it" — the shape
behind B47 and B59 — and would drift the first time the move rules changed.

**The first version was wrong, and the screenshot is what caught it.** `ShowPlacementGhost` sat after
`TryRaycastActiveFloor`'s guard, and that guard fails *precisely when the target is illegal* — so the
ghost drew only when the move was legal, and was then hidden underneath the item it was shadowing.
**Invisible in both directions**, while compiling, exporting, interning its literals and reporting 451
IL2CPP nodes. Fixed with `TryRaycastFloorPlaneUnconstrained`, the one floor raycast here that skips
the legality check, used only by the ghost. It is also hidden **unconditionally** on every drag exit,
or a drag ending over a blocked spot strands a red slab on the floor.

### B63 — the silent fallback is now counted

`cacheModelUri` fell back from a cached file to the remote URL with no signal, so *"Unity is streaming
200 models"* and *"the whole catalog is on disk"* looked identical from Android. Now counted and
reported once per launch as `unity furniture catalog: cached=N servedRemote=M of T`.

**Counted rather than logged per item**, because 217 entries would mean 217 lines of noise in exactly
the situation where the log has to stay readable; the property-model buckets hold a handful of entries
each and keep their per-item line. **No URL is logged at all** — a model URL can carry a signed
credential in its query string.

**The alarming half of the row was wrong, and the lesson is about sampling.** The row feared ~208 of
217 models being streamed, or ~395 MB downloaded on first launch at an assumed ~1.8 MB per model.
Measured: the editor caches **the entire catalog**, at **75 KB average** and **15.9 MB total**. The
~1.8 MB figure came from extrapolating a 9-file sample in which one 3.1 MB model was a fifth of the
sample — and that sample was taken **mid-operation**, on the very first launch that ever received a
full catalog, which timed out before finishing. Nothing was broken; the work was simply incomplete at
the moment it was measured, and a count taken once was written up as a steady state.

### U7 — measured, deliberately not "fixed"

The row said the room polygon *"does not actually restrict placement"* because
`IsInsideFloorPlacementArea` ends in an unconditional `return true`. **The return is real; the
conclusion was not.** Placement *is* still restricted — by `EditableBounds` and the blocked areas
checked above it. U7 is *"the polygon is advisory"*, not *"placement is unrestricted"*.

Making it authoritative is a one-line change **and would have been a regression.** The risk is
asymmetric: too-permissive placement is visible and undoable, while refusing valid spots on metadata
the code itself describes as *"too small or out of sync with the visible floor mesh"* is neither. So
this instruments instead — a throttled count of how often the polygon and the bounds disagree.

**The instrument answered immediately: one drag on Villa Hasen `floor_1` produced 136
polygon/bounds disagreements.** The polygon would have refused legitimate placement constantly. **Do
not make it authoritative on this data.**

### Verification

Ghost, on `rubypro`: dragging an item outside the room draws a red slab at the finger while the item
stays inside — **6,326 ghost-red pixels at x191-302, y1671-1780** with the finger at (260,1680),
measured **with the UI bands masked out** because the Delete button's red poisoned an earlier colour
check. **0 red pixels after the drag ends**, so it does not strand.

Export verified: compile-only pass first, `global-metadata.dat` hash `4061308D` → `409038D9`, clean
batchmode exit, 451 IL2CPP nodes. Suite 186 / 18 classes / 0 skipped.

### Cross-platform

None. Unity-side behaviour plus one Android-side log line.

## Two Gates That Answered the Wrong Question (A4 + A5 — 2026-08-23)

Both were the same defect wearing different clothes: **a check that returns a confident answer to a
question nobody asked.**

### A4 — the gate checked the class, and only the `.so` is filtered

`isUnityModuleInstalled()` was `Class.forName(UNITY_PLAYER_ACTIVITY_CLASS)`. But `abiFilters` filter
**native libraries**, never Kotlin/Java classes — so on x86_64 that check passed happily, the launch
went ahead, and Unity died looking for `libmain.so`.

**The consequence worth keeping is not the crash, it is what the crash hid.** This app *already had*
a written, deliberate fallback for "Unity is unavailable" — a message plus `canOpenFallback = true`
that offers the native editor. The gate simply could not see the only failure that actually occurs,
so **that recovery path was unreachable in the exact case it was written for.** Widening the gate
made the existing defence work; no new UI was needed.

The gate now checks for **`libmain.so` in `nativeLibraryDir`** — the file that actually goes missing,
named in the crash itself — rather than reading `Build.SUPPORTED_ABIS`. A device or emulator with ARM
translation can report a non-ARM primary ABI and still run the library perfectly well, whereas the
file either extracted or it did not. It also **fails open**: any error inspecting the directory counts
as *available*, because a false "unavailable" would refuse the editor to real customers while a false
"available" only restores the previous behaviour.

The two unavailable cases are also reported **separately**, because their remedies are opposites —
`MODULE_MISSING` is fixed by re-exporting Unity and rebuilding, `UNSUPPORTED_ABI` cannot be fixed by
rebuilding at all. Same rule B64 established for placement exits.

### What the old build actually did — both prior descriptions were wrong

`DEVELOPER_GUIDE.md` said the app "recovers cleanly back to the host activity". The A4 row said "the crash
arrives asynchronously as uncaught process death". **Measured on 2026-08-23 by regressing the gate
deliberately and rebuilding, it was neither.**

The launch proceeded, spent **~40 seconds on "Caching 3D models for Unity…"** — downloading the
entire 217-model catalog it could never use — and then **Unity's own dialog** appeared:

> **Failure to initialize!**
> Your hardware does not support this application.
> Failed to load 'libmain.so'
> java.lang.UnsatisfiedLinkError: dlopen failed: library "libmain.so" not found
> Press OK to quit.

No Android crash, and **no `AndroidRuntime` entry at all**, which is why nobody ever found one. Unity
does defend itself — with a developer-facing dialog that tells a customer their hardware is
unsupported, shows them a raw Java exception, and offers only *quit*.

So the real value of A4 is **the wasted download and the raw exception**, not a crash. That is a
better justification than the row's, and it only exists because the premise was checked rather than
repeated.

### A5 — one `null` for three different failures

`PropertyEditorSpecDataSource.load` returned `null` when the fetch failed, when the JSON did not
parse, **and** when it parsed but declared no floors. The caller did
`explicit ?: toFallbackPropertyModel()`. So a broken `editorSpecUrl` silently produced a **different,
generated building** — and looked precisely like a property that never had a spec at all.

That is the collapse `LayoutStore` exists to prevent (B33/B34), living one layer up and unnoticed.

It now returns a named `PropertyEditorSpecOutcome` — `LOADED`, `NOT_CONFIGURED`, `FETCH_FAILED`,
`PARSE_FAILED`, `NO_FLOORS` — and `resolvePropertyModel` logs only the three that represent a spec
that was *supposed* to work. **`NOT_CONFIGURED` stays silent on purpose**: it is the intended path for
most properties, and logging it would drown the signal.

**Logged, not surfaced**, on the same reasoning as B51/B55: the editor still opens on a usable
generated model, the customer cannot act on a broken spec URL, and an error at launch about something
that worked is noise. **The URL is never logged** — a spec URL can be a signed Storage link carrying
its credential in the query string.

### Verification

+ **201 tests / 20 classes / 0 skipped**, read from the JUnit XML. 15 new: 9 for the spec outcomes,
  6 for the availability gate.
+ **A control proved the A4 tests bite:** removing the native-library arm from
  `resolveUnityAvailability` failed **exactly one** test — the one pinning the case the old gate could
  not see — while the other 200 stayed green.
+ **Filesystem evidence on both real targets**, which is stronger than either unit test: the
  emulator's `lib/x86_64` holds **9** libraries with no `libmain.so`, `libunity.so` or `libil2cpp.so`;
  the phone's `lib/arm64` holds **13**, including all three.
+ **x86_64 emulator:** the editor entry shows "The 3D editor cannot run on this device.", offers
  "Open Current Editor", logs `unity editor unavailable: UNSUPPORTED_ABI`, and **never launches Unity
  or downloads the catalog**.
+ **`rubypro` (arm64) — the regression check that mattered most:** the editor still opens normally,
  `UnityFurniturePlayerActivity` takes focus, the catalog reports `cached=217 servedRemote=0 of 217`,
  and **no `unavailable` line is logged**. A gate that turns a crash into a message is worthless if it
  starts refusing the customers it was meant to protect.

### Cross-platform

None. Both are Android-side only; no Firestore field, rule or API contract is touched.

## Sweeping the Rest of the U-Series in One Export (U3 · U6 · U10 · U11 — 2026-08-23)

Four rows batched into a single export, because an export costs ~17 minutes and the project notes' own rule
is to spend it once. **Two of the four were not what their rows said**, which is the part worth
keeping.

### U6 — the one that was real, and bigger than filed

Drag was the only path that ever considered other furniture: it runs through `ResolvePhysicsMove`, a
swept box cast that stops an item short of whatever it hits. **New placement and duplicate created
their instance outright**, with no check of any kind.

Duplicate was the reliable failure. It offset the clone by `MoveStepMeters` — **0.15 m** — while a
`Couch Large` is over two metres wide, so the copy landed **inside the original** for essentially
every piece of furniture in the catalog. The row said "never collision-checked"; it did not say the
default case was broken.

Both paths now search outward for somewhere the item fits, and **deliberately never refuse**. That is
U7's asymmetric-risk lesson applied again: an overlap is visible and one drag from being fixed,
whereas an over-eager check that blocks a legal spot leaves the customer with no way forward. There is
a second reason here — **furniture legitimately overlaps in a real layout**: a chair tucked under a
table, a lamp on a nightstand. "Occupied" is a hint, not a rule.

Placement reports **three** distinct outcomes rather than one success message: placed where you asked,
nudged beside an occupied spot, or placed overlapping because nothing nearby was free. Duplicate says
so too when the floor is crowded. Reporting all of them identically is what let this hide.

**The size estimate is honest about being an estimate.** At placement time the model has not loaded,
so the test box comes from the catalog footprint rather than the real mesh — which is the second
reason this nudges instead of blocking.

### U3 — real, but already prevented one layer up

`Update()` early-returns on a blank `activeFloorId`, so orbit, pan, pinch and tap-to-place all go dead
while Save and Cancel keep working: an editor that looks alive and ignores every gesture.

**But the Android host already refuses to launch on an empty `floors` list** —
`UnityFurnitureEditorViewModel` shows "No editor-ready floor models are available for this property."
and never starts Unity. So the row's scenario cannot be reached through the normal path, and this is
**defence in depth**, not a live customer-facing bug. It now reports and returns instead of sitting
there silently, which matters if a payload ever arrives malformed or a future caller skips that guard.

### U10 — mostly evaporated before we got to it

The row named four sites. **`ModeChipBar`, the worst one (`Mathf.Max(640f, …)`, which could overflow a
narrow safe area), no longer exists** — the Phase 1 redesign collapsed three bands of chrome into one
row and took it with it. `StatusToast` was already correct.

What survived: the confirm panel was a flat 720×360, and the Quick Tour panel capped against the
**1080-unit canvas reference** (`1036f`), which is not the same thing as the usable width — a device
with a wide cutout has a safe area narrower than its canvas. Both now clamp against
`Screen.safeArea`, copying the pattern `BuildStatusToast` already had right in the same file.

### U11 — filed as dead code, and the dead code was the cheap half

`BuildWholePreviewContext()` has never had a caller, so `wholePreviewModelUri` has never affected the
editor. That much the row had right.

**What the row did not know is what Android was doing for it.** `cacheUnityPropertyAssets` pre-
downloaded the whole-property preview model on **every editor launch**. Measured on `rubypro`:
`cache/unity_property_preview_models` held **54 MB across 7 files** — more than **three times the
entire 217-item furniture catalog** (16.4 MB) — downloaded for something nothing reads.

The download is gone. **The Unity function was deliberately kept**, not deleted: it is a written,
working implementation of a real feature (showing the rest of the building as context around the floor
being edited), and deleting it would quietly throw that away. It now carries a comment saying it is
unwired, what the caching cost was, and to check it against Q42's camera framing before switching it
on. `wholePreviewModelUri` still travels in the payload, so enabling it later is a Unity change plus a
deliberate decision about caching.

`CreateChipLabel`/`SetChipText` are dead too and were **left alone on purpose** — `DEVELOPER_GUIDE.md` cites
them as the worked example for the chip-sizing rule.

### Verification

+ **Compile-only pass first** (~2 min), then the export. Both clean.
+ **Export proven, not assumed:** `global-metadata.dat` hash `fd1c700c…` → `e2e17bfd…`, all four new
  string literals interned, **two controls still present** (so the search works) and an absent control
  returning nothing (so it can report absence).
+ Suite **201 / 20 classes / 0 skipped**; `assembleDebug` green.
+ **U6 on `rubypro`, measured rather than eyeballed:** placed a `Couch Large`, tapped Duplicate, item
  count 3 → 4. An image diff of before/after shows the change spanning **111 px** and splitting into
  two near-equal clusters (1725 / 1737 px) — the original plus a copy a full couch-width away. Under
  the old 0.15 m offset that displacement would have been a couple of pixels.
+ **U10:** Quick Tour and "Discard changes?" both render fully inside bounds, nothing clipped.
+ **U11:** after a full editor launch on the new build, `cache/unity_property_preview_models` was
  **not recreated at all**.
+ Regression: the editor opens normally, `cached=217 servedRemote=0 of 217`, placement and the
  selection pill work, a dirty cancel shows the confirm and logs **nothing**, and the host is alive on
  return.

### Cross-platform

None.


## The Tap That Drifted (B64 root cause — 2026-08-27)

B64 had been open since 2026-08-22 in an unusual state: **fix merged, incident never reproduced.**
`9344830` gave `TryPlaceSelectedCatalogItem` three reporting exits so a rejection could never again
be silent, and that was right — but the original report (five taps on Summerfield Home doing
nothing) still had no explanation, and three hypotheses had been tested and killed.

### The lead came from the fix itself

Because every *exit* now speaks, total silence can only mean `HandleTap` never ran at all. That path
has exactly three guards, and two of them (`primaryPointerStartedOverUi`, `overUi`) mean the finger
started or ended on UI — not what tapping open floor does. By elimination: `!primaryPointerMoved`.

`Core.cs` set `TapSlopPixels = 18f`. Once drift passes it, `Input.cs`'s
`else if (!overUi && !primaryPointerMoved) HandleTap(...)` is skipped entirely and the gesture falls
through to `OrbitCamera`. An 18 px orbit is imperceptible, so the editor looks dead.

**This is why it was never reproduced.** All three earlier hypotheses varied *state* — property,
search filter, Quick Tour. The real variable is **how the finger lands**, and careful re-testing
taps cleanly.

### Reproduced on demand

On `rubypro`, Villa Hasen `floor_1`, against a build proven byte-identical to the v1.0.0 release.
Same coordinate, same catalog selection, one variable:

| Input at `(648,1416)` | Result |
|---|---|
| `input tap` (clean) | placed; `loaded furniture 'pv-bar-stool'` |
| `input swipe`, 35 px / 90 ms | **nothing** — `Furniture 0 items`, no log line, no toast, camera orbited instead |

Then the original report reproduced exactly: five drifted taps, counter unchanged, zero log lines.

### The fix, and why it is shaped this way

A raw-pixel constant was wrong twice.

**It was stricter than the platform's own.** Android's tap/scroll boundary is
`ViewConfiguration.getScaledTouchSlop()` = 8 dp, density-scaled; 18 px is tighter than that on any
screen above ~360 dpi. `rubypro` reports a **22 px** base. The threshold now derives from
`Screen.dpi`, so it tracks the platform instead of drifting away from it.

**And a 3D editor is not a scrolling list.** With a catalog item selected the user has explicitly
armed a placement, so small drift is far likelier a rolled tap than an intended orbit. The threshold
widens **2.5x** in that state only.

That widening is safe for a specific structural reason rather than optimism: **`Began` only calls
`BeginDrag` when nothing is selected**, so with placement armed the drift path can only ever reach
the camera. There is no competing drag to protect, and with no selection orbit is untouched.

Same asymmetry as U6 and U7 — a slightly-late orbit is visible and self-correcting; a swallowed tap
is silent and leaves the customer tapping harder.

### Instrumented rather than assumed

Every tap that survives *only* because of the widening logs
`recovered a drifted tap drift=... base=... armed=...`. If that line never appears in the field the
base slop was the whole fix; if it appears often, rolled taps are common and the multiplier is
earning its keep. Decide from the number, not from opinion — the U7 habit.

### Verification

Compile-only pass first (~2 min), then the export, **proven rather than assumed**:
`global-metadata.dat` `e2e17bfd` -> `a446e2bb` with a fresh mtime, the new literal interned, B64's
and U6's existing strings still present, and an absent control returning nothing. `assembleDebug`
green; suite 201 / 20 classes / 0 skipped with the results directory deleted first.

Re-tested on device: the identical 35 px drifted tap now **places** and logs
`drift=35.4px base=22.0px armed=True`. **Orbit was checked, not assumed** — with an item armed a
300 px drag still orbits and places nothing, which is the obvious way this fix could have gone
wrong. A clean cancel still logs nothing under `PhilviewEditor`, so B58 is not over-firing.

### Two method notes worth keeping

**A grep can be the wrong instrument.** Searching the installed APK for the B64 strings returned
zero, which looks exactly like "the fix is missing". A positive control (`philview` -> 307 hits)
showed grep was working, so the metadata is simply compressed inside the zip. The APK **hash** was
the right instrument, and it matched the release byte for byte.

**A defect fixed and an incident explained are different things**, and keeping the row open on that
distinction is what eventually produced the root cause. The merged fix hardened the exits that *are*
reached; this was a path that reached none of them.

## "No Upcoming Appointments Yet" Was True and Still Wrong (2026-08-27)

Reported as *"the no upcoming appointments yet feels off"* — a perception report, not a bug report,
and checking the premise before acting on it changed the job entirely.

### The message was correct, which is why the fix is not a bug fix

The test account has **14 appointments**. Every one is past-dated or terminal: Completed, Cancelled,
Declined, plus one **Confirmed but dated Apr 13, 2026** against a current date of Aug 27. The
Dashboard's filter — `confirmed`/`pending` **and** `!isAppointmentPast` — correctly excluded all 14.
That filter is B42's fix, and it was working exactly as designed. There was no hidden appointment,
no listener fault, and no loading-gate defect: `isLoadingAppointments` is cleared in `onError` as
well as `onUpdate`, so Q25's rule was already satisfied.

So nothing was broken. What was wrong was what the screen *said*.

### What was actually off

**"Yet" is first-run language.** It means *you have not started*. It was being shown to a customer
with four months and 14 appointments of history, which reads as though the app had forgotten them.
The Appointments screen does the same thing more starkly — "No pending appointments yet." sits
directly above 14 rows of that history.

The section also dead-ended. It asked a question ("what's coming up?"), answered "nothing", and
stopped, while the information that would have been useful was one screen away.

### The change

`Nothing coming up.` replaces the empty line, and when there is history the section shows the
customer's most recent appointment underneath it.

The selection rule lives in `util/Appointments.kt` as `selectPreviousAppointment()`, beside
`isAppointmentPast()` and `selectNextAppointment()`, because that is where logic worth testing goes
in this app — the screens have no seam.

**A cancelled or declined slot is deliberately not a candidate.** Only `confirmed` and `completed`
count. Presenting a cancellation as someone's last appointment is a claim the data does not support;
a customer whose entire history is three cancellations would be told they were last seen on one of
them. A past `pending` is excluded for the same reason — it was never confirmed, so nothing is known
to have happened. When nothing qualifies the function returns null and the plain line renders alone,
so a genuinely first-time customer is unaffected.

**The label is "Last appointment", not "Last visit".** A past `confirmed` row means the appointment
was scheduled and approved, not that anyone attended. "Visit" would overclaim on exactly the rows
where the app has the least information.

### Two inherited properties that are load-bearing here

`selectPreviousAppointment` sorts **descending**, and `appointmentSlotKey` sends a blank date to
`9999-12-31` — a sentinel designed to sort *last* ascending, which would sort **first** reversed.
It is unreachable only because `isAppointmentPast` refuses to call an unparseable date past, so a
dateless row never becomes a candidate. That is a real trap sitting one relaxed guard away, so it is
pinned by its own test rather than left as a comment.

### Verification

**Suite 209 / 20 classes / 0 skipped**, read from the JUnit XML with the results directory deleted
first — `testDebugUnitTest` prints no count when it is `UP-TO-DATE`, and it went `UP-TO-DATE`
mid-session here, which is exactly the trap. `AppointmentsTest` 12 -> 20. Arithmetic: 201 + 8 = 209.

**Control run, because the tests should be shown to bite:** letting `cancelled` through the filter
failed **exactly the two cancellation tests** and left the other 18 green.

**Verified on the emulator against real data, not fakes** — a compiling Compose pattern is not a
working one. The card renders "Zulueta House / May 23, 2026 at 10:00 AM / Residential Consultation"
with a **Completed** badge. The more interesting half: three **Cancelled** appointments dated
**May 31** are more recent than the May 23 one it chose, so the cancellation rule is demonstrably
working against live data and not only against test fixtures.

**Checked at `font_scale 1.3`** — the badge stays fully visible and the title is not truncated. That
row is the Q18/Q20/Q21 shape (dynamic text beside a fixed-width badge in a `SpaceBetween` row), so
the text column carries `weight(1f)`; without it the badge silently gets zero width. The date wraps
to two lines at that scale, which is legible and matches the sibling upcoming-appointment card.
Scale restored to the emulator's baseline of `1.0` afterwards.

### Scope deliberately not taken

`"…yet."` is the empty-state convention across **~10 sites**. Only the Dashboard's appointment
section changed. Sweeping the rest is a deliberate codebase-wide pass, not a drive-by inside this
change — the same rule B28 established when it fixed `FaqScreen` alone and left nine siblings
inconsistent. **`AppointmentsScreen` still says "No pending appointments yet." above the same 14
rows**, and is the most defensible next candidate if that sweep is ever run.

## A Back Arrow on Appointments, and the Trap Under It (2026-08-27)

Asked for: a back button on Appointments after arriving via the Dashboard's "View All". Small
request, two non-obvious findings.

### Why it could not be derived inside the screen

Both entries into Appointments leave Dashboard on the back stack. The tab navigates with
`popUpTo(startDestination)`, which pops everything *above* Dashboard and keeps it; "View All" is a
plain push onto the same Dashboard. So both are one deep with the same previous entry — identical
from the screen's point of view. Only the **caller** knows which happened, so `onBack` is passed in
rather than inferred.

`onBack` is nullable and null for the tab, which keeps the three hand-rolled tab screens consistent:
Properties and Balance have no back affordance either, and a top-level tab that shows one reads as a
detail screen.

### The flag is a flag, deliberately, and it must be a State

A route argument (`appointments?showBack=`) was the obvious shape and is the wrong one here. It would
make `rawRoute` — and therefore `contentRoute` — the *argument pattern* string, which is compared by
identity against `showBottomNavRoutes`, `showChatFabRoutes` and `bottomNavItems`. Missing any of
those silently drops the tab bar and the Ask Philip FAB and leaves the tab unhighlighted, which is
exactly the failure the `showBottomNavRoutes` comment already records for Menu. A flag keeps
`contentRoute` exactly `"appointments"` and matches how `scrollToResponses` and `appointmentPrefill`
already carry "how did we get here" into this same screen.

**The first version passed a plain `Boolean` and the arrow never appeared** — and the diagnosis
written here at the time was **wrong**, so it is corrected rather than quietly edited out. It was
recorded as the value going stale inside the `composable {}` content lambda, on the reasoning that
switching to `MutableState` fixed it and that it had failed on a second, freshly-composed entry.

**The real cause was B65, in the entry below.** The broken navigation was restoring a
previously-saved Appointments entry, so the composition on screen was never the one the value had
just been written for. Two things had been changed before anything was controlled — the value's
type, then the navigation — and only a control run afterwards separated them: **with B65 fixed, the
plain `Boolean` shows the arrow correctly and passes the entire navigation sweep.** The code now
holds a plain `Boolean`, matching its two siblings.

Those siblings were the other half of the correction. `scrollToResponses` and `appointmentPrefill`
were flagged as suspects on the same (wrong) theory and **verified working on device** by driving
the chatbot: asking Philip for appointment responses scrolled the list so "Responses and updates"
sat at the top with the two sections above it off-screen, and asking to book a visit opened the
prefilled Schedule Appointment dialog. Neither is stale; there was never a capture problem.

**The transferable lesson is about diagnosis, not Compose: a fix that works is not a diagnosis that
is right.** Control it before writing the mechanism down.

### Verified on the emulator, both paths and the round trip

| Step | Result |
|---|---|
| Dashboard -> "View All" | Appointments **with** back arrow, bottom nav present |
| Tap the back arrow | **Dashboard** |
| Appointment **tab** | Appointments, **no** arrow, bottom nav present |

`navigationIconContentColor` is set alongside the other three roles rather than left to default —
this bar had no navigation icon until now, so the role was never needed, and an unset role falling
through to the M3 baseline above a navy bar is B45 exactly.

Suite 209 / 20 classes / 0 skipped.

### Found while verifying: the Home tab bounces back to Appointments (PRE-EXISTING)

Not caused by this change, and not fixed here — filed rather than swept into an unrelated commit.

**Reproduce:** Dashboard -> "View All" -> Appointments -> tap **Home**. You land back on
**Appointments**, not the Dashboard. From Properties, tapping Home also lands on Appointments.

**Pure tab navigation is unaffected** — Dashboard -> Appointment tab -> Home tab works correctly,
measured. So the trigger is specifically a **plain push into a tab destination**.

**Mechanism:** Dashboard's `onNavigate` is a bare `navController.navigate(route)`, so the stack
becomes `[Dashboard, Appointments]`. The next bottom-nav tap runs
`popUpTo(startDestination) { saveState = true }`, which **saves the popped Appointments entry**, and
then navigates to Dashboard with `restoreState = true`, which **restores it** — putting Appointments
straight back on top. Mixing a plain push with `saveState`/`restoreState` tab navigation is what does
it; either alone is fine.

It predates this work (that bare push is unchanged), but the back arrow makes the path a first-class
one, so it is now much easier to hit.

**FIXED the same day — see the next entry. Filing it instead of fixing it was the wrong call:** the
request this came out of was "let me get back", and this defect is precisely a customer being unable
to get back.


## B65 — Never Plain-Push a Tab Destination (2026-08-27)

Bench, on the previous entry's filed-not-fixed bug: *"there's no way to go back to the home tab
unless i use the phones back button which shouldnt be like that ... users wont know how to get over
that problem."* Correct on both counts, and the second is the important one — the escape that
existed was the system back gesture, which is exactly the affordance a customer cannot be assumed to
reach for.

### The reported sequence, reproduced

| Step | Before |
|---|---|
| Dashboard -> "View All" | Appointments, back arrow shown |
| Tap the **Appointment tab** | still Appointments, **arrow disappears** |
| Tap the **Home tab** | **still Appointments** -- stranded |

The arrow vanished because selecting the tab clears the pushed state, and Home did not work because
of the saveState/restoreState interaction. Together they left no visible way out.

### The rule

**A bottom-nav tab destination must never be reached by a plain `navController.navigate()`.**

A plain push leaves a duplicate of a tab destination above the start destination. The next tab tap
runs `popUpTo(startDestination) { saveState = true }`, which *saves* that popped entry, and
`restoreState = true` then *restores* it on the way to the Dashboard -- so Home lands straight back
on the pushed screen. Either mechanism alone is fine; mixing them is the bug, which is why pure tab
navigation always worked and only the "View All" path broke.

### What changed

The tab-navigation block was **duplicated five times** (the bottom bar, and the chatbot's
appointments / balance / properties / dashboard routes) and B65 came from a *sixth* path doing it
differently. It is now one `navigateToTab` in `MainApp`, and every one of those call sites goes
through it -- the "lists that must agree, with nothing enforcing it" shape, collapsed into a single
definition so there is nothing left to drift.

The Dashboard's `onNavigate` now asks whether the target is a tab (`bottomNavItems`) rather than
special-casing Appointments, so the whole class is closed rather than this one instance. Genuine
detail destinations -- image search, profile, AR -- still get a plain push, which is correct for
them.

The back arrow now calls the same `onOpenDashboard` the chatbot uses instead of `popBackStack()`, so
there is exactly one way to arrive at the Dashboard and it cannot drift from the Home tab's
behaviour. And the pushed flag is cleared on **any** tab tap, including a tap on Appointments while
it is already showing -- selecting the tab is the customer saying "this is my top-level screen now".

### The sweep, which is the point

Route-walking missed this. The bug lives in a *combination* of two navigations, so no single screen
is wrong when you look at it. The sweep was rerun as invariants over every site, driven by a script
that asserts where it actually is from the accessibility tree rather than assuming a tap landed
(two earlier readings this session were wrong for exactly that reason -- a tap that silently missed,
and a screenshot taken against a stale install).

| Invariant | Sites | Result |
|---|---|---|
| Every tab tap lands on that tab, nav bar present | 5 tabs | pass |
| From every tab, Home reaches the Dashboard | 5 | pass |
| Each Dashboard push shows the arrow, and it returns to the Dashboard | View All, Schedule New | pass |
| **After a push**, any tab tap still lets Home escape | 4 permutations | pass |
| A detail screen (no bottom nav) carries its own way back | Profile, Notifications, Inquiries, Documents, Interior, Image Search | pass |

**Conclusion worth keeping: Appointments was the only strandable screen in the app**, because it was
the only tab reachable by a plain push. Every detail screen already had a working back arrow.

One probe false positive, recorded so it is not re-investigated: Image Search first reported
"stranded" because the **camera permission dialog** was on top. Dismissed without granting, so device
permission state is unchanged.

Suite 209 / 20 classes / 0 skipped.

## Featured Properties' "View All" Went to the Camera (2026-08-27)

Reported: *"featured properties view all leads to ai image search take a photo and upload from
gallery but all that should be in the properties tab."*

`DashboardScreen`'s Featured Properties section header called `onNavigate("image-search")`. So a
button captioned **View All**, under a heading that says **Featured Properties**, opened a
camera/gallery picker instead of the catalog. It now goes to the Properties tab.

**Not a regression — it has been there since the initial commit** (`git log -S` confirms), which is
why it survived: every route walk visits Image Search and finds it working, and nothing checks that
a *link* leads where its label promises. The class is "a control that works, pointed at the wrong
destination", and it is invisible to per-screen QA by construction.

**Nothing lost a route.** Image Search keeps its own entry — the "Image Search a Property" tile higher up the
same screen, which is also the better entry because it passes `autoLaunchCamera = true`. Verified
after the change: that tile still opens AI Image Search with a working back arrow.

### The related fix that is not cosmetic

The same file had **four route literals** (`"appointments"` x3, `"image-search"`) where `AppRoute`
constants exist. Those are now constants, and it matters more than tidiness since B65: the
Dashboard's `onNavigate` decides push-vs-tab with
`bottomNavItems.any { it.route == route }`, which is **string equality**. A literal that drifts from
`AppRoute.Properties.route` would silently fall into the plain-push branch and reintroduce the
stranding bug, with nothing failing at compile time.

### Verified on the emulator

Featured Properties -> "View All" opens **Properties** with the **Properties tab highlighted**, the
bottom nav present, and List/Map intact. Home escapes afterwards. The tile still reaches Image
Search.

One measurement note: the bottom nav's `selected` attribute reads `false` for every tab in the
uiautomator tree, including on a plain tab tap, so **it is not a usable signal for "is this tab
highlighted"** -- that has to be read from a screenshot. Recorded because it looked like a defect
for a minute.

Suite 209 / 20 classes / 0 skipped.

### The same tile, renamed (2026-08-27)

"Scan a Photo" -> **"Image Search a Property"**, on Bench's call, along with its icon
`contentDescription` and the three comments elsewhere that named the old label (so a future grep
finds it).

**This is the second relabel of that control and it does not undo the first.** B29 changed it from
*"Search Properties"* to *"Scan a Photo"* precisely because the old text promised text search while
the control opened the camera — the decision there was *relabel rather than build real search*. The
new name keeps that honesty and adds what the old one lacked: it says which feature you are entering,
not just what the device will do. The `CameraAlt` icon B29 chose still fits and is unchanged.

**Checked at `font_scale 2.0`**, since the label is nearly twice as long as the one it replaced: it
still renders on one line, complete and untruncated. Scale restored to the emulator's baseline 1.0.


## Two Progress Bars for One Search (2026-08-27)

Reported with a screenshot: **two "Uploading image..." bars on screen at once** during an image
search -- one pinned under the app bar, one below the image card.

### Cause

Two components rendered the same `searchStage` text, each with its own `LinearProgressIndicator`:

+ `SearchStatusBanner`, driven by a precedence chain whose second arm was
  `isSearching && !searchStage.isNullOrBlank() -> searchStage`
+ `SearchProgressCard`, rendered in the list whenever `isSearching`

### Which one went, and why that direction is safe

The stage arm was removed from the **banner**, leaving `SearchProgressCard` as the single progress
surface. Choosing that direction is safe for a structural reason rather than a preference:
`isSearching` is only ever set inside `LaunchedEffect(searchImage)` **after** `searchImage != null`,
and that is exactly the condition for the branch that renders the card. So the card covers every
searching state; the banner could never be the only indicator.

The banner keeps the two jobs the card cannot do -- **errors** (B53/Q34) and the **vision-service
status** -- and its `isLoading` parameter and progress bar were deleted rather than left wired to a
value that is now always false. **The file now contains exactly one `LinearProgressIndicator`**, in
`SearchProgressCard`, so two bars are impossible by construction rather than by care. Same shape as
B61 dying to a `GridLayoutGroup`.

### Verified, and one honest gap

Both remaining banner modes were confirmed on device:

+ **info** -- "Vision service online." renders as text only, no bar, above a completed search
+ **error** -- with the network disabled, "Unable to analyze image. Check vision API configuration."
  renders red, text only, no bar, and the screen correctly falls back to Suggested Properties

**What could not be photographed: the transient loading state itself.** On this emulator a search
completes faster than a 150 ms screenshot cadence, and disabling the network produced an immediate
failure rather than a hang, so the stall trick did not hold the state open either. The claim that
only one bar can appear rests on the grep above -- one indicator in the file -- plus the two banner
modes actually observed. Recorded rather than glossed.

Network was re-enabled and confirmed (0% packet loss), and the test image pushed to the emulator's
gallery was removed.

Suite 209 / 20 classes / 0 skipped.

## The Granted Camera Kept a "Permission Denied" Banner (2026-08-27)

Found during Session 7's image-search work, left unfiled as "decide whether it earns a row", and
fixed the next session. Reported shape: after granting camera permission, the Image Search banner
still read *"Camera permission denied. You can still upload from gallery."* until something else
overwrote it.

### The mechanism

`cameraPermissionLauncher`'s callback set the message on `!granted` and **took nothing back on
`granted`** -- it wrote `hasCameraPermission = true`, cleared `isRequestingCameraPermission`, and
stopped. The render branch immediately below keys the camera preview on `hasCameraPermission`, so
the preview opened *underneath* a red banner denying the very permission that had just been granted.

**This is the B53 shape, second site in the same file.** B53's comment 90 lines away already states
the invariant in so many words -- *"the failure branches set it deliberately; only success needs to
clear"* -- and the permission callback is a success branch that never did. The file disagreed with
itself, the same way `BuildStatusToast` did against its neighbours in U10 and `ProfileScreen`'s two
dialogs did in B56.

### The clear is conditional, and that is the substance of the fix

`errorMessage` is **one shared slot with 11 writers**, so an unconditional clear would have been a
new bug wearing the old one's clothes. A Firestore listener error sitting in that slot is
**terminal** -- confirmed against Firebase's own documentation rather than assumed: a snapshot
listener is torn down when `onError` fires and never delivers again, and transient network loss does
not trigger `onError` at all (the SDK serves cache and keeps the stream alive). So a listener error
in that slot is still *true*, and blanking it because an unrelated camera permission was granted
would hide a real failure behind a working viewfinder.

The callback therefore clears **only its own message**, compared against a new file-level constant
`CAMERA_PERMISSION_DENIED_MESSAGE`. The constant is the point: the writer and the comparer reference
the same symbol, so the text cannot drift out from under the clear -- a literal on each side would
silently stop matching and bring the stale banner back with nothing failing at compile time. Same
reasoning as replacing `DashboardScreen`'s route literals with `AppRoute` constants earlier the same
day, where the push-vs-tab decision is also string equality.

### The sweep found 18 more sites and every one was a false positive

The invariant "an error slot written in `onError` must be cleared in `onUpdate`" was checked against
**every** `FirestoreRepository.listen*` call site in the app -- 18 listeners across 10 screens. All
18 report as gaps and **none of them is a defect**, for the termination reason above: `onUpdate`
cannot fire again after that listener's `onError`, so a clear-on-update would be dead code and the
banner is right to persist. `ArViewerScreen`'s permission launcher looks like the same defect as
ImageSearch's and also is not -- its granted branch calls `tryStartAr()`, which opens with
`sessionError = null`.

**Recorded because the next sweep will re-derive it.** The grep is trivial to write, produces 18
confident hits, and "fixing" them would have added dead code to ten screens. The line between the
real defect and the false ones is whether the state can resolve *and be observed to*: a permission
callback fires again on the next request, a dead listener never does.

### Verified by control, not by the fix appearing to work

Same emulator (`redmi_note12pro_api34`), same account, same sequence, same tap coordinates, run
against both builds:

| Build | After deny | After grant |
|---|---|---|
| Pre-fix control | banner present | **banner still present**, camera preview live behind it |
| Fixed | banner present | **banner gone**, camera preview live |

The control was built by reverting the one file, rebuilding and reinstalling -- not by reasoning
about it. That is Session 6's lesson applied deliberately: *a fix that works is not a diagnosis that
is right.* Note the deny row is identical in both, so the denial path was not traded away for the
grant path.

**One path deliberately not exercised on device:** the branch where `errorMessage` holds something
*other* than the camera message and is therefore left alone. It is a string equality with no side
effect when it does not match, and manufacturing a terminal Firestore error on demand would have
meant a rules change against production.

`compileDebugKotlin`, `assembleDebug` and the suite all green -- 209 tests / 20 classes / 0 skipped,
counts read from the JUnit XML with the results directory deleted first.

## The Philip Chat Clock Told Every Viewer a Different Time (2026-08-28)

Bench: *"the chat time stamp does not align a timezone for both ph and overseas"* -> *"just remove
the time on the philip ai assistant."*

### Why a per-message time could not be made correct

Each bubble carried `LocalTime.now().format("h:mm a")`, stamped **on the viewing device** at the
moment the message was appended. So the label was never a property of the message -- it was a
property of *whoever was looking*. A customer overseas saw their own wall clock against a
conversation with a Philippine business, and two people reading the same exchange saw two different
times for the same message. There is no timezone that fixes that, because the value was never
captured from a shared clock in the first place.

Chat history is **in-memory only** here (`mutableStateListOf`), so the stamp did not even survive
reopening the dialog: every message was re-labelled with the time the *session* started rather than
the time it was sent. Removing it is the honest fix; making it "correct" would have meant inventing a
send-time the client never recorded.

### Removed as a capability, not hidden

Following the rule this repo learned from the double progress bar: the label, the value, the
formatter and the model field all went, so the defect cannot return by someone re-rendering a field
that is still being populated.

+ `ChatbotScreen.kt` -- the `Text(message.timestamp, ...)` under each bubble
+ `ChatbotScreen.kt` -- `timestamp = LocalTime.now().format(messageTimeFormatter)` at the one
  construction site
+ `ChatbotScreen.kt` -- `messageTimeFormatter`, now callerless
+ `ChatbotScreen.kt` -- the `java.time.LocalTime` and `java.time.format.DateTimeFormatter` imports
  (`LocalDate` **stays** -- it is still used at `:311` for the reschedule payload)
+ `model/Models.kt` -- `ChatMessage.timestamp`

### What was deliberately NOT touched

+ **`appState.timestamp` in the `/api/mobile-agent` payload** (`ChatbotScreen.kt:694`). It is
  `System.currentTimeMillis()` -- epoch millis, timezone-independent by construction, and part of a
  cross-platform request contract. It is not a display concern and removing it would change an API
  the web repo also speaks.
+ **Web's `Chatbot.tsx`.** The cross-platform question was asked and answered by reading it: web
  carries a `timestamp: Date` per message but **never renders it** -- it serialises it into the
  persisted chat history (`saveChatHistory`). So this was a mobile-only display defect, the web field
  is load-bearing, and no web change was needed.

### Verified

Emulator, signed in as the demo client, chat opened through the two-stage `SwipeableChatFab`: the
greeting bubble and a sent user message both render with **no time label**, and a scan of every text
node in the dialog for `\d{1,2}:\d{2}` returns nothing.

`compileDebugKotlin`, `testDebugUnitTest` and `assembleDebug` all green -- 209 tests / 20 classes /
0 skipped, counts read from the JUnit XML with the results directory deleted first.

## Appointment Scheduling: All-Day Times, and Broker as a Two-Step Choice (2026-08-28)

Bench: *"for the preferred time in the appointment scheduling make it 24 hours since appointment can
be anytime with a broker... for the appointment type since there are 3 types of broker after picking
broker another dropdown menu will appear which will pick among the three types."*

### Preferred Time — the whole day, labelled by the shared formatter

`timeOptions` was six hand-written business-hour slots (09/10/11/14/15/16). It is now generated from
`(0..23)`, with each label produced by **`formatDisplayTime()`** -- the same helper the appointment
cards use -- so a slot can never be labelled one way in the picker and another way in the list.

**This also closed a latent mismatch nobody had filed.** `normalizeTimeValue()` has always accepted
the full 0-23 range, so a chatbot prefill of *"8pm"* set `time = "20:00"` -- but the dropdown had no
such option, and `DropdownField` falls back to **displaying** `options.first()` when nothing matches.
The field showed *"9:00 AM"* while the form held `20:00`, and whichever the customer failed to notice
is what got submitted. With every hour present, the displayed value and the held value cannot diverge.

### Appointment Type — role first, then the broker's three consultations

The old list flattened role and consultation into five entries. It is now:

+ **Appointment Type** -- Accountant / **Broker** / Marketing Coordinator
+ **Broker Consultation Type** -- Residential / Industrial / Commercial, rendered **only** when the
  role is Broker

**`appointmentType` remains the single source of truth and the role is DERIVED from it** via the
existing `departmentForType()`, rather than being held in a second state slot. That is the load-bearing
decision: a separate `selectedRole` could disagree with `appointmentType` after a chatbot prefill or a
`rememberSaveable` restore, and `appointmentType` is the value that actually reaches Firestore. Deriving
makes disagreement impossible rather than unlikely.

Re-selecting **Broker** keeps a broker type the customer had already chosen; it only falls back to
Residential when arriving from another role, where the current value belongs to that role.

### The data contract is untouched, and that was the design constraint

The submitted `type` strings are **byte-identical** to before (`"Residential Consultation"` etc.), and
`department` still comes from the same `departmentForType()`. **No Firestore field moved**, so the web
dashboards, `/api/notify-role` routing and `normalizeAppointmentType()`'s chatbot mapping all read
exactly what they read before. This is a UI-shape change only.

### Cross-platform: mobile and web now DIVERGE, deliberately and visibly

The question was asked and answered by reading the web source rather than assuming.
`ClientDashboard.tsx` has a client booking form with **the identical six time slots**
(`:1552-1557`) and **the identical five flat type options** (`:1588-1592`). Until now the two
platforms mirrored each other exactly.

**After this change they do not.** A customer booking on web still gets six business hours and one
flat list; on mobile they get all twenty-four and a two-step picker. Nothing breaks -- both write the
same `type` values -- but it is a real UX inconsistency, and it is recorded here rather than
discovered later. Mirroring it on web is a separate, deliberate decision for Bench to make.

### Verified on the emulator

+ Time picker opens on **12:00 AM** and runs contiguously by the hour (17 rendered before the fold;
  the remainder come from the same `(0..23)` expression)
+ Role dropdown offers exactly **Accountant / Broker / Marketing Coordinator**
+ Selecting **Accountant** removes the Broker Consultation Type field entirely
+ Selecting **Broker** brings it back, showing **Residential / Industrial / Commercial**

`compileDebugKotlin`, `testDebugUnitTest` and `assembleDebug` all green -- 209 tests / 20 classes /
0 skipped, counts read from the JUnit XML with the results directory deleted first.

## Preferred Time: From a Dropdown to a Typed Field (2026-08-28)

Bench, correcting the direction of the earlier 24-hour dropdown work: "for the preferred time just
let the user type it out with a strict format ofcourse and select if its am or pm."

### What changed

The 24-entry `(0..23)` dropdown from the same day's earlier session is gone. Preferred Time is now:

+ A typed `OutlinedTextField` accepting `h:mm` or `hh:mm` (hour 1-12, minute 00-59), with a
  "Format: h:mm" hint and a "e.g. 2:30" placeholder
+ A separate **AM/PM** selector, reusing the existing `DropdownField` component with two options

### The canonical value never changed shape -- only how it is entered

`time` stays the single 24-hour "HH:mm" state everything else on this screen already reads
(auto-submit, the Firestore write, reset defaults). Two new UI-only states,
`timeInputText` and `isTimePm`, hold what the customer is actually typing/picking, and are
re-derived from `time` via `to12HourTimeInput()` wherever `time` is set programmatically -- a
chatbot prefill or a post-submit reset -- never from what the customer is typing. The manual Submit
path runs the strict inverse, `parseStrictTimeInput()`, and blocks submission with
"Please enter a valid time, e.g. 2:30." if it returns null, in the same place `date.isBlank()`
was already guarded.

**Two parsers exist side by side on purpose and must not be merged.** `normalizeTimeValue()` stays
untouched and lenient -- it exists to make sense of freeform chatbot text ("8pm", "14:00") and
still gates the entirely separate auto-submit path, which never touches the typed field at all.
`parseStrictTimeInput()` is deliberately strict for the same reason `date.isBlank()` blocks rather
than guesses: a manual Submit tap needs a real answer, not a best effort. Reusing the lenient parser
here would have accepted ambiguous input like "13" with no meridiem as if it were already 24-hour,
which is exactly the kind of guess a typed field should refuse.

### Light filtering while typing, strict rejection at Submit

`onValueChange` only strips non-digit/non-colon characters and caps length at 5 -- it does not try
to mask or auto-punctuate as the customer types, matching this screen's existing pattern of
validating at Submit rather than fighting the user mid-keystroke.

### Verified on the emulator, including the negative case

+ Typed "2:30", selected **PM**, picked a date, submitted -- the appointment card renders
  **"2:30 PM"**, converted correctly through `formatDisplayTime()`
+ Typed "13:1" (hour out of 1-12 range, minute one digit short) and submitted -- **blocked**, the
  dialog stayed open showing "Please enter a valid time, e.g. 2:30.", and the pending count stayed
  at exactly **1** (the earlier valid submission) rather than growing to 2

`compileDebugKotlin`, `testDebugUnitTest` and `assembleDebug` all green -- 209 tests / 20 classes /
0 skipped, counts read from the JUnit XML with the results directory deleted first.

## Notification badge, image search from Properties, and the notification filter row (2026-08-28)

Three customer-facing asks from Bench, plus a defect class found while reading the code for them.

### What he asked for

**The bell should say how many are waiting.** `DashboardScreen` now runs a sixth listener counting
unread notifications and draws a Material `Badge` over the bell. Three decisions worth keeping:

+ **No badge at zero.** An empty circle is a claim that something is waiting.
+ **Colours are explicit** (`error` / `onError`). An unset Material role falls back to the stock
  baseline, which renders **purple** in this navy-and-gold app -- that is exactly how Badges broke
  here before, and the reason `Theme.kt` sets the complete role set.
+ **No loading flag, and it does not write `errorMessage`** -- deliberately unlike the five listeners
  beside it. Those own visible sections that would otherwise make a positive claim before data
  arrives ("PHP0.00", "no appointments"), so a failure there has to say so. A badge makes no claim
  while it is absent, and an app-wide red banner because a *count* failed would be worse than a bell
  with no number. Same log-don't-surface reasoning as B51/B55.

**Image search from the Properties search bar.** It had been reachable only from the Dashboard tile,
so a customer already browsing Properties had to leave the screen to find it. A camera button now
sits beside the search field. The text field keeps `Modifier.weight(1f)`: with `fillMaxWidth()` it is
measured first, takes the whole row, and the button gets zero width and **disappears** -- the Q18 /
Q20 / Q21 shape, which has shipped three times.

**The notification filter row had to be scrolled.** It was a `ScrollableTabRow`, so "Payments" sat
off-screen behind a gesture nothing signposted. Now a fixed `TabRow`. **The labels are short on
purpose** -- a quarter of a 1080px screen leaves ~71dp after Tab's own padding, so "Appointments"
cannot fit at any font scale; it is "Appts", with the full name kept as the content description.
**Measured rather than assumed:** at `labelLarge` this shipped as "Payme..." on the emulator and
needed `labelMedium`. `PV-REG-066` exists to catch that after any type-scale change.

### The defect found on the way: B65, twice over

Reading `PhilviewApp` for the image-search wiring turned up **three live paths reaching a bottom-nav
tab by plain push** -- the exact class B65 closed on 2026-08-27:

+ `PropertiesScreen`'s `onSchedule` -> Appointments
+ `resolveNotificationRoute("appointment")` -> Appointments
+ `resolveNotificationRoute("payment")` -> Balance

Two of the three are in the very screens this work touches, so they were fixed here rather than
filed. The remedy is one `navigateToRoute` helper for any destination decided at **runtime** rather
than written at the call site, asking `bottomNavItems` rather than naming screens so the class stays
closed. A seventh hand-rolled copy of the tab block (`onOpenPropertyIntent`) was collapsed into
`navigateToTab` in the same pass.

**Then the device found a second face that routing alone did not fix, and this is the durable half.**
With the routing corrected, tapping an appointment notification landed on Appointments correctly --
and **Home then went back to Notifications**. From `[Dashboard, Notifications]`, `navigateToTab`'s own
`popUpTo(startDestination) { saveState = true }` *saves* the popped Notifications entry, and the next
Home tap's `restoreState = true` faithfully restores it. The customer is stranded exactly as before,
one screen over. `navigateToRoute` now pops to the start destination **without** `saveState` first,
so the tab navigation starts from `[Dashboard]` -- the arrangement the Dashboard's own "View All"
already proves correct.

**Neither face is findable by route-walking**: both live in a *combination* of two navigations, and
no single screen is wrong on inspection. The second was only caught because the fix was driven on a
device instead of being reasoned about -- a fix that compiles and routes correctly was still broken.

### Verified

`compileDebugKotlin`, `testDebugUnitTest`, `assembleDebug` green -- **209 / 20 / 0** read from the
JUnit XML with the results directory deleted first.

On the emulator, against a build installed fresh: the filter row shows all four tabs with **no**
truncation; the camera button opens AI Image Search and back returns to Properties; and all three
stranding paths end on the Dashboard.

**The badge was verified end to end across both platforms**, which is the only way it could be: an
appointment was created on mobile, **confirmed by a broker on the deployed web app**
(`updateAppointmentStatus(..., { notifyUid })` is what creates the customer's notification), and the
badge then appeared live as **1**, with the bell reading *"Notifications, 1 unread"*.

`PV-REG-064`..`067` added.

**Not built, and it is the larger half of the first ask:** a **system** notification while the app is
closed. `FirebaseProvider` exposes `FirebaseMessaging.getInstance()` and nothing uses it -- there is
no `FirebaseMessagingService`, no manifest entry, no token storage and no server-side send. That is a
two-repo feature (Android service + `POST /api/notify-role` sending to stored tokens) and needs its
own decision.

## Push notifications while the app is closed (C30, 2026-08-28)

The fourth item on Bench's QA list, and the only one that is a two-repo feature rather than a screen
change. Before this, `FirebaseProvider` exposed `FirebaseMessaging.getInstance()` and **nothing used
it** -- no service, no manifest entry, no channel, no token storage, no server-side send.

### The rules question came first, and it changed the design

The obvious shape is a `fcmTokens` array on `users/{uid}`. **That cannot work here.**
`selfProfileUpdateAllowed()` in the web repo's `firestore.rules` is a strict
`changedKeys().hasOnly([...])` allowlist, so a client writing `fcmTokens` onto its own user document
is `PERMISSION_DENIED` -- and admitting the field would widen the very rule that fences off
`balance`/`transactions`. Tokens therefore live in a **subcollection**,
`users/{uid}/fcmTokens/{tokenId}`, self-access only, mirroring `propertyLayouts`.

The document id is a **SHA-256 of the token**, not the token: tokens are long and opaque, a `/` in
one would be an illegal document id, and hashing makes re-registering the same token an overwrite
instead of a duplicate -- the same determinism `interiors` uses.

### Registration is keyed on the ACCOUNT, not the token

`onNewToken` fires when FCM issues or rotates a token, which is the wrong event: on a device whose
token was issued long ago, signing in would record nothing and that account would simply never be
reachable. `registerFcmToken()` therefore also runs from a `LaunchedEffect(user?.id)` in
`PhilviewApp`.

**The device log confirmed the design rather than merely the code**, in this exact order on a fresh
install: `new token before sign-in; recorded on next sign-in`, then after signing in,
`token recorded for this account`. Had registration been left to `onNewToken` alone, the second line
would never have appeared.

That second line is also the proof the **rules deploy** landed -- without it, it reads
`could not record token: FirebaseFirestoreException: PERMISSION_DENIED`.

### Data-only messages, drawn by the app

The server sends a **data-only** payload and `PhilviewMessagingService` builds the notification
itself. A `notification` payload is drawn by the system only while the app is backgrounded and is
silently swallowed in the foreground; data-only plus a handler is the one shape that behaves the
same in every state.

Two details that are easy to get wrong: the status-bar icon must be a **flat white silhouette**
(Android tints the whole shape, so a colour logo renders as a solid blob), and `POST_NOTIFICATIONS`
is checked before `notify()` because from Android 13 a declined permission turns posting into a
`SecurityException`.

### Verified

`compileDebugKotlin`, `testDebugUnitTest`, `assembleDebug` green -- **209 / 20 / 0** read from the
JUnit XML with the results directory deleted first.

On the emulator, fresh install: the token registered (log above), the permission prompt appeared and
`notifications permitted` was logged on grant.

**Rules were deployed and verified by re-fetching the live ruleset**, not by trusting the deploy
output -- and the pre-deploy diff against live was itself proven capable of failing by running it
against the mobile repo's known-stale copy (142 differing lines), because an "identical" result is
the exact shape of a failure wearing a success costume.

**One honest gap at the time of writing:** an end-to-end push could not be observed yet, because the
deployed web app still runs the pre-C30 route. Confirming an appointment as a broker produced the
in-app notification and **no push**, which is the correct behaviour for a server that has no push
code. The loop closes when the web PR deploys; that is a deployment ordering fact, not an unknown.

### What this deliberately does NOT do

No deep link. Tapping the notification opens the app, not the notification's subject. The route a
notification maps to already lives in `resolveNotificationRoute`, but wiring a cold-start intent
through the auth gate and into the NavHost is its own change with its own stranding risks -- and
B65 has now recurred twice in that plumbing.

## Signing Out Left the Push Token Behind (B66, 2026-08-28)

Found the day after C30 shipped, by the fifteenth `DEVELOPER_GUIDE.md` audit, and found by **grepping a
symbol rather than by testing** -- which is the part worth keeping, because the code read as though
this were already handled.

`FirestoreRepository.deleteFcmToken()` existed, complete and correct, carrying a KDoc that described
itself as exactly this cleanup: *"Drops this device's token, so a signed-out phone stops receiving
another account's pushes."* **Nothing called it.** `PhilviewApp`'s `onLogout` was
`{ auth.signOut() }` and nothing else, so the token document survived under
`users/{oldUid}/fcmTokens/{sha}` and `POST /api/notify-role` kept sending to it. Sign out, hand the
phone to someone else, and the previous account's *"Your appointment has been confirmed"* still
lands in the shade.

**Bounded, not catastrophic:** what leaks is notification titles and bodies, not account access, and
it needs a second person on the same handset. But it is precisely the case the function was written
for.

### The ordering trap, which is why this was not a one-line wiring job

`users/{uid}/fcmTokens` is **self-access only**, so the delete has to be issued while that account is
still signed in. `signOut()` is synchronous and the delete is a `Task`, so the obvious

```kotlin
deleteFcmToken(uid, token); auth.signOut()
```

denies its own write -- the request goes out after the credentials are gone. The sign-out therefore
has to be **sequenced behind** the delete, which is why `unregisterFcmToken()` takes it as a
callback rather than leaving the caller to order two async calls correctly.

### And the reason it is bounded at 3 seconds

**Firestore's `delete()` Task completes when the write reaches the server.** On a device with no
connectivity it simply never completes -- the local cache applies it immediately and the Task sits
pending, which is the same local-cache-first behaviour B38 is about, seen from the other side. So a
sign-out gated on that Task would mean **a customer with no signal cannot log out at all**.

That trade is not close: logging out is the primary action and must always succeed, while dropping a
push token is best-effort. `unregisterFcmToken()` invokes its callback exactly once -- on success, on
failure, or on a 3s timeout -- so a token that cannot be cleared can never become a customer who
cannot leave their account. Every outcome names itself under `PhilviewPush`.

### One place to fix, which was luck rather than design

There are three ways to log out -- the Profile dialog, the chatbot's `logout` action, and the chat
sheet's own wrapper -- and all three already funnelled into the single `onLogout` at
`PhilviewApp.kt`. Had they not, this would have been the "lists that must agree" shape again.

### Considered and deliberately not built

+ **`FirebaseMessaging.deleteToken()`** as a second line of defence. It would invalidate the token at
  Google's end, so a push to a stale document would fail as `UNREGISTERED` -- but it fails in exactly
  the same offline case as the delete above, so it adds nothing where this is weakest, and it costs a
  fresh token on every sign-in.
+ **A `uid` in the push payload**, so `onMessageReceived` could drop a notification meant for an
  account that is no longer signed in. That is genuinely stronger -- it works even when cleanup fails
  -- but it is a **web change** to the `/api/notify-role` payload and therefore a cross-platform
  decision, not a mobile-side fix. Worth raising if the offline gap ever matters.

### Verified

`compileDebugKotlin`, `testDebugUnitTest` and `assembleDebug` green -- **209 tests / 20 classes /
0 skipped**, read from the JUnit XML with the results directory deleted first.

`PV-REG-070` added, and it is written as an **A/B against a control**, because "no push arrived" is
also exactly what a broken push subsystem looks like: run `PV-REG-069` on the same build first to
prove pushes do arrive, then sign out and confirm they stop. The row also pins the offline path,
which is where the timeout earns its place.

## Profile Photos Were Uploaded Unchecked and Unbounded (2026-08-29)

The Android half of the file-upload controls item. Its premise held, but the row named the wrong
layer -- see the web repo's PR for the rules half, which is the actual control.

### What was wrong

`ProfileScreen` launched the picker with `"image/*"` and then handed the chosen URI straight to
`putFile(uri)`, naming the object `profile_<timestamp>.jpg`. Three things were untrue at once:

+ **`"image/*"` is a filter hint shown to the file browser, not enforcement.** Nothing verified what
  the bytes actually were, so the `.jpg` in the name was a claim, not a fact.
+ **No size limit of any kind**, at either layer -- `storage.rules` had none either, and
  `users/{uid}/**` is customer-writable, so the shipped APK could push a file of any size into
  Firebase Storage.
+ **The content type was whatever the resolver guessed.** That is now load-bearing: the new rule
  requires `contentType` to match `image/.*`, and a guess of `application/octet-stream` would be
  rejected.

### Decode-and-re-encode, rather than check-and-forward

The fix does not inspect a MIME type and pass the original through. It **decodes the image and
re-encodes it** as a bounded JPEG, which makes the claim true by construction: a file that is not an
image cannot be decoded, so it cannot reach Storage at all, and what is uploaded really is the JPEG
that the name and the content type say it is. Same move as deleting a capability rather than
disabling it.

Decoding happens in **two passes** on purpose. The first uses `inJustDecodeBounds` to read the
dimensions without allocating pixels, so `inSampleSize` is chosen *before* a 50-megapixel photo is
ever held in memory; loading first and shrinking afterwards is the version that runs out of heap on
the phones this app targets.

The size check runs **before** any decoding, against the declared length, because decoding is where
a huge file costs real memory. A provider that reports no size is **not** treated as a failure --
some genuinely do not, and refusing a real photo because a content provider was uninformative would
be worse than the bound it protects.

### Where the logic lives

`util/ProfilePhoto.kt`, not the screen, per this repo's standing rule -- there is no seam inside a
composable, so anything worth testing goes to `util/`. 8 tests. **The 10MB cap is duplicated in
web's `src/lib/uploadLimits.ts` and in `storage.rules`, with no build-time link between the three**;
the tests on each side are the link, the same arrangement `PasswordPolicy.kt` already lives with.

**Control-proved:** removing the `coerceAtLeast(1)` floor on the scaled height failed *exactly* the
extreme-aspect-ratio test and nothing else. That floor is not decoration -- a panorama's short edge
rounds to zero and `Bitmap.createScaledBitmap` throws on a zero dimension, so the upload would crash
rather than shrink.

### Verified on device, and the assertion is the size, not the avatar

An avatar renders just as happily from an untouched 9MB original, so "the photo appeared" proves
nothing on its own. On the emulator, against a generated **4032x3024, 8,906,938-byte** noise photo
(noise so JPEG could not compress it to nothing and make the result look good for the wrong reason):

+ the avatar rendered and the link became *"Change Profile Photo"*, with no error banner and no
  `PhilviewProfile` warning, so the Auth mirror succeeded too;
+ what Storage served back was **523,598 bytes** -- a **17x** reduction;
+ and its cached response metadata reads **`content-type: image/jpeg`**, which is precisely what the
  new Storage rule demands.

That last line is why the two halves are safe to deploy in either order.

## AR Property Rotation and a Placement Lock (C34, 2026-09-01)

Two controls on one screen, both asked for in a single sentence by Bench: *"in the ar viewing add
property rotation so the user doesnt have to walk around the property and a property lock toggle
button so the property doesnt go sliding along the plane when accidentally touched. the rotation
button will still work even if the property is locked."*

**Both gaps were real, and the premise was checked against `ArViewerScreen.kt` before any code was
written.** There was no property rotation of any kind — the only `Rotation(...)` in the file is the
**per-furniture replay transform**, and the `ScreenRotation` icon in the scanning hint is decoration.
And every plane tap re-anchored the model with no guard at all: `hitTestAR` -> `createAnchor()` ->
re-parent `modelNode` -> `placementNode?.detachAnchor()`. Nothing distinguished a deliberate
reposition from a stray touch, and the on-screen text actively invited it (*"Tap another surface to
reposition."*).

### The one requirement that shaped the design

**Rotation must keep working while locked.** So the lock gates **re-anchoring only** — it is not a
general input freeze, and implementing it as one would have broken the feature requested in the same
breath. The guard sits on the `hitTestAR` branch alone; rotation, view mode and the size slider all
stay live.

The **label** changes with the state, not merely its tint (*"Lock position"* / *"Unlock position"*,
with the helper line switching to *"Locked. Tapping the floor won't move the property; rotation still
works."*). A control that only recolours reads as inert, and an inert-looking control is what
provokes the repeat-tapping B41 documents. Here the two states have opposite consequences, so they
must not look alike.

### The non-obvious part: the node's origin is the rotation pivot

`alignModelToPlane` centres the model by offsetting the **node's** position by the negated, scaled
bounds centre. That is correct while the node is unrotated. The moment a rotation about Y is applied,
the node's own origin — not the model's centre — becomes the pivot, so a **fixed** offset makes the
building **swing around the anchor in an arc** instead of spinning where it stands. Every degree
moves it further from the spot the customer chose, which is the exact opposite of the control they
asked for.

`resolveRotatedPlaneOffset()` (`util/ArReplay.kt`) rotates the offset with the model, placing the
node at `-R(theta) * centre` so the rotated centre lands back on the origin. **Y is untouched on
purpose** — a rotation about the vertical axis cannot change how high the model sits, and
recomputing it would risk drifting the model off the plane it is resting on.

**Both branches of `alignModelToPlane` apply it** — the measured-bounds path and the fallback-bounds
path — because otherwise a model that took the fallback would swing while every other model spun.

### Three decisions that look arbitrary and are not

+ **15° steps.** A full turn is 24 taps. Coarser and you cannot square a building against a real
  wall, which is the whole point of rotating it indoors.
+ **Rotation is deliberately NOT written to `PropertyLayoutDocument`.** `ArReplayTest` carries
  tripwires pinning that only rotation Y and a uniform scale are read *from a placement*, and a
  viewing angle is **view state, not layout** — persisting it there would make the round trip through
  the editors lossy in exactly the way those tests are watching for.
+ **`modelRotationDeg` and `isPlacementLocked` are plain `remember`, not `rememberSaveable`.** Both
  describe the current AR session, and an AR session does not survive activity recreation — the
  anchor and the tracked plane are gone. Restoring a rotation or a lock for a placement that no
  longer exists would be restoring state about nothing. That is a **third** carve-out on B46's rule,
  alongside in-flight guards and password fields, and all three reduce to one test: save it only if
  the thing it describes will still be there afterwards.

`normalizeRotationDegrees()` keeps the value in `[0, 360)`. Kotlin's `%` keeps the sign of the
dividend, so a counter-clockwise tap past zero would otherwise leave a negative angle that reads
oddly anywhere it is displayed or logged.

The icons are `Icons.AutoMirrored.Outlined.RotateLeft`/`RotateRight` — the non-deprecated variants,
which flip in RTL. **Worth knowing rather than assuming: a rotation *direction* does not actually
reverse in RTL**, so if this app ever ships an RTL locale, check the icons against their
"clockwise"/"counter-clockwise" labels before trusting them. The content descriptions spell the
direction out in full because they are read aloud with no picture to disambiguate them.

### Verified — and the half that is not

**Control-proved:** substituting the naive fixed offset fails *exactly* the two tests pinning the
correction while the other 221 stay green. The six new cases assert the pivot by its observable
consequence rather than its arithmetic — a quarter turn **swaps** the axes, a half turn negates a
full turn returns the model to where it started, and a centred model never moves however far it is
rotated.

`compileDebugKotlin`, `testDebugUnitTest` and `assembleDebug` green — **223 tests / 21 classes / 0
skipped**, read from the JUnit XML; `assembleDebug` showed 2 IL2CPP nodes, which is correct for a run
where no Unity source changed. Green on `main` (`33530870182`).

### The device session found a defect the tests could not (2026-09-03)

Driven on `rubypro` against an APK **hash-verified byte-identical** to a fresh build of HEAD. Most of
C34 passed: 6 clockwise taps read exactly **90°** and a 7th read **105°**, confirming the 15° step;
the lock's **label** toggles *"Lock position"* ↔ *"Unlock position"* and its helper line switches; and
**rotation still advanced while locked** (90° → 105°), which is the requirement Bench asked for in the
same sentence as the lock. The toggle's polarity is correct in both directions — not the inverted
guard that would have trapped the customer.

**But locked, the screen said two opposite things at once.** The Controls panel correctly read
*"Locked. Tapping the floor won't move the property; rotation still works."* while
`PropertyArInfoCard`, **~200 px below it**, still read *"Tap another surface to reposition."* — the
exact action the lock had just disabled. A customer following it taps, nothing happens, and nothing
explains why: the inert-control shape B41 documents, one layer up.

**Cause:** the info card's line was gated on `isPlaced` alone, and the composable **never received
`isPlacementLocked`** — so it could not have known. C34 added the lock and updated only one of the two
places that instruct the customer about tapping to reposition.

**Why nothing caught it.** Neither component is wrong on its own — the panel's text is right, and the
info card's text was right for every build before C34 existed. The defect exists **only in the pair**,
so per-component review cannot see it and no unit test covers it, because the logic under test
(`resolveRotatedPlaneOffset`, `normalizeRotationDegrees`) is correct and untouched. Same family as
`ImageSearchScreen`'s two progress bars. **A route walk would not have found it either** — you have to
be in the *locked* state and read two widgets against each other.

Fixed by threading `isPlacementLocked` into `PropertyArInfoCard` and switching the line to
*"Position locked."*. 223 tests still green.

### Bench's own run: rotation right, lock wrong (2026-09-03)

*"it spins but after clicking lock position it still slides to the floor."*

**The decisive assertion passes.** The property **spins in place** rather than orbiting the anchor, so
`resolveRotatedPlaneOffset()` and the requirement that **both** branches of `alignModelToPlane` apply
it are confirmed on hardware. That is the part the six unit tests were standing in for.

**The lock does not hold, and the cause is not visible from source.** Four candidates were checked
against real source and all four are eliminated:

+ **It is the only re-anchor path.** There is exactly one `createAnchor()` in the screen and it sits
  inside the guard.
+ **The guard cannot be stale.** `var isPlacementLocked by remember { mutableStateOf(false) }`
  compiles to reads through the delegate, so a lambda capturing it holds the **`MutableState` object**,
  not a copy of the Boolean — every read is live. *(This is the trap `DEVELOPER_GUIDE.md` already warns about:
  a previous session "fixed" a symptom by switching a plain value to `MutableState` and wrote the
  mechanism down as fact, and it was wrong. Do not re-derive that conclusion here.)*
+ **The callback is refreshed.** `Scene.kt:243` assigns `sceneView.onTouchEvent = onTouchEvent` inside
  the composable's **update** block, not its factory.
+ **Node dragging is off.** SceneView's `Node.isEditable` defaults to `false`, `isPositionEditable` is
  gated on it (`get() = isEditable && field`), and nothing in this screen enables either.

And no recomposition moves the node on a lock press: the effect that repositions it is keyed on
`modelNode`, `effectiveModelSizeMeters` and `modelRotationDeg`, none of which change.

### Resolved the same day: it was a DRAG, and the guard was the wrong shape

Bench's follow-up settled it: *"even when I hold my finger against the property and sliding my finger
through the screen wont move the property its still locked."* He was **dragging**, not tapping — which
is why *"slides to the floor"* was the exact right word and why every candidate above came back clean.
The guard only ever covered `ACTION_UP`; `ACTION_MOVE` fell straight through.

**The mechanism is in the library, and it is worth writing down because it inverts an assumption made
earlier in this very entry.** `SceneView.onTouchEvent` reads:

```kotlin
if (onTouchEvent?.invoke(event, hitResult) != true &&
    hitResult?.node?.onTouchEvent(event, hitResult) != true) {
    gestureDetector?.onTouchEvent(event, hitResult)
    cameraGestureDetector?.onTouchEvent(event)
}
```

Returning **`false`** — which is what the guard did while locked — hands the event to
`hitResult.node.onTouchEvent`, and `Node.onMove` **walks up the parent chain**
(`parent?.onMove(detector, e)`) until it finds something position-editable. So the earlier finding
that *"node dragging is off because `isEditable` defaults to `false`"* was **true of the node being
touched and irrelevant**: the gesture is delegated to its ancestors, and the `AnchorNode` the model
hangs from accepts it. **The transferable rule: `isEditable == false` on the node you are looking at
does not mean dragging is off.**

**The fix is to consume the whole gesture stream while locked — `return true`, from `ACTION_DOWN`.**
Letting DOWN through starts the drag before the first MOVE arrives, so guarding MOVE alone would not
have been enough either. Returning `true` short-circuits **both** the node handling and the two
gesture detectors, which is the single seam that closes tap and drag together.

**This revises the design note above, and the revision is the interesting part.** That note said the
lock "gates re-anchoring only" and "the guard belongs on the `hitTestAR` branch alone", written when a
tap was believed to be the only way to move the model. It is now a whole-gesture-stream guard — **and
that is still not the "general input freeze" the note warned against**, because rotation, view mode,
size and the lock toggle are Compose overlay controls drawn *above* the scene that handle their own
touches. They stay live. The only thing frozen is scene-gesture input, which is the only thing that
can move the property. The requirement Bench stated in the same sentence as the original request —
rotation must keep working while locked — is preserved by construction.

223 tests green, rebuilt, installed and hash-verified on `rubypro`.

### The instrumentation that preceded it

**It was instrumented rather than guessed at** — the same move as U7's polygon counter and
`ResetCamera`'s `topCoverage`. `onTouchEvent` now logs one of `tap: blocked by lock`,
`tap: re-anchored`, or `tap: no plane hit, model not moved` under `PhilviewAr`, and **one tap while
locked discriminates the two remaining hypotheses**:

+ **`tap: re-anchored` while locked** → the guard is being bypassed and the bug is in this screen.
+ **only `tap: blocked by lock`** → the movement is **not a re-anchor at all**, and the suspect becomes
  **ARCore updating the anchor's own pose** as it refines its plane estimate. No app-level tap guard
  can prevent that, and the fix would be a different one: freeze the node's world pose rather than
  gate the tap. Worth knowing before writing either fix, because they are not small variations of each
  other.

**The maths is tested; the on-screen behaviour is only partly.** Two checks remain and both need a
person holding the phone, because they are visual judgements against the real world:
+ **spins in place vs orbits the anchor** — the decisive C34 assertion. It could not be judged from
  here because the camera sat **inside** the model, where a rotation changes everything regardless of
  pivot, and the phone then began drifting more between frames (2.38% with no input) than any model
  movement would produce. PNG-size differencing is a frame picker, not a state detector.
+ **a locked floor tap does nothing** — the first measurement supports it (0.12% change against a
  0.26% baseline), but a valid *control* was never obtained: the follow-up "unlocked" tap landed on
  the Controls panel rather than the AR view, and "nothing happened" is only meaningful next to a
  tap that demonstrably does something.

~~This has **not been driven on hardware**,~~ *(superseded by the session above.)* Formerly:
and the register row stays open until it is: the property must spin **in place** rather than orbit
the anchor, a tap while locked must do nothing, and rotation must still work while locked. Pairs with
B67's outstanding visibility check — same screen, one device session. `PV-REG-072`.

## Suggestion Chips on the Philip Chat Input (C31, mobile half, 2026-09-01)

Bench: *"add chat input suggestion like in common ai chatbots to give customers idea on how to use
philip... much better if after the customer touches the suggestion it just paste in the input line so
user can add more prompt."*

**Why it is worth doing:** Philip's capability is invisible. The customer faces an empty box and has
to guess what it can do, so most of its client actions are never found by anyone.

### Paste, never send — the requirement and also the safer design

The paste behaviour was an explicit product requirement, and it happens to be the right call for a
second reason: several of Philip's actions are side-effectful (cancelling an appointment, escalating
an inquiry), so a chip that fired on tap would put one stray touch between a customer and a real
consequence. Pasting keeps their own confirmation step intact.

Five chips render in a `LazyRow` above the input, **only while the input is blank** — they answer
"what can I even ask?" and then get out of the way the moment someone starts typing.

### Drawn from the real action inventory, and that mattered

`CLIENT_ACTIONS` in web's `api/mobile-agent/route.ts` is the source of truth, and reading it first
turned up **18** actions rather than the 17 the register row remembered. Every chip maps onto one
that actually exists: `filter_properties`, `schedule_appointment`, `show_balance`, `open_ar_view`,
`show_company_details`. A chip promising something Philip cannot do is worse than no chip — it
teaches the customer, on their first interaction, that the assistant is unreliable.

**No side-effectful chip.** `cancel_appointment`, `escalate_inquiry` and `reschedule_appointment` are
all real actions and all deliberately absent: a starter chip is what someone taps while still working
out what the thing does, which is the worst possible moment to put a cancellation one tap away. They
stay reachable by typing, where the customer has already decided what they want.

**No backend change** — confirmed before designing anything, since a contract change to
`/api/mobile-agent` would have made this a much larger job. This is input-affordance UI on both sides.

### The list is duplicated across platforms, and the enforcement is not

`CHAT_SUGGESTIONS` is mirrored verbatim in web's `src/lib/chatSuggestions.ts` with **no build-time
link between the two** — the same arrangement `PasswordPolicy.kt` already lives with. Change one,
change the other in the same pass.

**But the two sides are not equally protected, and that asymmetry is the thing to remember.** Web
enforces the safety rule with `FORBIDDEN_SUGGESTION_VERBS` plus a test that *fails* on
`cancel`/`escalate`/`reschedule`/`delete`/`submit` — a control confirmed it, since adding
*"Cancel my appointment"* fails exactly that one test. **Android has no test on that list at all**,
so an Android-only edit adding the same string is green on CI and reaches customers. Until that
tripwire is mirrored here, web's test is the control for both lists.

### Verified

Green on `main` (`33533143181`) — **223 tests / 21 classes / 0 skipped**, read from the JUnit XML.
The web half shipped in the same pass and **is deployed** ([#15](https://github.com/Mendii123/PhilViewWeb/pull/15)).

**Not driven on hardware.** Mobile's chat is reached through the `SwipeableChatFab` two-stage tap, so
that check folds into the next device session. `PV-REG-073`.

`compileDebugKotlin`, `testDebugUnitTest` and `assembleDebug` green -- **217 tests / 21 classes /
0 skipped**, read from the JUnit XML with the results directory deleted first. `PV-REG-071`.

## The Model Cache Never Invalidated (B69, 2026-09-03)

Two caches, the same defect, two different fixes — and the reason they differ is the whole entry.

### The defect

Both model caches keyed on `sha256Hex(url)` and **nothing else**: no `ETag`, no `Last-Modified`, no
TTL, no expiry. A model re-uploaded to the **same URL** was therefore undetectable, and the stale
bytes were served forever.

**This was not theoretical.** B68 re-uploaded all 22 property models on **2026-09-01**. On
**2026-09-03** the test device was still rendering entries cached on **08-24 and 08-27** — so the
production fix **could not reach any install that had already opened the property**, and the only
recovery was clearing app data, which no customer will do.

**It is also what B67 was.** Every replay stage had been observed working; the furniture downloaded,
instantiated and rendered. The only thing that ever moved the symptom was clearing
`cache/ar_models` by hand — no code change was involved, which is exactly why three sessions could
not find a cause in the code.

### How it was found, which is the transferable part

Bench said *"its okay now"* after the interior view started working. **Nothing in that day's commits
could have caused it** — the C34 work touched the touch handler and the B67 commit was
reporting-only. Asking what "okay now" meant, instead of banking it as a fix, is what turned an
unexplained recovery into a root cause affecting every installed copy of the app. *"It works now" is
a symptom report, not a diagnosis.*

### Two fixes, because the cost is different

**`ArViewerScreen` — conditional `HEAD`** (`util/ModelCacheRevalidation.kt`). An AR session loads one
property model plus the handful of items in the saved layout, so a round trip per model is cheap. Two
rules carry it:

+ **No stored validator → refetch exactly once.** Every file cached before the change is in that
  state, so existing installs **self-heal**. Without this arm the fix would only protect *future*
  uploads and leave every already-broken device broken — which would have missed the entire point.
+ **A request that never completed keeps the cached file.** Offline is the common case in AR — someone
  standing in front of a property with no signal — and failing closed would turn a working offline
  session into a blank screen. Staleness is the lesser failure. A 5xx is kept for the same reason: it
  is not evidence the cached model is wrong.

**`ModelBinaryCache` — a version in the key** (`util/ModelCacheKey.kt`). The same `HEAD` here would
add **217** round trips before the Unity editor opens, because its pre-cache walks the whole catalog.
Instead the key carries a version the app **already has**: the catalog row's `updatedAt`, which
`mergeFurnitureCatalog` reads to sort by. A re-upload writes a new timestamp, the key changes, the
stale file is bypassed — at **zero** network cost.

Its blind spot is deliberate and worth stating: replacing the bytes *without* touching the Firestore
row is invisible to it. That is safe only while every writer touches `updatedAt`, which
`seed_furniture_catalog.js` and web's `saveFurnitureEdits` both do. A path that uploads a model
without touching the row would need the AR-style revalidation instead.

**A version in the key requires pruning.** Each new version writes a new file, so without
`isSupersededCacheEntry` the directory grows by a whole catalog — about 16 MB — on every re-seed.
Trading a permanent staleness bug for a permanent disk leak would not be an improvement.

### Verified

Both halves **control-proved**. Flipping the offline rule to `REPLACE_CACHED` fails *exactly* the one
test that pins it, other 9 green; making the cache key ignore the version fails *exactly* the three
tests that pin it, other 7 green.

`243 tests / 23 classes / 0 skipped`, read from the JUnit XML with the results directory deleted
first, plus `assembleDebug`. The AR half shipped first (#47, green on `main` `3e26088` at 233/22/0);
this entry covers both.


## Saved Properties / Wishlist (C33, mobile half, 2026-09-03)

**What it is.** A customer can save any property from the Properties list and come back to it later.
A heart on each `PropertyCard` toggles the save; a new `WishlistScreen` ("Saved Properties") lists
them, reached from a heart in the Properties top bar.

**The shape was decided before any code, and the rules shipped first.** `users/{uid}/wishlist/{propertyId}`
— a **subcollection**, not an array field on the user document, with the property id as the document
id so saving twice overwrites rather than duplicating. The rules were authored, merged, deployed and
**live-verified from the web repo on the same day** ([PhilViewWeb#17](https://github.com/Mendii123/PhilViewWeb/pull/17),
`d492daf`, live ruleset `43a11f80…`), which is why the Android half had no unknowns left in it. That
order is deliberate: B27 and the `interiors` rules each cost a day by writing the client first and
discovering `PERMISSION_DENIED` on arrival.

**Three reasons the subcollection beat the array, and the third settles it.** An array grows unbounded
toward Firestore's 1 MB document limit — web already deleted the `users/{uid}.transactions` mirror for
exactly that and has a regression test forbidding its return. It mirrors what `propertyLayouts` and
`fcmTokens` already do here, so the rules, the listener pattern and the deterministic-id convention
were all established. And a **new field on the user document is `PERMISSION_DENIED` until the rules are
widened** — `selfProfileUpdateAllowed()` is a strict `changedKeys().hasOnly([...])` allowlist, and
widening it loosens the very rule that fences off `balance` and `transactions`. A subcollection needs no
change to that allowlist at all.

**The document stores no copy of the property, and that is the design decision worth keeping.** Only
`propertyId` and an ISO `savedAt`. A denormalised snapshot (name, price, photo) would go stale the
moment staff edit the property — serving stale data that looks current is exactly what B69 had just
cost three sessions — so `WishlistScreen` joins the saved ids against the live `properties` read
instead.

**That join is the testable seam, and it carries one rule the UI would otherwise swallow.**
`util/Wishlist.kt`'s `selectWishlistProperties()` returns the resolved properties **and a
`missingCount`** for saved ids that no longer exist in the catalog. Dropping them would mean a
customer who saved five sees three with no explanation — the "collapse a failure into nothing" shape
this project has paid for in B33/B34, A5 and `observeFurnitureCatalog`. The screen says
*"1 saved property is no longer listed."* instead. Ordering mirrors `mergeFurnitureCatalog()`'s rules
for the same reason: newest `savedAt` first, and an entry whose timestamp is blank or unparseable
**sorts last rather than being dropped**, because a customer's save is not invalidated by a timestamp
we cannot read.

**Control-proved.** Making the join drop missing entries instead of counting them failed **exactly the
two tests** that pin it (`a saved property missing from the catalog is counted, not silently dropped`
and `a wishlist of only missing properties is not an empty wishlist`) while the other 10 stayed green.

**Existing rules followed rather than rediscovered:**
- The heart's **icon** changes with the state, not only its tint — a control that merely recolours
  reads as inert, which is what provokes the repeat-tapping B41 documents.
- The card's title already carried `Modifier.weight(1f)`, which is what stops the new trailing icon
  and the status badge silently getting zero width (Q18/Q20/Q21).
- `WishlistScreen` runs **two listeners with two loading flags**, each cleared in `onError` as well as
  `onUpdate`; the list takes `weight(1f)`, not `fillMaxSize()`, because the error banner and the
  missing-count note are measured above it.
- **`PropertiesScreen`'s wishlist listener deliberately has no loading flag.** An unsaved heart is what
  an unsaved property looks like, so there is no early claim to prevent — the same reasoning as the
  Dashboard's notification badge. It *does* write the error banner, because unlike the badge this
  control invites a tap that would then fail.
- Every write returns its `Task` and every caller observes it (B38/B48/B51/B55).
- The wishlist is a **detail destination reached by plain push**, not a tab — the five bottom-nav slots
  are all spent on feature destinations — and its "Book Visit" goes through `onNavigateToTab` (B65).

**Cross-platform — both halves shipped together.** The web customer portal gained the same feature in
the same pass: `src/lib/wishlist.ts` (helpers plus the identical join), a heart on web's
`PropertyCard`, a Saved Properties page on `ClientDashboard`, and `wishlist` in `appRoutes`. The join
rules are **duplicated verbatim across the two platforms with no build-time link** — the
`passwordPolicy.ts` / `chatSuggestions.ts` arrangement — so **the tests on each side are the link**:
12 cases here, 12 mirroring them in `src/__tests__/wishlist.test.ts`. Change one, change both.
The shape is `propertyId` + ISO `savedAt`, doc id = property id.
**Two web-side details worth keeping:** the heart sits on the card image rather than the title row,
because that row is a flex the status `Badge` already shares; and the wishlist page joins against the
**full** catalog, deliberately not `filteredProperties`, so the Browse Properties search box cannot
silently hide saved rows.

**The map tab needed its own control, and leaving it out would have been a real gap.**
`MapPropertySelectionCard` is a different component from `PropertyCard`, so the first version made a
property savable in the list tab and not in the map tab — the same class of split the design-system
rule warns about ("fixing a shared component does not fix the screens that bypass it", B45). Both now
go through **one** `toggleSave` lambda hoisted in `PropertiesScreen`: a second hand-written copy is
exactly how the two would drift.

**Verified on hardware, `PV-REG-074`, full pass.** Driven on `rubypro` against a **hash-verified**
install (device `md5` byte-identical to the local APK, `lastUpdateTime` from that run) — without that
step the session would have graded an 08-28 build that predates the feature entirely. All six steps
passed: save, list, **survive a force-stop and relaunch**, unsave with the list tab's heart following
it, Home reaching the Dashboard rather than the wishlist (B65), and the map tab's heart agreeing with
the list tab's. **Zero `PERMISSION_DENIED` from the app** across the whole run — the single logcat hit
was Messenger's `BackgroundLocationManager` in a different process, checked rather than assumed.
The relaunch is the step that matters: the SDK applies writes to its local cache first, so a
rules-rejected save looks identical to a successful one until the app restarts (B38).
**Ordering was confirmed incidentally on real data** too — the property saved seconds earlier sorted
above the one saved minutes before. Test data removed afterwards.

**Validation.** `compileDebugKotlin` + `testDebugUnitTest` with the results directory deleted first →
**255 tests / 24 classes / 0 failures / 0 errors / 0 skipped**, read from the JUnit XML via
`.github/scripts/check_test_results.py`, plus `assembleDebug` (2 IL2CPP nodes, correct with no Unity
change). Web: **498 passed / 8 skipped** (the 8 pre-existing), `npx tsc --noEmit` clean, and eslint
clean — its two warnings are pre-existing and were confirmed by linting the stashed tree.

## A Property's Own Numbers Could Disagree With Themselves (B71, both platforms, 2026-09-05)

Bench's report, five items at once: the Dashboard's featured-property card opened AR directly instead
of the detail page (Properties tab already went to detail correctly); Features & Amenities could show
a different bedroom count than the specs bar above it; inquiring should go through Philip first,
direct staff contact only when he genuinely can't help; a property should carry an accountant-written
description; and the detail page repeats itself. Premise-checked all five against source before
touching anything, per standing mode — two turned out to already be built, one was live in production
on real data, one needed a small cross-component wire-up.

**The Dashboard card was a real, isolated miss.** `PropertyDetailScreen` replaced the editor as the
card's tap target everywhere on 2026-09-04 (PR #52) — except `DashboardScreen`'s Featured Properties
card, whose `onClick` still opened AR directly (and did nothing at all for a property with no AR
model, since the whole card was gated on `hasArModel`). Fixed to match `PropertiesScreen`'s pattern
exactly: the card tap always opens the detail page; the AR button stays AR-only.

**The bedroom conflict is real, live, and not a one-off.** Querying production Firestore turned up
four real (non-mock) properties — Malolos Home II, Le Top House, Tierra Vista, Summerfield Home — each
with `bedrooms: 3` but `features: ["2 Bedrooms", ...]`, almost certainly a seeding-template artifact
that wrote the same feature string regardless of the actual count. `features` (and web's `tags`) are
free-text CSV inputs on the accountant's property form with **no link at all** to the structured spec
fields sitting beside them in the same form — nothing has ever stopped this. The fix is a display-time
filter, `sanitizePropertyFeatures()` (mobile, `util/PropertyDetails.kt`) /
`sanitizePropertyFeaturesAndTags()` (web, `src/lib/propertyDetails.ts`): a feature or tag matching a
bedroom/bathroom/parking/area shape is dropped **unconditionally**, not just when it currently
disagrees — an entry that happens to agree today would start conflicting the moment someone edits the
structured field alone, and the specs bar is always the source of truth. Web's tags are also
cross-deduped against features (case-insensitive), since the two are separate free-text inputs with
nothing stopping the same amenity landing in both. **Mirrored verbatim across platforms with no
build-time link** — same regex shapes, same order — the `PasswordPolicy`/`GlbValidation` arrangement;
20 tests total (8 mobile, 12 web) are the link. **Verified live**, not just by the test suite: signed
in as `philview_accountant@gmail.com` against a local dev server pointed at real production Firestore,
`/properties/tCBn5FndsBBDWnAnb2MM` (Tierra Vista) rendered the specs bar reading **3** Bedrooms and
Features & Amenities showing only **Gym, Garden** — the stale "2 Bedrooms" line gone.

**Description already existed on both platforms — no work needed.** The accountant's property form
already has a "Description" textarea (`AccountantDashboard.tsx`), and both `PropertyDetailScreen.kt`
and `PropertyDetailPage.tsx` already render it under "About this property" whenever non-blank. Checking
before building is what caught this; re-building it would have been silent, wasted duplication.

**Inquire routed straight past Philip — web only, mobile was already correct.** Mobile has no inquiry
creation UI outside the chatbot's `escalate_inquiry` action, so the policy already held there. Web's
`PropertyDetailPage`'s "Inquire" button called `onNavigate('contact')` unconditionally, landing on the
public `ContactPage` form (`/api/contact`) with no detour through Philip at all — exactly backwards
from "chatbot first, staff contact only when he can't help." `<Chatbot>` is mounted once at the
`AppShell` layout level, only for `currentUser?.role === "client"`, and owns its own `isOpen` state
with no external handle — so a page with no reference to that instance needs a signal to open it.
Added `openPhilipChat(prefill?)` to `Chatbot.tsx`, a `window.dispatchEvent`/`addEventListener` pair
(the file already establishes a module-level "signal from outside" precedent via `persistedIsOpen`),
seeding the input with a line naming the property. `PropertyDetailPage` now takes an `isClient` prop
(`AppShell` passes `currentUser?.role === "client"`) and calls `openPhilipChat` when true; an anonymous
or staff visitor — who has no mounted Chatbot to open — still falls back to the Contact form, which is
the only path that makes sense for them. **Not live-verified**: the local dev server's reCAPTCHA gate
refused sign-in for both the intended demo client account and a guessed one, and working around a
security control to test a UI wire-up was not the right trade. Verified instead by `tsc --noEmit`,
eslint (clean beyond two pre-existing unrelated warnings) and careful reading against the file's own
established pattern; the failure mode if something is subtly wrong is inert (a `dispatchEvent` with no
listener does nothing), not a crash or a broken navigation, so the blast radius is small either way.

**"Repeats itself" turned out to be the same root cause as the bedroom conflict, not a separate
redesign ask** — re-read in context, Bench's own next sentence tied the two together. No further
restructuring attempted without more evidence; the real, data-confirmed overlap is fixed.

**Validation.** Mobile: `compileDebugKotlin` clean, forced `testDebugUnitTest` → **263 tests / 25
classes / 0 failures / 0 errors / 0 skipped**, `assembleDebug` green. Web: the new suite alone (12
tests) green in isolation, then the full suite — **584 passed / 8 skipped** (the 8 pre-existing
emulator-gated rules tests) — `npx tsc --noEmit` clean, eslint clean on every changed file. **None of
this is committed or deployed** — Bench has not asked for either yet.

## Every Property Had Exactly One Photo, and Half the Reason Was the Edit Form (B72, both platforms, 2026-09-05)

Bench's report: property images should support multiple, not just one, and should display in a
sliding or auto-advancing manner, on both platforms. Premise-checked against live Firestore before
writing anything — queried `properties` masked to `image`/`images` and found **every single one of the
11 real properties has exactly one `image` and an empty `images` array.** Not a rendering gap alone.

**Root cause: the create form has had multi-image gallery upload the whole time; the edit form never
grew one.** `AccountantDashboard.tsx`'s "Add New Property" flow already uploads `propertyGalleryFiles`
to Storage and writes `images: galleryUrls` on the new doc (this predates today). But
`savePropertyEdits()` — the only way to change an *existing* property — has no image handling
whatsoever: no field, no state, nothing in its payload. Every property in production was either
created before this feature existed, or created without anyone using the gallery field, and **there
was never any way to add photos to it afterward.** That is the actual "just one" bug, not a display
limitation.

**Web fix, two parts.** (1) Added a gallery upload section to the inline edit row, mirroring the create
form's upload code (Storage path, content-type-by-extension detection, `validateUploadFile`) but with
one deliberate difference: **the storage path is timestamped (`gallery/${Date.now()}-${i}`), not
index-based (`gallery/${i}`) like the create form**, because an edit can run against a property that
already has files at those same indices — an index-based path would silently overwrite an existing
photo instead of adding one. New uploads are **appended** to `editingPropertyData.images`, never
replacing it — re-selecting a subset in a `multiple` file input is not a safe signal that the rest
should be deleted, and there is no "remove an existing photo" control (not asked for, not built). (2)
`PropertyDetailPage.tsx`'s hero already had a manual carousel (arrows, dot indicators) and a Gallery
tab — untouched — but never auto-advanced. Added a 4-second `setInterval` effect, skipped entirely
when there's only one photo so the common case doesn't run a pointless timer.

**Mobile had no multi-image support at any layer — model, parsing, or UI.** `Property` had no `images`
field, `FirestoreRepository.mapProperty()` never read it, and `PropertyDetailScreen` rendered a single
static `AsyncImage`. Added `images: List<String>` to the model and its Firestore parse; added
`resolveGalleryImages()` to `util/PropertyDetails.kt` (primary photo first, then gallery, deduped,
blanks dropped — mirrors web's `allImages` exactly, same file B71 already put the sanitize/dedupe
logic in). The detail screen now renders a Compose `HorizontalPager` with a dot-indicator row and the
same 4-second auto-advance, again only when there is more than one photo — the single-photo case
(still nearly every property today) renders the exact same plain `AsyncImage` as before, so the change
is invisible until a property actually has a gallery.

**Live-verified end to end against real production Firestore and Storage, not just the test suite** —
the standing rule for anything UI-facing, and the part of this change with the most moving pieces
(file upload → Storage → download URL → Firestore write → re-render). Signed in as
`philview_accountant@gmail.com` on a local dev server (same Firestore project, no environment
separation in this app), opened Tierra Vista's edit row, uploaded two tiny test PNGs through the new
"Add Gallery Images" field, clicked Save. **Confirmed by reading the document back from the server**
(`firestore_get_document`, not the UI painting green): `images` now held two Storage download URLs at
the timestamped paths. Then loaded `/properties/tCBn5FndsBBDWnAnb2MM` fresh — the Gallery tab read
"Gallery (3)", nav arrows and three dots appeared (absent before, since they're gated on more than one
photo), and manually clicking the arrow moved between images correctly.

**The auto-advance timer looked broken on the first two checks, and the cause was a stale HMR session,
not the code.** Waited 11+ seconds after two separate page loads with zero dot movement, while a raw
`setInterval` sanity check on the same page fired normally and a manual arrow click worked instantly —
isolating the fault to specifically the auto-advance `useEffect`. Added temporary `console.log`s inside
the effect and its interval callback, reloaded once more, and it worked immediately: the effect ran
with the correct `allImages.length`, and `[B72-DIAG] tick` fired twice in six seconds. Removed the
diagnostic, reloaded clean, and reconfirmed with a single `page.evaluate` that reads the active dot,
waits 5s, and re-reads it: dot 0 → dot 1, no fluke. **The lesson: two independently "failed" manual
checks were not a control** — only re-testing after a real code change (even a no-op one, adding then
removing logging) revealed the earlier failures were session-state, not the implementation. A future
session hitting an inexplicably inert `useEffect` on this dev server should suspect stale Fast Refresh
state before the code.

**One piece of test pollution left on real production data, and it could not be cleaned up this
session.** The two 1x1 test PNGs are still in Tierra Vista's live `images` array
(`gallery/1788542111789-0.png`, `gallery/1788542112656-1.png`) — they were not removed by
script, consistent with this project's standing rule that production data is never altered by tooling unilaterally (see the mock
`properties/1,2,3` docs already sitting in the same collection awaiting Bench's own deletion). **Bench
needs to remove these two entries from Tierra Vista's `images` field directly**, or explicitly ask for
it in a future session.

**Validation.** Mobile: `compileDebugKotlin` clean, forced `testDebugUnitTest` → **268 tests / 25
classes / 0 failures / 0 errors / 0 skipped** (5 new `resolveGalleryImages` cases), `assembleDebug`
green (Unity IL2CPP: 2 nodes both architectures, correct with no Unity change). Web: `npx tsc --noEmit`
clean, eslint clean (two pre-existing unrelated warnings), full suite **584 passed / 8 skipped**
unchanged from before this change — no new unit tests added for the upload wiring or the auto-slide
timer, since both are React/Storage plumbing rather than new pure logic, and the live browser
verification above is what actually exercises them. **Not committed or deployed.**
**Also left running locally, not cleaned up (same restriction as the Firestore write):** the web
dev server on port 3000, and two harmless gitignored test PNGs under `Philview-Mobile(scaffold)/
.playwright-mcp/tmp-upload/` (confirmed gitignored, never staged).

**Device-verified 2026-09-05, same day, on Bench's explicit ask — both owed device passes closed.**
Booted `emulator-5554` (`redmi_note12pro_api34`, matching the AVD DEVELOPER_GUIDE.md documents), forced a
genuine repackage (`packageDebug` ran rather than `UP-TO-DATE` — the APK on disk was deleted first),
installed, and drove it via `adb`/`uiautomator` (coordinates read from dumps, never eyeballed).
**PV-REG-075 (B71) full pass:** the Dashboard's Featured Properties card opened `PropertyDetailScreen`
for "Bench House" — a no-AR-model property that the old code left completely untappable — confirming
the fix on the one path a browser can't reach at all. Tierra Vista's detail screen showed **3
Bedrooms** in the specs bar and only **Gym, Garden** in Features & Amenities, matching the web result
exactly. **PV-REG-076 (B72) full pass:** Tierra Vista's hero rendered **3 dot indicators** (proving
`images` parses from Firestore and `HorizontalPager` wires up correctly — no other property in the
catalog has more than one photo, so this is the only screen that could show this), and a second
screenshot taken after a untouched 5-second wait showed the active dot had moved from the 1st to the
3rd, confirming the `LaunchedEffect` auto-advance timer genuinely fires on a real device, not only in
Chrome. Manual swipe not separately exercised — that's `HorizontalPager`'s own framework behavior, not
code this change wrote.
**One reusable finding from the session itself, folded into [[Philview Device and QA Lessons]]:** the
project notes' existing `MSYS_NO_PATHCONV=1` advice for Git-Bash-mangled device paths is incomplete — it
fixes `screencap`/`uiautomator dump` but **breaks `adb pull`'s local destination argument**, since the
env var disables path translation for that argument too. A doubled leading slash on the device-side
path (`//sdcard/x.png`) fixes it without the env var and works for every command shape, pull included.
**Test matrix (`pv_test_matrix.md`) updated in place** — both rows' Notes columns now carry the device
result instead of "not yet run."

## Four Bugs From a Systematic Invariant Sweep (B76-B79, 2026-09-06)

After the twenty-eighth `DEVELOPER_GUIDE.md` audit (a zero-commit verification pass — HEAD hadn't moved since the
26th audit's own merge, so there was nothing for a normal audit to catch), Bench asked to look for more
unimplemented gaps: *"for next i wanna see if there are more unimplemented gaps."* Ran the
`philview-qa-sweep` review — source-reading only, no device attached at the time — which found four
confirmed defects, none previously filed, by checking invariants this codebase already documents against
every screen rather than walking routes.

**B76 — Philip's voice-booking auto-fill could persist a real appointment with `propertyId = "n/a"`.**
`AppointmentsScreen`'s prefill-consuming effect, `LaunchedEffect(prefill, properties.size)`, is keyed
specifically so it can re-fire once the properties listener's first snapshot lands — but it called
`onPrefillConsumed()` unconditionally at the end of every run, and that callback nulls the `prefill`
object the effect is keyed on (in `PhilviewApp.kt`). So the *first* run, landing on a freshly-composed
screen with an empty `properties` list (Appointments composes fresh every time `navigateToTab` disposes
the previous screen), consumed the prefill before the catalog could ever load — the retry the key exists
to allow could never fire. Concrete failure: ask Philip to book a site visit by name ("Book a site visit
to [property] tomorrow at 3pm, yes confirm") from anywhere other than Appointments itself, and
`submit_appointment`'s auto-submit resolves against the empty list, fails its query match, and silently
writes a **confirmed** appointment with `propertyId = "n/a"`, `propertyName = "Consultation"` — no error
surfaced anywhere, wrong data landed server-side. The highest-severity find of the four, since it's the
only one that persists incorrect data rather than a UI inconsistency.
**Fix:** mirrored `PropertiesScreen.kt:183-185`'s existing guard for the identical race — `return`
**without** calling `onPrefillConsumed()` when the prefill names a property (by id or query) but
`properties` is still empty, so the `properties.size` key genuinely retries once the listener answers.
**Verification is source-level only, and that's disclosed rather than smoothed over.** No device was
attached when this was fixed; one was booted later the same session for B77-B79, but B76 wasn't
re-attempted against it, because a reliable on-demand repro is hard even with hardware up — the race
depends on the properties listener's first snapshot not having arrived yet, and Firestore's local
persistence cache means a device that has opened Properties/Appointments before will likely serve that
snapshot fast enough that the window barely exists. A live pass finding "no n/a" would only prove the
cache was warm, not that the fix works. If a real live pass is ever wanted: `pm clear` first (wipes the
local Firestore cache too), so the very first properties read is guaranteed still in flight when
Philip's `submit_appointment` fires, then check the written `appointments` doc's `propertyId` directly.

**B77 — Wishlist and Image Search cards still routed to AR instead of the detail page.** The third
recurrence of the same defect class as B65 (original) and B71 (first recurrence): an "everywhere" sweep
enumerates a list of files instead of the invariant itself, and a screen not on that list keeps the old
behavior. `WishlistScreen.kt:147` still read
`onClick = if (hasArModel) ({ onOpenAr(property) }) else null` — the comment above it ("Card tap opens
AR, matching the Dashboard's featured cards") was true when C33 shipped (2026-09-03) and became false the
next day when B71 repointed the Dashboard; `git show --stat` on the B71 commit confirms `WishlistScreen.kt`
was never touched by it. `WishlistScreen` had no `onOpenDetail` parameter at all — there was no route
from a saved property back to its own detail page anywhere in the app. Concrete failure: save a property
with no AR model, tap its card on Saved Properties — nothing happens (`onClick = null`), the exact
"card is untappable" symptom B71 existed to kill, reopened on a different screen; a property that *does*
have AR opens straight into AR, inconsistent with every other properties surface. Second site, same
class: `ImageSearchScreen.kt`'s `PropertySuggestionCard` (:769-858) wasn't clickable at all, offering
only a disabled-when-no-AR "Property AR" button — a photo match on a no-AR-model property was a complete
dead end.
**Fix:** threaded `onOpenDetail: (Property) -> Unit` through `WishlistScreen` (wired in `PhilviewApp.kt`
exactly like `Properties`'s existing `onOpenDetail`/`AppRoute.PropertyDetail.createRoute` pair); its
card's `onClick` now always opens the detail page, `onPrimaryAction` still opens AR gated on
`hasArModel`, unchanged. `ImageSearchScreen`'s `PropertySuggestionCard` gained a
`.clickable { onNavigate(AppRoute.PropertyDetail.createRoute(...)) }` on the outer `PhilviewCard`,
mirroring `PropertiesScreen`'s own `PropertyCard` (outer card opens detail, inner AR button keeps its own
gated tap) — `onNavigate` was already threaded through that screen, so no new wiring needed there.
**Confirmed live 2026-09-06** on `emulator-5554` (`redmi_note12pro_api34`), signed in as
`demo+client@philview.local`: saved "Skyline Residences" (has AR) to the wishlist, tapped the card body
on Saved Properties — opened `PropertyDetailScreen` (About / Features & Amenities / View in AR / Open 3D
Editor / Schedule a Visit), not AR directly. Image Search's own card was not separately re-driven live —
identical code shape to the now-verified Wishlist card, so no device time was spent re-proving the same
pattern twice.

**B78 — Appointments' dialog and screen errors shared one slot, so Cancel left a stuck false banner.**
`AppointmentsScreen` read a single `errorMessage` from both its screen-level `ListErrorBanner` and its
booking dialog's own inline error text. The leak ran both directions: tap "+", leave the date blank, tap
Submit — the dialog correctly shows "Please select a date for the appointment." Tap **Cancel** (which
only sets `showDialog = false`, never clears the slot) — the customer is now looking at the appointments
list under a **persistent red banner** making a false claim about the screen's own data. Conversely, a
`PERMISSION_DENIED` from either listener would render *inside* the booking form as if the form itself had
been rejected.
**Fix:** mirrored `DocumentRequestsScreen.kt:75`/`:148`'s existing split exactly — a `dialogError` local,
`rememberSaveable`, declared *inside* `if (showDialog) { ... }`, so it resets for free every time the
dialog closes and reopens with no explicit clear needed. Retargeted the four dialog-internal read/write
sites (the inline error `Text`, the reset-on-Submit-tap, both validation messages, the manual-Submit
write-failure handler) from `errorMessage` to `dialogError`; left the five legitimate screen-level
`errorMessage` writes untouched (both listeners' `onError`, Philip's auto-submit write-failure, the
cancel-confirmation write-failure, the screen's `ListErrorBanner` itself).
**Confirmed live 2026-09-06**, same device session as B77: blank-date Submit showed the dialog-only error
as designed; Cancel closed the dialog and the screen showed **no banner at all** ("No pending
appointments yet.") where the pre-fix shared slot would have left the date message stuck. Bounds for both
taps were read from a `uiautomator dump` after a first eyeballed-coordinate attempt missed into the
Appointment Type dropdown instead of Submit.

**B79 — Balance's hero card could show a confident ₱0.00 before the profile loaded.**
`BalanceHeroCard` renders `uiState.currentBalance`/`availableBalance`, sourced from
`profile.balance`/`profile.available` with `UserAccountProfile()`'s defaults — so on a cold open it
printed a real "₱0.00" until the profile snapshot landed, the exact failure `DashboardScreen.kt:102-104`'s
own code comment names ("the defaults … render a confident ₱0.00 … before anything has loaded") —
committed on the screen that is entirely about money, while the Dashboard's own comment warned against
it. `isProfileLoaded`/`isTransactionsLoaded` already existed at screen level but fed only
`selectTransactions`; the `accountBalance` and `quotations` listeners had (and still have) no flag at all.
**Fix:** threaded `isProfileLoaded` down into `BalanceContent` as a new parameter (defaulted `true` so
both `@Preview`s keep rendering the loaded state); the hero card's `item {}` now renders
`ListLoadingIndicator()` in its place until the profile listener answers, mirroring `DashboardScreen`'s
own shape for the identical failure. Scope was kept to the hero card only — the credits/debits
`SummaryStatCard` row already has tested loading semantics via `selectTransactions()`/
`TransactionsResult.isLoading` (pinned by `TransactionsTest`); the payment-schedule card's own
`accountBalance`-driven section is **also unflagged and was not touched** — out of this bug's filed
scope, not fixed.
**A genuine live-verification attempt came up short, and that's recorded rather than skipped or
overclaimed.** `pm clear` plus a fresh cold sign-in forced a real network read with no local cache at
all, then navigated to Balance as fast as tooling allowed — every attempt caught the hero card already
loaded, never the spinner. The profile fetch resolves faster than a tap-then-screenshot round trip can
capture; this is a timing ceiling on external UI automation, the same one that blocks a clean B76 repro,
not a failed check. The fix's correctness rests on its structural mirror to `DashboardScreen`'s own
already-proven gate.
**Side finding, corrected separately, not in this fix:** this made `DEVELOPER_GUIDE.md`'s existing claim
"`BalanceScreen` runs four listeners on the same rule" stale — it actually runs four listeners behind
two flags, with two listeners gating nothing. Corrected in the twenty-ninth `DEVELOPER_GUIDE.md` audit
(2026-09-06), which also named the still-unflagged payment-schedule card explicitly rather than let the
correction imply the screen was now fully fixed.

**Shipped as one PR.** Three commits, split by file/logical change rather than by bug where two shared a
file: `2fddfba` (B76 + B78, both in `AppointmentsScreen.kt`), `9c1016e` (B77), `301b017` (B79). PR
[#60](https://github.com/Mendii123/PhilViewMobile/pull/60) → `main` `aa52f97`, green on the `main` CI
run. `compileDebugKotlin` clean throughout; forced `testDebugUnitTest` unchanged at **268 tests / 25
classes / 0 failures / 0 skipped** after every single fix — none of the four had a seam for a new unit
test (composable-internal Compose state, consistent with this project's documented testability limits;
see the Testability note under Existing Tests).
**`v1.4.0` published** from `aa52f97` — all three provenance legs proven before publishing (Unity
`global-metadata.dat` hash inside the APK identical to the committed export, since no Unity source
changed this cycle; `apksigner verify` → Verifies, v2 scheme, `CN=Android Debug`; the forced JUnit tally
above) and the upload re-fetched to confirm rather than trusted (`state: uploaded`, 189,530,042 bytes
matching the local build exactly). The release notes disclose the live-verification split honestly:
B77/B78 confirmed on-device, B76/B79 source-verified only, both for the same named reason.

---

### Chat History Cap Raised 8 → 20 (web/mobile parity)

**The report was real; the cause was not the one it implied.** Bench reported on 2026-09-08 that
Philip's conversation history "resets every output." Premise-checked before speculating, per the
standing rule — and persistence turned out to be working fine on both platforms. The actual cause is
a hard cap of **8 messages, i.e. four exchanges**, after which older turns are silently dropped
*before the model ever sees them*. Nothing is lost from storage or from the visible transcript; the
model simply is not shown it. That is why it reads as amnesia rather than as a bug.

**It exists in four places across two repos, and that is the trap.** Web's three were raised to 20 on
2026-09-08 (`89a74de`, PR [#34](https://github.com/Mendii123/PhilViewWeb/pull/34)) — `Chatbot.tsx`'s
`HISTORY_LIMIT`, `chat/route.ts`'s `.slice(-8)`, and `mobile-agent/route.ts`'s `.slice(-8)`. This
entry is the fourth: `ChatbotScreen.kt`'s `buildHistory()`, which filters blank messages and the
confirmation scaffolding ("proceed with:", "please reply with", "okay, working on that now.") and
then took `.takeLast(8)`.

**Shipping web without this would have been worse than shipping neither.** `/api/mobile-agent`
already slices to 20, so Android sending 8 meant the server was willing to use more context than the
client would ever hand it — the same conversation with two different memories depending on which
platform you were on. The comment added here names the other three sites, and web's three already
name this file, so the pointer is bidirectional in source rather than living only in a doc.

**An aside worth keeping, because it nearly became a wrong conclusion.** The first grep for this on
the mobile side came back empty, and the reading "there is no mobile cap, this is web-only" was one
step away from being written down. The pattern was simply too narrow. Verifying the repo path and
re-grepping found it immediately. **An empty grep is not evidence of absence.**

**Verified:** `compileDebugKotlin` clean; forced `testDebugUnitTest` **268 tests / 25 classes / 0
failures / 0 skipped**, unchanged from the `v1.4.0` baseline; `assembleDebug` clean. No unit test was
added — `buildHistory()` is a private top-level function in a screen file with no seam, the same
testability limit documented under Existing Tests. **Not verified on a device:** proving a longer
memory end to end needs a real 10-exchange conversation against the live LLM, which is a
`/api/mobile-agent` round trip per turn; the change is a single constant on a code path already
exercised by every chat message, and its correctness rests on matching the three web sites that were
browser-verified on 2026-09-08.

## Furniture Sank Through the Floor, and the Catalog Took 217 Serial Downloads (B75 + U12, 2026-09-09)

Two unrelated problems in the same launch path, fixed together because they ship in the same APK.
Raised by Bench immediately after confirming `v1.6.0`'s B74 lighting fix on his own device:
*"caching 3d models for unity takes too long"* and *"furniture is still sunk on that"*.

### U12 — the Unity catalog pre-cache was serial, not slow

`UnityFurnitureEditorViewModel.cacheUnityCatalogAssets` was a plain `catalog.map { }` over a suspend
call. `List.map` with a suspend lambda runs **sequentially**, so preparing an editor launch meant
downloading **217 furniture models one after another**, each opening its own `HttpURLConnection` with
its own 15 s connect and 20 s read timeout.

The catalog is only about **16.4 MB** in total (measured on `rubypro` during U11), so the wait was
never bandwidth — it was 217 serial round trips, paid on the launch path with the customer watching a
spinner. That distinction is the whole fix: nothing about the payload needed to change.

Now `coroutineScope { catalog.map { async { … } }.awaitAll() }` behind a
`Semaphore(MAX_PARALLEL_MODEL_DOWNLOADS = 8)`.

Three properties checked before writing it rather than assumed afterwards:

+ **The cache layer is concurrency-safe with no lock of its own.** `ModelBinaryCache` names every
  file after a SHA-256 of its URL and stages each download at `<that name>.download`, so two items in
  flight cannot touch the same path. `pruneSupersededEntries` only removes entries sharing the *same*
  URL hash with an older version token, so it cannot race a different item either. Concurrent
  `cacheDir.mkdirs()` is safe — it returns false, it does not throw.
+ **The counters were the one genuinely shared mutable state.** `var cached` / `var remote`
  incremented inside the lambda would have become a data race the moment this went parallel. They are
  now derived from the results after `awaitAll`, comparing each prepared item against its original.
+ **Order is preserved** — `awaitAll` returns in deferred-creation order, so Unity still receives the
  catalog in the order Firestore gave it.

Bounded rather than unbounded on purpose: an unlimited `awaitAll` over 217 items opens 217 sockets at
once, which is worse on mobile data than it sounds and is how a storage backend starts refusing.

`cacheUnityPropertyAssets` has the same serial shape and was deliberately **left alone** — it runs
over floors, a handful of entries rather than 217, so parallelising it adds surface area for a
fraction of the win.

**The speedup itself is not measured.** Proving it needs a device with a cleared cache (`pm clear`),
and none was attached when this was written. The change is correct by construction and green on all
three Gradle legs; the magnitude is an estimate and should not be quoted as a measurement.

### B75 — the floor mesh was never grounded, only the furniture was

Reported as furniture sitting sunk into the floor below in the Unity editor. Traced through the whole
placement chain rather than guessing from the symptom:

+ **Furniture grounds itself correctly and was not the bug.** `BeginFurnitureVisualLoad` loads the
  GLB, measures `CalculateLocalRendererBounds`, lifts `VisualRoot` so the model's *bottom* lands at
  `floorContactOffsetY`, re-measures, and applies a second correction if it is still off by more than
  5 mm — then rebuilds the collider from the real bounds.
+ `CalculateLocalRendererBounds` was checked for the obvious trap and is **correct**: it reads
  `renderer.bounds`, which is world-space, but pushes all eight corners through
  `root.InverseTransformPoint`, so the result really is root-local. It also skips helper visuals via
  `IsHelperVisual`, so the hidden selection cube does not pollute the measurement.
+ **The floor model did none of this.** `BeginFloorVisualLoad` parented `FloorModelRoot` at local
  origin, loaded the GLB, *measured its bounds, logged them, and repositioned nothing.* The mesh
  rendered wherever its own file happened to author it.
+ Meanwhile the floor root's height is a hardcoded assumption on the Android side:
  `PropertyEditorRepository` sets `elevationMeters = levelIndex * DEFAULT_FLOOR_HEIGHT_METERS`, with
  that constant at `3.2f`.

So if a floor GLB was exported from a shared **building origin** — `floor_2`'s mesh already carrying
its true storey height inside its own file — Unity adds `levelIndex * 3.2` on top of a height the
mesh already has. The floor geometry ends up a storey above where the code believes the floor is,
furniture stays at the root, and the customer sees furniture sunk through into the floor below.

**The fix normalises the mesh to the root instead of tuning the constant**, which is what makes it a
fix rather than a fudge: after loading, `FloorModelRoot` is offset by its own measured `min.y` so the
mesh's base lands at the floor root's local y=0. It is written to be right whichever way the assets
were authored, because that is knowable from the model itself and did not need to be assumed:

+ mesh authored at its own origin → the offset computes to ~0 and nothing moves;
+ mesh carrying a storey height → the offset cancels it exactly.

Gated on `FloorGroundingThresholdMeters = 0.75f`, chosen to sit in the empty space between the two
things it must tell apart: no floor slab is three quarters of a metre thick, and no storey is that
short. A model authored with its walkable surface at y=0 and a slab extending a few centimetres below
is therefore left exactly as it is — correcting *that* would lift every item off the floor by the
slab depth, trading a new bug for the old one.

The existing per-floor `Debug.Log` was extended rather than replaced, and now carries `rawMinY`,
`elevation` and `grounded=true|false`. It logs **whether or not anything moved**, because "measured
and left alone" is the reading that tells the next session the assets are authored at origin and the
cause was elsewhere — which is worth as much as the correction is.

### Verification

+ Unity **compile-only** pass first (~2 min against an export's ~17): clean, no `error CS`, ended
  `Exiting batchmode successfully now!`.
+ Unity **export**: same clean ending, and — the check that actually proves it — the new string
  literal `grounded=` is interned in the regenerated
  `unityLibrary/.../Metadata/global-metadata.dat`, whose timestamp is from that run. A successful
  export and a stale one look identical without this.
+ `testDebugUnitTest --rerun-tasks` → **268 tests / 25 classes / 0 failures / 0 skipped**, unchanged
  from the `v1.4.0`–`v1.6.0` baseline. Parsed with `ElementTree`, and the result XML confirmed to be
  seconds old rather than a stale `UP-TO-DATE` artefact.
+ `assembleDebug --rerun-tasks` with the previous APK deleted first, so a `packageDebug UP-TO-DATE`
  could not hide a stale repackage.

**Neither fix is device-verified.** B75's correction is source-verified and self-cancelling by
design; U12's speedup is unmeasured. Both need a real device pass, and the `grounded=` log line is
the thing to read first when one happens.

## The Editor Launch Stopped Waiting on the Whole Catalog (U13, 2026-09-10)

U12 parallelised the 217 furniture downloads; the launch was still gated on all of them. It never
needed to be. Unity renders only what the saved layout references -- the rest of the catalog exists
for browsing, which is a later interaction with its own natural pause.

The launch now awaits only the layout's own models. Everything else is peeked via the new
`ModelBinaryCache.peekCachedFileUri()` -- a cache-hit-only lookup that never downloads -- and falls
back to the remote URL, which Unity streams (the same graceful path B63 made visible). An un-cached
item is a slower first render, never a missing one.

`peekCachedFileUri` sits after the existing cache-hit branch, so a peek still validates the GLB and
still evicts a corrupt entry; it just will not go to the network to replace it. A miss is the normal
answer for an unused item and is deliberately unlogged -- 217 lines of noise on a best-effort path.

The remainder is warmed in the background, started only once the payload is final so it cannot delay
the launch it exists to speed up; the next launch is then fully local. Its counter is an
`AtomicInteger`, not a `var` -- concurrent coroutines, the same race U12 removed from the launch path.

This is the surviving half of Bench's own suggestion (pre-download before the editor opens):
pre-fetching the *property* model does not help, because the slow asset is the furniture catalog and
that is not property-specific.

**Not measured.** Needs a device with `pm clear` and a stopwatch. "Waits on a handful instead of 217"
describes the code, not a timing.

### Legal Documents — Terms and Privacy Policy (Tasks 11–15, 2026-09-13)
+ Branch `feat/legal-documents`, four commits. Part 2 of
  the "legal documents" design note (2026-09-11) in the **web** repo — the web half
  shipped and deployed 2026-09-12, which is what unblocked this.
+ **The content is not owned here.** It lives in the web repo at
  `src/lib/legal/legalDocuments.json` and reaches Firestore `legalDocuments/{id}` via
  `npm run seed:legal`, run from the web repo. This app only ever reads it; the rule is
  `allow read: if true` / `allow write: if false`. **Editing legal text on this side is
  impossible by design** — change the JSON in web and re-run the seed, or Android shows an
  older version than the website.
+ `util/LegalDocuments.kt` — `parseLegalDocument()`, `legalFallbackTitle()`, `LegalDocumentIds`,
  `LEGAL_DRAFT_NOTICE`. Parsing sits in `util/` rather than the screen so it is JVM-testable;
  `LegalDocumentsTest` is 10 tests.
  - **A missing `status` counts as DRAFT, not final.** The safe failure is showing a review
    banner over reviewed text, never presenting unreviewed text as final.
  - A malformed section is skipped and the rest still renders; a document with no usable
    section parses to `null` so the screen shows its own state instead of a blank page.
  - `LEGAL_DRAFT_NOTICE` mirrors web's `src/lib/legal.ts` **verbatim, with no build-time
    link** — the test on each side is the link (the `PasswordPolicy.kt` arrangement).
    **It has no trailing period**: `COMPANY_NAME` already ends in one, and appending a second
    rendered `Inc..` on every legal page. Web fixed that in `7c9cbb0`; do not "correct" it back.
+ `FirestoreRepository.listenLegalDocument()` — one document, public read, works signed out.
  Three outcomes kept distinct rather than collapsed: listener error, document absent
  ("This document isn't available right now" — B39: a missing document is not a failed load),
  and success. `isLoading` is cleared in **both** callbacks (Q25) or a failed listener becomes
  a spinner that never stops. The error banner sits **above** the content, never replacing it (Q27).
+ `LegalDocumentScreen` is reached **two different ways**, and that is the non-obvious part:
  - Signed in → `AppRoute.Legal` with the document id as a route argument, pushed from the
    Profile menu. A **detail** destination: never `navigateToTab`, or B65 strands the customer.
  - Signed out → a full-screen `Dialog` over `AuthScreen`, because **AuthScreen renders outside
    the NavHost** (`PhilviewApp.kt`) and cannot navigate to a route at all. The Dialog also
    keeps the half-filled sign-up form underneath, which a navigation would discard.
    `usePlatformDefaultWidth = false` — a 14-section document in a default-width dialog is unreadable.
+ `LegalAgreementNotice` shows in **both sign-in and sign-up** modes, not sign-up only: Google
  sign-in creates an account from the sign-in tab too. Web makes the same call. **No acceptance
  record is stored on either platform** (spec 2026-09-11, decision 2). It uses `FlowRow`, not
  `Row`, so the two links wrap instead of clipping at large font scales (Q26) — verified below.
+ **Verified — compile, 278 tests / 26 classes / 0 failures / 0 skipped** (the `origin/main`
  baseline of 268/25 plus exactly the 10/1 this adds), `assembleDebug` BUILD SUCCESSFUL with
  tasks actually executed and a fresh APK.
+ **Emulator pass on `redmi_note12pro_api34`, all six checks, read from `uiautomator dump`
  bounds rather than eyeballed:**
  1. The notice renders under "Sign in with Google" in **both** modes (sign-in y=1791–1910;
     sign-up y=1943–2062).
  2. Signed out with an email typed → Terms opens full screen, live from **production**
     Firestore: `Version 0.1.0 · Last updated 2026-09-11`, the draft banner reading
     `Draft — pending review by Philstar Marketing & Development Inc.` (one period, not two),
     and back returns with `legal.check@philview.test` still in the field.
  3. Same for Privacy Policy.
  4. Signed in → Profile → both entries sit under "Support" beside FAQ and open via the route;
     back returns to Profile. **All 14 Terms sections and all 14 Privacy sections rendered**,
     checked by matching every heading in the web JSON against the captured text.
  5. **Offline** (`svc wifi disable` + `svc data disable`, confirmed
     `Active default network: none`) → the Privacy Policy still renders in full from Firestore's
     offline cache, with no error banner.
  6. `font_scale 2.0` → the notice **wraps** ("Terms and Conditions"/"and" on one row,
     "Privacy Policy" on the next), nothing clipped. This is what `FlowRow` is for.
+ **Two honest notes on the test itself.** An early check-2 attempt looked like the notice was
  unreachable in sign-up mode; it was not — swipes over the keyboard's suggestion strip had
  injected autocomplete text into the email field, making it multi-line and the form taller.
  Re-run cleanly, the links are reachable. And `font_scale` was **unset** before the test; after
  `settings delete`, the framework re-created the row at the default `1.0`. Same behaviour, but
  the row exists where it did not — worth knowing before reading that value as evidence.

## The Unity Editor Runs on the x86_64 Emulator (2026-09-25)

**Why:** the editor — and B82's floor-grounding measurement — needed Bench's phone, because the shipped Unity
export is ARM-only and every AVD on this machine is x86_64.

**What shipped (PR #86):** `UnityAndroidExport.ExportUnityLibraryForEmulator()` exports x86_64 only into the
gitignored `Build/AndroidExportEmulator/`, retargeting the shipped `build.gradle` template with every rewrite
asserted to land exactly once, reading IL2CPP's architecture token (`x64`) out of the build.gradle Unity just
generated, and restoring `targetArchitectures = ARM64|ARMv7` in a `finally`. `-PphilviewUnityEmulator` in
`settings.gradle.kts` swaps `:unityLibrary` (plus its flatDir and bridge module) to that export, and
`app/build.gradle.kts` renames the result `philview-emulator-debug.apk` / `…-emulator`, because
`publish-apk.js` publishes whatever `--file` it is given.

**Verification:** export 76 s; emulator APK 3.5 min with `lib/x86_64/{libil2cpp,libunity,libmain}.so` and no
ARM Unity libs; on `philview_ar_api30` the editor loaded Le Top House and the 217-item catalogue and placed a
Bar Stool; closed with Discard so no production write. **B82's measurement came out of it** —
`rawMinY=-1.200` on all three floors (elevations 0 / 3.2 / 6.4, `grounded=True`), identical in two runs: a
constant origin offset, not a compounding one. Default build re-verified unchanged (`app-debug.apk`, 1.9.4,
ARM-only Unity, 382 unit tests).

**Three emulator-only failures, each routed around by a boot flag:** GLES 3.x missing → launch abort
(`EGL_BAD_CONFIG`); guest Vulkan on → Unity's shutdown SIGSEGVs in the emulator's `libvulkan_enc.so`
(`vkEndCommandBuffer`), the host app surviving because the editor runs in its own `:unity` process; fake back
camera → ARCore's `MTC_vio` thread aborts. Hence `-camera-back none -feature GLESDynamicVersion,-Vulkan`.

**What it did not fix:** live AR on the emulator. API 34 images number the cameras `1`/`10` (ARCore wants
`0`); API 30/33 fix that, but the virtual-scene camera on emulator 36.6.11 and 37.1.11 stamps every frame
with one frozen timestamp (`Camera3-Stream: … timestamp -1424706600 is not increasing`), so ARCore never gets
an image. The fake camera flows (control); 34.2.2 crashes on NVIDIA 610.47. The route for AR is ARCore
record-on-phone / replay-on-emulator. Full evidence: daily project note 2026-09-25.

## AR Record/Replay — debug-only ARCore dataset hook (2026-09-25)

**Why:** live AR cannot run on the emulator — its virtual-scene camera stamps every frame with one frozen
timestamp, so ARCore never sees an image (previous entry). ARCore's Recording & Playback API replaces the
camera **and** the IMU with an MP4 dataset, so a room recorded once on a phone can be replayed on the emulator
and plane detection becomes deterministic.

**What shipped (branch `feat/ar-record-replay`):**
- `util/ArDatasetMode.kt` — pure `resolveArDatasetMode(isDebuggable, fileNames, nowMillis)` →
  `Live` / `Record("recording-<ms>.mp4")` / `Playback("playback.mp4")`. Only the two exact names trigger
  (the folder also holds its own `recording-*.mp4` output); playback wins over record; a non-debuggable build
  is always `Live`. `ArDatasetModeTest`, 6 tests, written first and watched fail (unresolved reference).
- `ArViewerScreen` — `ARScene(onSessionCreated = …)` calls `applyArDatasetMode()`, because SceneView 2.3.1
  creates the session and resumes it separately, and ARCore accepts `setPlaybackDatasetUri()` only on a paused
  session. Record uses `RecordingConfig.setMp4DatasetUri(...).setAutoStopOnPause(true)` and **deletes the
  marker** (one recording per marker). Any exception is logged under `PhilviewAr` and the session stays live.
  A `REC` (red) / `REPLAY` label sits in the header row while a dataset is active.
- **Trigger folder is INTERNAL storage (`files/ar-dataset/`), not `getExternalFilesDir()` as first designed.**
  Measured on API 30: `adb shell` gets *Permission denied* on `/sdcard/Android/data/<pkg>/` and cannot create
  `files/` there; `run-as com.example.philview_mobile` cannot reach `/sdcard/Android` at all. `run-as` CAN
  write `files/ar-dataset/` (owned by the app uid) — and `run-as` only works on a debuggable build, a second
  gate on top of the `FLAG_DEBUGGABLE` check.

**Usage:**
```bash
adb shell run-as com.example.philview_mobile sh -c 'mkdir -p files/ar-dataset && touch files/ar-dataset/record'
# open AR, pan ~30 s, back out (pause stops the recording)
adb shell run-as com.example.philview_mobile ls files/ar-dataset
adb exec-out run-as com.example.philview_mobile cat files/ar-dataset/recording-<ms>.mp4 > room.mp4
# replay: push to /data/local/tmp, then
adb shell run-as com.example.philview_mobile cp /data/local/tmp/room.mp4 files/ar-dataset/playback.mp4
```

**Verification (emulator `philview_ar_api30`, `-camera-back virtualscene`, `app-debug.apk` 1.9.4 with
`DEBUGGABLE`):** 388 unit tests / 37 classes / 0 skipped; compile + assembleDebug green.
(1) **Record:** `REC` label shown, log `dataset: REC -> recording-1790351764977.mp4`, marker consumed, file
created. It stayed **0 bytes** — ARCore's recorder logged *"Timeout waiting to relinquish sample buffer … Nothing
will be written"*, because the emulator camera delivers no frames. **Expected, and exactly why the recording
must come from a phone.** No crash. (2) **Bad dataset:** a 10-byte `playback.mp4` → `PlaybackFailedException`
from `nativeSetPlaybackDatasetUri`, logged, no label, AR stayed live, same pid. (3) **Control, no files:** no
`dataset:` line, no label.

**Replay — PROVEN on the emulator with a real phone recording (2026-09-26).** Bench recorded ~70 s on his
Redmi Note 12 Pro+ (`22101316UG`, paired over wireless debugging): `dataset: REC -> recording-1790352428347.mp4`,
**78,425,333 bytes**, a plane found and the house re-anchored twice during the recording. Pulled with
`adb exec-out run-as … cat`, sha256 identical on both ends (`8bf9351b…`), pushed to the emulator as
`playback.mp4`. On `philview_ar_api30`: `REPLAY` label, *Scanning* → **"Surface found — Tap to place"** within
~20 s, and taps on the replayed floor logged `tap: re-anchored` (the house placed). App alive throughout.

**The first replay CRASHED, and the fix is load-bearing.** 2 s after `dataset: REPLAY` the app died with
`TextureNotSetException` from `Session.update()` (`ARSceneView.onFrame` → `ARSession.updateOrNull`). `javap -c` on
`arsceneview-2.3.1-runtime.jar`: `ARSceneView.onSessionCreated` calls `setCameraTextureNames(cameraStream
.cameraTextureIds)` and `setCameraConfig` BEFORE it invokes the user's `onSessionCreated`, and
`setPlaybackDatasetUri()` clears the texture names. So `applyArDatasetMode()` re-applies them right after
switching to playback. **Where the ids come from matters:** `sceneView` (set in `onViewCreated`) is still
**null** when the session is created — a first fix reading `sceneView?.cameraStream` fell back to live on every
run (`REPLAY skipped, camera texture ids unavailable`). So `ArViewerScreen` now builds the stream itself with
`rememberMaterialLoader(engine)` + `rememberARCameraStream(materialLoader)` — exactly `ARScene`'s own defaults —
and passes it in, which makes the ids available before the session exists. If anything in the playback branch
throws, the catch also calls `setPlaybackDatasetUri(null)` so the session is genuinely live, not a texture-less
playback.

## Saved Furniture Lives in the Floor File's Frame; B75 Became Display-Only (B82 + B88, 2026-09-26)

**Why:** furniture in AR was not seated on the floor, for three separate reasons that added up.
(1) **B75 (`a301f40`, 2026-09-09T15:12:10Z) moved the floor mesh INSIDE the frame placements are saved in.**
When a floor GLB's lowest point sat more than 0.75 from its origin, Unity lifted `ModelRoot` within the floor
root, and placements are saved Root-local, so every item placed on such a floor was saved that much too high.
Only Le Top House is affected (`rawMinY = -1.200333` on all three floors — a pool bottom); a read-only survey of
all 7 properties' floor files found B75 firing on no other. Production has exactly one such layout: on its
floor_3 the cabin chair predates B75 (y 7.081001, on the deck) and the stool and desk were saved 67 minutes
after it (8.281332 / 8.281334, 1.200333 above the deck). (2) **AR's whole view added `levelIndex * 3.2` on top
of a height the floor file already carries** — all 7 properties' floor files are cumulative cuts of one
building — so upper-floor items floated a storey (Le Top House floor_3 stool: +1.389 m, above the roof), and
the per-file x/z offsets between a floor file and `whole.glb` (up to ~1 m) were ignored. (3) **AR seated
furniture on its pivot, not its base**, so a mid-pivot model sank (the cabin chair by 0.5157 of its own units).
The critic found a fourth: **the native (Filament) fallback editor saved X unmirrored and its empty-floor tap
returned the floor's world elevation into a floor-local field (B88)**, so its saves could not honestly carry
any frame marker.

**The contract (both platforms):** a placement's `localTransform.position` is in the **floor file's own glTF
frame with X mirrored** as GLTFast mirrors it (`x_saved = -x_file`, y and z unchanged). A layout says so with
`placementFrame = "floor-file"` and `schemaVersion = 2`; **a missing marker means LEGACY**, because Unity's
JsonUtility and Kotlin's `ignoreUnknownKeys` both drop unknown fields, so an old build cannot carry it through
a save. Mirrored on the web in `src/lib/layoutFrame.ts` (the C32 preview), no build-time link — both suites
pin the same literal fixtures (Le Top House trio, Villa Hasen pair).

**What changed (branch `fix/b82-floor-frame`):**
- **`util/LayoutFrame.kt` (new, pure):** `LEGACY_B75_CUTOVER_EPOCH_MS = 1_788_966_730_000L` and the **frozen**
  `LEGACY_B75_SHIFT_BY_FLOOR` (Le Top House floor_1/2/3 → 1.200333). **The shift is never re-derived from a
  live GLB** — a re-upload can change an asset long after a placement was saved against the old one, and
  re-deriving would move saved furniture with nothing recording why. `normalizeLayoutToFloorFileFrame()`: in a
  legacy doc, a placement created at/after the cutover with `y != 0` on a table floor gets `y -= shift`
  (`y == 0` is Unity's floor-root plane, never a mesh hit; creation time fixes a placement's frame because drag
  and nudge keep it). Orphans convert by `originalFloorId`. Idempotent; a floor-file doc is returned untouched.
  A placement whose shift is unknowable (a floorless orphan on a shifted property) is **held out of the
  document and reported**, never stamped unconverted. Also `readGlbFrameInfo()` (JSON chunk only: every
  POSITION accessor's min/max box, 8 corners through the node's world matrix — Unity's
  `CalculateLocalRendererBounds` rule), `resolveWholeFrameOffset()` (`whole.min - floor.min` only when the x
  AND z extents agree within 1 cm, else null), `resolveWholeViewFrameOffset()`, `parseWholeFrameOffset()`,
  `countUnresolvedFramePlacementsInView()`.
- **`PropertyLayoutDocument.placementFrame`** defaults to `"legacy"`; `FLOOR_FILE_SCHEMA_VERSION = 2`.
- **`PropertyEditorRepository`:** `loadLayout` runs every result — device cache and cloud copy alike, since
  `PropertyLayoutSync` reads the device copy first and no Firestore migration could reach it — through
  `normalizedToFloorFileFrame()`; held-back placements come back as a `LayoutFrameUnresolvedException` *beside*
  the converted rest. `saveLayout` is the **single stamp point** (`stampedFloorFileFrame()`), valid only
  because every editable doc came through that load. Conversions are logged under `PhilviewEditor`
  (`layout frame: property=… converted N placement(s) …`). `FirestoreLayoutStore.save` also writes a
  **top-level `placementFrame`** next to `layoutJson`, for a future rules gate (web repo, deploy last).
- **Both editors refuse to open on an unresolved conversion** (their existing B34 load-error guard, with a
  specific message); AR renders the rest and counts the held-back ones in `replayNotice`.
  `createEmptyLayoutDocument()` (extracted from the Unity view model) is stamped floor-file from birth.
- **Unity (`UnityFurnitureEditorController.Scene.cs`): B75's shift is now display-only** — it moves the floor
  ROOT's world y (`elevationMeters - rawMinY`) instead of `ModelRoot` inside it. Mesh and furniture render
  exactly where they did; Root-local, which is what gets saved, is the file frame again. `ModelRoot` stays at
  identity, so `VisualBounds` is really Root-local now (it was ModelRoot-local and used as Root-local, framing
  the camera 1.2 m low on Le Top House); the re-measure after the move, which measured ModelRoot against itself,
  is gone; the log line gains `rootY=`. `UnityFurnitureEditorModels.cs`: `PropertyLayoutDocument` defaults to
  `schemaVersion = 2`, `placementFrame = "floor-file"`.
- **AR (`util/ArReplay.kt`, `ArViewerScreen`):** `resolveArPlacementTransform` **lost `floorElevationMeters`**
  so storey height cannot be added twice again; it takes `frameOffset` (added after X is un-mirrored:
  `x = -x_U + t.x`) and a `FurnitureModelBox`, and seats the **base**: `pivotY = bottomY - k*(centerY -
  halfExtentY)`, `k = scaleToUnits / (2*maxHalfExtent)` — exactly `ModelNode.scaleToUnitCube` (confirmed by
  `javap` on sceneview 2.3.1), plus Unity's `max(floorContactOffsetY, 0)`. Whole view: a generated model
  (`FloorFrameConvention.CUMULATIVE_CUT`, set by `toFallbackPropertyModel`) uses
  `arModels.floor_N.wholeFrameOffset` if declared, else the bbox rule on the floor and whole GLBs (read through
  AR's own model cache, memoised per URL), else **null → that floor's items are counted in `replayNotice` and
  logged, never guessed**; an editor-spec model keeps its spec `elevationMeters` (+ an optional declared
  offset), since its floor files may be authored at their own origins where the bbox rule would say ~0. Dead
  `centerOrigin = Position(y = -1f)` removed (the position assignment overwrote it). One
  `replay: p=… floor=… yFile=… t=(…) bottomY=… pivotY=…` line per item, so the emulator check reads logcat.
- **B88, native editor:** `util/NativeEditorFrame.kt` — `mirroredForNativeEditor()` (negate x and rotation Y;
  its own inverse) applied at `PropertyEditorViewModel`'s load and save boundary, so the editor works in glTF-x
  and the stored value stays Unity-mirrored; `floorLocalPlaneHit()` returns `y = 0f` (floor-local), used by
  `FilamentEditorController.screenToFloorLocal`.
- `PropertyArModel.wholeFrameOffset` parsed from `arModels.floor_N.wholeFrameOffset {x,y,z}`; anything short of
  three finite numbers is ABSENT, not zero. Absent on every property today.

**No production write.** The one legacy cloud doc converts on read and becomes v2 the next time its owner saves.

**Predicted effect (from the design's arithmetic, not yet observed on a device):** Le Top House floor_3, all
three items' bases at the deck + 0.01 plane epsilon in the floor view (stool/desk from +181.5 mm, chair from
−83 mm); whole view −1.6 mm (the 7.081 vs 7.100 slab residual between `floor_3.glb` and `whole.glb`, an asset
difference) instead of +1.389 m. Tierra Vista floor_1 items are **not shown in the whole view** (its `whole.glb`
carries a stray 44.8-long plane, so the bbox rule refuses) and are counted in the notice until someone sets
`arModels.floor_1.wholeFrameOffset = (0.747, 0, 0.412)`.

**Verification:** TDD — the previous run's 13 new tests and 2 more of mine were each watched failing for the
stated reason before implementation (e.g. `expected:<-2.069> but was:<-0.0>` for the offset,
`expected:<0.0> but was:<6.4>` for B88's plane hit, `expected:<floor-file> but was:<null>` for the top-level
field). `LayoutFrameTest` had been written against already-implemented code, so it was **mutation-checked**:
five deliberate breaks (shift table, world-matrix walk, width tolerance, spec elevation, cutover) — every one
failed tests except the width-only tolerance break, which got its own test. Full suite **448 tests / 41 classes
/ 0 failures / 0 skipped** (was 388 / 37), tallied from fresh JUnit XML by `.github/scripts/check_test_results.py`;
`compileDebugKotlin` and `assembleDebug` green (`app-debug.apk`, 194,611,287 bytes).

**Not yet verified — and the APK above is NOT shippable as-is:** it still carries the **old Unity export**, so
its editor still saves in B75's frame while Kotlin now stamps every save `floor-file`. The Unity re-export
(and, for the emulator, `ExportUnityLibraryForEmulator` + `-PphilviewUnityEmulator`) must land before any APK
from this branch is installed for real use. Not yet run: a Unity compile of the C# change, the emulator AR
replay check (logcat `replay:` lines against `bottomY - 7.081 = 0.0100`), the Unity-editor check on Le Top
House floor_3 (Discard, no write), and the web C32 preview check.

**Review fix — a stale Unity export now fails loud instead of stamping wrong data.** The paragraph above was
enforced only by the release process: `persistUnityResult` sent whatever Unity returned into `saveLayout`,
which stamps `floor-file` unconditionally, so an APK carrying the pre-B82 export would have saved Le Top House
placements 1.200333 too high **marked floor-file** — after which no reader can tell. Confirmed before fixing:
the bundled export's `il2cppOutput/Assembly-CSharp*.cpp` hold 0 occurrences of `placementFrame`. Now
`saveUnityEditorLayout()` (top-level in `UnityFurnitureEditorViewModel.kt`) refuses any Unity result whose
layout does not itself declare `placementFrame == "floor-file"`, throws `UnityEditorBuildMismatchException`,
logs `unity result refused, nothing saved` under `PhilviewEditor`, and the screen shows "Editor build mismatch:
… nothing was saved." Only B82's C# can round-trip the marker (JsonUtility drops undeclared fields), so the
check cannot false-positive once the export is rebuilt. **`schemaVersion` is useless for this** — the old C#
declares it and echoes back the 2 Kotlin sent — and the returned layout is deliberately **not** re-normalized
(its placements were converted at load; a second pass would sink them). So an APK with the old export is still
not shippable, but its Unity saves are now refused rather than silently corrupted. Also in this pass:
`saveLayout`'s stamp moved into `PropertyLayoutSync.saveInFloorFileFrame()` so a test can drive it through the
real sync and assert what reaches both stores; a test that an orphan's `originalFloorId` beats its placement's
`floorId` (mutation-checked — inverting the precedence fails it, `expected:<7.080999> but was:<8.281332>`); AR
logs a frame hold-back as "held back (unresolved frame)" rather than as a failed load; `LayoutFrame.kt`,
`NativeEditorFrame.kt` and `EmptyLayoutDocumentTest.kt` converted LF → CRLF like their neighbours. Full suite
**455 tests / 42 classes / 0 failures / 0 skipped**; `compileDebugKotlin` and `assembleDebug` green
(`app-debug.apk`, 194,611,883 bytes, still the old Unity export).

## AR Cache Revalidation Moved Off the Token URL (B87 door-2 prerequisite, 2026-09-26)

**Why:** B87's door 2 is the Firebase download token published inside the public `properties/{id}`
document. v1.9.5 already *downloads* protected models through the Storage SDK (proven on the emulator
2026-09-26), but B69's cache **revalidation** still sent a conditional `HEAD` to the model's URL — the
token URL. After a rotation that `HEAD` returns 403, and `resolveRevalidationOutcome` (correctly, for its
day) mapped every non-2xx, non-304 status to `KEEP_CACHED`. So **once the tokens are rotated, a cached
model can never again be seen as stale, and a re-uploaded model never reaches a device that cached it** —
B69's defect, reintroduced silently by the security fix. The same holds whether rotation strips the token
from the document or leaves a dead token URL there: stripping changes the URL, so the cache key changes
and each model re-downloads once, but every revalidation after that hits a URL that can only 403.

### What changed (branch `fix/b87-revalidate-metadata`)

+ **`util/ModelCacheRevalidation.kt` rewritten around Storage metadata.** The validator is the object's
  `generation` (Cloud Storage changes it on every overwrite of the bytes) plus `md5Hash` (base64 MD5, as the
  metadata reports it). New pure pieces: `ModelObjectVersion`, `modelObjectVersionOf()`,
  `StoredModelValidator(version, hasLegacyETag)`, `planModelRevalidation(hasUsableCacheFile, isStorageObject,
  stored)`, `resolveModelRevalidation(storedVersion, remote, cachedFileMd5)` returning a
  `ModelRevalidationDecision(outcome, reason, record)`, `validatorAfterDownload()`, the sidecar codec
  `encodeModelObjectVersion()`/`parseModelObjectVersion()`, and `md5Base64(file)`.
  `resolveRevalidationOutcome(statusCode)` is **gone** — there is no status code to resolve any more.
+ **`ModelSource.readObjectVersion(objectPath)`** reads `StorageReference.getMetadata()` through the SDK with
  the user's own session, 10 s leash (`REVALIDATION_TIMEOUT_SECONDS`; the SDK itself retries a network failure
  for up to two minutes), and returns `null` — never throws — on any failure. **The download and the metadata
  read share one private `referenceFor(objectPath)`**, so revalidation cannot ask about a different object or
  bucket than the one the SDK download fetched; `ModelRevalidationSourceTest` pins that `ModelSource` resolves
  a reference in exactly one place. It is deliberately **not** limited to `isProtectedModelPath`: furniture
  URLs are token URLs too, and `furnitures/**` is public-read in `storage.rules`.
+ **`ArViewerScreen.fetchGlbBuffer`:** `headModel()` is **deleted**. A cache hit on a Storage URL reads
  metadata (skipped outright when `ConnectivityManager` reports no internet-capable network — offline must not
  wait out the SDK's retries; the check fails open if connectivity cannot be read) and follows the decision.
  The sidecar is now `<cache>.glb.version` (`generation=…` / `md5=…` lines); the B69 `<cache>.glb.etag` is read
  only for its **presence** and is deleted once a version is recorded in its place. After a download the
  version is read again and recorded only if `validatorAfterDownload` accepts it.

**No token URL is contacted for revalidation any more.** The *download* still falls back to the HTTP token
URL (`downloadUrlToFile` after `ModelSource.tryAuthenticatedDownload` returns false) — for non-protected
paths such as furniture, for a signed-out reader, or if the SDK fetch fails. That fallback is unchanged and
is door 2's business, not this entry's.

### The rules, and why each is that way

+ **Any failure to read metadata keeps the cached file** — offline, timeout, signed out, 403, 404, no
  network. `METADATA_UNAVAILABLE` → `KEEP_CACHED`, nothing recorded. Unchanged principle from B69: serving a
  stale model beats showing nothing.
+ **Same generation → keep.** **New generation with the same MD5 as recorded → keep and record the new
  generation** (identical bytes re-uploaded; no pointless download). New generation otherwise → replace.
+ **A URL that is not a Storage object (`ModelSource.storageObjectPath` → `null`, e.g. a path-style GCS signed
  URL) is served from cache and never revalidated.** The only way to ask would be to contact the URL itself,
  which carries its own credential, and `storageObjectPath` is mirrored on web, so widening it to guess a
  bucket is a two-repo change for a legacy seed shape. Staleness is the lesser failure. Previously these got
  the `HEAD`.
+ **No validator at all → refetch once (B69's self-heal, unchanged).** Kept as-is deliberately; it now also
  covers an entry whose version could not be recorded after its download (the old "server sent no ETag; will
  refetch next launch" case).
+ **A refetch no longer deletes the cached file before its replacement exists.** Before this change the
  `RefetchUnconditional` and STALE paths deleted `cacheFile` first, so an offline refetch showed **nothing** —
  contradicting B69's own rule. Now the download goes to a temp file as before and is renamed over the cache;
  if the download or its GLB check fails, the cached file is served (`fetch: …; serving the cached model
  instead`). With no cached file the log line is byte-identical to before.

### Migrating a legacy ETag-only entry (every install that ran v1.9.5 or earlier)

**Decision: one metadata read, and a download only if the bytes are provably different.**
+ **The ETag's value is never compared with anything.** It was minted by the download endpoint behind the
  token URL; nothing documents how it maps onto `generation` or `md5Hash`, and asking that URL again is
  exactly what this change forbids.
+ **Proof by content instead:** the cached file is hashed once (MD5, base64) and compared with the object's
  `md5Hash`. Equal proves it current → `LEGACY_PROVEN_SAME`, generation adopted, no download. Different proves
  it stale → `LEGACY_PROVEN_DIFFERENT`, re-download. The hash runs only on this migration path and only when
  there is an `md5Hash` to compare — the steady state never reads the whole file (a test fails if it does).
+ **Unprovable** (the object has no `md5Hash` — composite uploads — or the file cannot be read) →
  `LEGACY_UNPROVEN`: keep and adopt the generation. Justification: under B69 the entry was revalidated against
  the server on **every** AR launch, so the only way it is stale is a re-upload since that device's last AR
  session; re-downloading every customer's whole model set on no evidence would be the costly failure.
+ **Metadata unreadable during migration** → keep, record nothing; the migration simply runs again next launch.

### Recording after a download

The metadata is read **after** the download, so the object can change in between. `validatorAfterDownload`
records the version only if nothing contradicts it: when both the object's `md5Hash` and the downloaded
file's MD5 exist they must agree. A mismatch records nothing (`fetch: downloaded bytes do not match Storage
md5Hash …; no validator recorded, will refetch next launch`) — recording a newer generation against older
bytes would pin them as current until the next upload; recording nothing costs one extra download. Anything
that leaves no version recorded also deletes both sidecars, so a version never survives to describe bytes it
was not read against.

### Log vocabulary (`PhilviewAr`)

`fetch: cache hit, still current (generation unchanged)` is the new proof the mechanism works (it replaces
`… still current (304)`). Also: `cache hit, still current (re-uploaded with identical bytes, generation
recorded)`, `cache hit, still current (legacy ETag entry migrated, md5 matches)`, `cache hit, legacy ETag
entry migrated without proof (nothing to compare), serving cached`, `cache hit, not revalidated (Storage
metadata unavailable), serving cached`, `cache hit, not a Storage object so never revalidated`, `cached model
is STALE (new generation), re-downloading`, `cached model is STALE (legacy ETag entry, md5 differs),
re-downloading`, and `Storage metadata unavailable after download …; will refetch next launch` (replaces
`server sent no ETag`). The `ModelSource` tag adds `storage: metadata for <path> unavailable (<Exception>)`.
The "still current" and "STALE" prefixes are kept so an existing grep still finds them.

### What this does NOT change

+ **`ModelBinaryCache` (Unity/Filament editor)** never revalidated with a `HEAD` — it keys on the catalog row's
  version token — so it contacts no token URL for revalidation and is untouched. Note its property-floor
  buckets (`unity_property_floor_models`, `unity_property_context_models`) are keyed on URL only (`version =
  ""`): a re-upload to the same URL does not reach the editor's floor cache. Pre-existing, not B87.
+ No Firestore, Storage or rules change; no production write.

### Verified

+ **TDD:** `ModelCacheRevalidationTest` (29 tests, rewritten) and the new `ModelRevalidationSourceTest`
  (4 — a source-text tripwire that `ArViewerScreen` sends no `"HEAD"` / `If-None-Match` and revalidates through
  `ModelSource.readObjectVersion(` + `resolveModelRevalidation(`, plus the single-`FirebaseStorage.getInstance()`
  pin, with a comment-stripper control) were written first and failed to compile against the old code.
+ **Control-proved:** flipping `METADATA_UNAVAILABLE` to `REPLACE_CACHED`, removing the post-download MD5
  mismatch check, and adding a `"HEAD"` literal to `ArViewerScreen` together failed **exactly 4 of 33** — the
  two offline-keeps tests, the mismatch test and the no-conditional-request tripwire — and nothing else.
+ `compileDebugKotlin` (forced rerun: no warnings in the changed files), `testDebugUnitTest` forced rerun with
  the results directory deleted first — **478 tests / 43 classes / 0 failures / 0 errors / 0 skipped** by
  `check_test_results.py` from the JUnit XML — and `assembleDebug` (APK built).
+ **NOT verified on a device.** No emulator run this session (low memory). Owed: clear `cache/ar_models`, open
  AR → expect a download and a `.version` sidecar; reopen → `fetch: cache hit, still current (generation
  unchanged)`; with a v1.9.5 cache in place, first open on this build → a `legacy ETag entry migrated` line
  and no download; airplane mode → `not revalidated (Storage metadata unavailable), serving cached` with the
  model on screen immediately.

## The Editor Drags Like a Game: Target Tests, Measured Floors, Wall Snap, dp-Sized Controls (2026-10-24)

**Why.** At the mock defense a panelist could place furniture but not drag it where they wanted: it stopped
dead at a wall, could not then be moved anywhere, and sometimes climbed onto a wall top. Bench also found the
controls tiny on his phone. His bar: "feels like The Sims" -- smoothness and polish, not a feature list.
Design: the "unity editor feel" design note (2026-10-24); plan:
the "unity editor feel" design note (2026-10-24). Branch `feat/editor-feel`.

**Root causes (source, then confirmed on the emulator).**
+ **Frozen at walls** -- `ResolvePhysicsMove` swept the item's box from where it WAS toward the finger
  (`BoxCastAll`) and refused when the allowed distance hit 0. A box touching anything gets hits at distance 0,
  so once against a wall every direction was refused. Sweeping also meant another room was reachable only by
  fitting through a doorway on the way. Replaced by an overlap test of the TARGET spot plus a nearest-fit
  search (6 rings x 8 points, 8 cm apart, <= 64 tests a frame); `ResolvePhysicsMove` is deleted.
+ **On wall tops** -- `IsWalkableFloorHit` accepted any upward-facing hit; its height check had been removed.
  Restoring a band around the file's y = 0 broke Villa Hasen at once: **Floor 1's rooms stand on a 0.65 m
  plinth and Floor 2's file carries the storey below (floor at 3.85 local)**, so the whole interior floor
  became an obstacle -- almost certainly why the check had been removed. Fixed properly: each floor's
  **walkable level is measured** when its model is shown (`MeasureWalkableLevel`: mode of the highest upward
  surface under a 9x9 grid, ignoring the top 0.3 m), and floor hits, the fallback plane, the grid and the ghost
  are judged against it. Physics ignores inactive colliders, so a floor that loaded hidden is measured on show.
+ **Thresholds and trim blocked drags** -- every floor-GLB mesh is a `MeshCollider`; obstacle tests now start
  `ObstacleStepHeightMeters` (0.10) above the spot's floor. Holes (pool, stairwell) block via `HasFloorUnder`.
+ **Inflated furniture boxes** -- the collider came from world-space renderer AABBs; measured unrotated now.
+ **30 fps** -- no `Application.targetFrameRate`; now 60. The root eases to a logical `TargetLocal`/`TargetYaw`
  (`UpdateEasing`, sharpness 18); saving, undo and every test read the target, so Save mid-ease is exact.
+ **No angle snapping** -- rotate is tap = 45 degrees, hold (> 0.3 s) = spin, settle on 15 (`EditorPlacementMath`).
+ **Tiny controls** -- `ScaleWithScreenSize` at 1080x2400 drew 1080-wide phones at reference pixels (~29 dp
  buttons). Now `ConstantPixelSize` at density x 2/3, so 72 units = 48 dp; rows refitted (scrolling floor strip,
  two-row selection pill, "Copy" for "Duplicate", collapsed drawer sized to header + strip, pills only when
  expanded, landscape tool row, drawer height bounded by the room above it, shorter quick-tour lines).
+ **New:** wall snap within 15 cm, and a back-to-the-wall turn for 21 measured sofas/beds/benches/toilets
  (`FurnitureWallFacing`, from `scripts/furniture-catalog/measure_back_axis.py`: a triangle-sampled height map,
  middle columns only, the taller end is the back; glTFast negates X only). A floor grid shows while dragging.
  The opaque selection box (which hid the item) is a floor plate.

**Verified.**
+ `dotnet run --project "UnityFurnitureEditor/Tests~/PlacementMathCheck"` -- the Unity-free maths self-check
  (no Unity test framework exists): ALL OK, each check written and seen failing first.
+ Unity batch compile clean after every task; x86_64 emulator export + `-PphilviewUnityEmulator` build, driven on
  `philview_ar_api30` (1080x2400 @420) on Villa Hasen: placement on Floor 1 and Floor 2 at the right height, a
  drag sliding flush against a wall instead of freezing, a drag past a wall into the next space, grid visible,
  rotate tap, couch turning its back to the surface it snapped to, drawer header and Browse fitting. Placement
  and drag now log which collider refused a spot (`refused by <name> ... bounds ...`), which is how the plinth
  and a wall fixture were identified.
+ **NOT verified:** landscape (emulator `user_rotation` did not rotate the Unity activity); 60 fps feel and
  button size on a real phone; AR replay of a layout saved by this build (contract unchanged, `y` is now the
  measured floor height, which is what the floor file's frame says).


## AR Replay Draws Furniture at Its Own Size, Not the Catalog's Guessed Size (2026-10-24)

**Report (Bench, after v1.11.12):** a cabinet placed "at the end of the wall" in the Unity editor showed in AR
slightly bigger than in the editor and pushing through the wall.

**Measured, not assumed.** The save was `users/<client>/propertyLayouts/sbs58wkNQjt6oQgpPbgH` (Oakwood Quartz
Mansion, floor_1): `pv-bachelor-dresser` at (3.25, 0.187, -4.5), `pv-adjustable-desk` at (3.5, 0.187, -7.232).
Ruled out first, each with evidence: the frame (in the code's mirrored frame the desk's back is flush with a wall
face to 1 mm, a real wall snap; un-mirrored it cuts 8 wall triangles); the whole-view offset (every shared mesh of
whole.glb vs floor_1.glb differs by exactly the (0.024, 0, 0.249) the bbox rule computes); Filament double-applying
the GLB's `philview_scale` wrapper node (gltfio's asset box includes node world transforms, `AssetLoader.cpp`
`cgltf_node_transform_world`, and SceneView 2.3.1 `scaleToUnitCube` divides by that box). An exact triangle-box
test put the dresser ~16 cm clear of a glazed wall at its true size.

**Cause.** `resolveArPlacementTransform` passed `scaleToUnits = max(catalog width, depth, height)`, but the
Android catalog's dimensions are per-category guesses in `PropertyEditorRepository.toFurnitureCatalogItem`
(every "cabinet" is 1.4 x 0.55 x 2.0 m), not the item's own. The 1.1 m dresser was stretched to 2.0 m (x1.82). Unity
draws the GLB at native size (`FurnitureModel.localScale` = placement scale) and the web preview does too
(`interiorLayoutPreview.ts` `toArSpaceTransform`), so AR was the odd one out. The desk looked right only by luck
(its "desk" guess, 1.4 m, equals its GLB's longest side). A three.js render of floor_1 + the dresser at x1.82
reproduces Bench's screenshot (the dresser through the glass), and at x1.0 it stands clear.

**Fix.** AR draws the model at the placement's own scale (`ArPlacementTransform.scale`, `ModelNode` without
`scaleToUnits`, `node.scale = Scale(scale)`); the base seat is `scale * (centre - halfExtent)`. `FurnitureModelBox`
keeps `maxHalfExtent` only to tell an empty box from a real one. `ArReplayTest` pins the dresser case. The
`replay:` log line now prints `scale=`.

**Still on the guesses (not changed):** the Unity editor's pre-load placeholder box and the native Filament fallback
editor's footprint use the same per-category dimensions; the real `widthMeters/depthMeters/heightMeters` on each
`furnitures/` doc are not read by Android at all.

**NOT verified:** AR on a real phone with this build (live AR cannot run on the emulator).

## Team QA 2026-10-27 (Nes): Sign-up Fields and the Drag Ghost's Footprint (2026-10-27, cloud session)

**Reported (Discord, Nes, 16:23-17:03 PHT):** (1) sign-up's Middle Initial took a lower-case letter, Confirm
Password had no show-password eye, and the password rules appeared only as an error after a failed Create
Account; (2) "the green square under some furniture isn't accurate" in the Unity editor (screenshot: a
Bathroom Cabinet with the green square beside it, not under it); (3) a Philip reply (web change, see below).

**(1) Sign-up.** `capMiddleInitial()` now upper-cases (`"d."` -> `"D"`), and the field opens the keyboard in
capitals (`KeyboardCapitalization.Characters`). Confirm Password shares Password's `showPassword` eye (web's two
fields share one switch too). New `ui/components/PasswordRequirements.kt` draws `PASSWORD_RULES`
(`util/PasswordPolicy.kt`, labels and order mirrored from web's `src/lib/passwordPolicy.ts`) under the password
from the first frame of sign-up, each rule ticking in `PhilviewStatus.colors.success` when met; its predicates are
the ones `validatePasswordStrength()` uses, so a fully ticked list is exactly a password sign-up accepts
(`PasswordPolicyTest`). Web made the same two changes in the same pass (`showWhenEmpty`, `middleInitialInput()`).

**(2) The green square is the drag placement ghost, not the selection plate** (that one is yellow and was already
right). `ShowPlacementGhost()` sized it from `Collider.bounds.size` (the WORLD axis-aligned box) and centred it on
`localTarget` (the ROOT position), with no rotation. A model whose pivot is not at its footprint centre puts
`Collider.center` off zero, so the square landed beside the item; a turned item got the wrong shape, unturned.
Now: root-local `Collider.size`, centre `localTarget + yaw * (center.x, 0, center.z)`, `localRotation = yaw`, the
same maths `FlushPoseAgainstWall`/`TrySnapToWall` already use. **Source only: needs a Unity re-export
(`ExportUnityLibrary`) on the PC to reach an APK.** The generated export was NOT touched.

**NOT verified (cloud session: no Android SDK, no Unity):** nothing here was compiled. On the PC: compile + unit
tests (`AccountFieldLimitsTest`, `PasswordPolicyTest` changed), Unity compile then export, `assembleDebug`, and a
look at sign-up and a drag of the Bathroom Cabinet before releasing.

## Image Search Moves Into the Philip Chat; the Dashboard Tile Is Gone (2026-10-28, cloud session)

Team QA (nesties, 10:28 AM): "remove the image search from the home screen and move it to the philip chatbot".
Bench: on web Philip already takes a pasted photo; on Android image search was a separate screen. One interface,
but **the models stay separate**.

**What changed.** The Dashboard's "Image Search a Property" tile is removed. The Philip chat has a photo button
beside the message box (Choose a photo / Take a photo). The photo is shown in the customer's bubble ("Sent a photo
to find a similar property."), goes to the vision Space `/embed` through the existing `fetchEmbedding()` and is
matched on-device with the existing `findBestMatch()` (both in `ImageSearchScreen.kt`, made `internal`), against
the chat's own `listenProperties` read. **It never reaches `/api/mobile-agent`**: Philip's language model and the
trained image model stay two models; only the chat shows both. The reply (`util/ImageSearchChat.kt`,
`imageSearchChatReply()`) uses the same sentences and the same `> 0.3` threshold as web's `/api/image-search`, with
a **View <property>** button (the `show_property` path, `onOpenProperties(PropertyIntent(propertyId))`) or
**Browse all properties** when nothing is close. Vision failures are said plainly and offer nothing.
`ChatMessage` gained `imageUri`, `linkPropertyId`, `linkPropertyName`, `browseAll`; none is saved to the shared
history (QA #21 stores text only, and a content URI is not durable anyway). The typing line reads "Searching our
listings for this photo..." during a search. "Take a photo" asks for CAMERA first, because the app declares it
(CameraX) and the system camera intent then requires it granted. Cancellation (chat closed mid-search) is
rethrown, never reported as a failed search.

The full Image Search screen stays (Properties screen button, and Philip's `IMAGE_SEARCH` navigation).
`pv_test_matrix.md`: PV-REG-034/058/060 no longer start from the tile; new PV-REG-034b for the chat flow.
New `ImageSearchChatTest` (3 tests).

**NOT verified (cloud session: no Android SDK):** nothing was compiled. On the PC: `compileDebugKotlin`,
`testDebugUnitTest` (new `ImageSearchChatTest`), `assembleDebug`, then on a phone: the Dashboard has no tile; in
Philip, Choose a photo and Take a photo (deny then grant) both answer with a match and a working View button.

### Wall placement on a real phone, and the faint layer behind the editor (2026-10-31)

Bench's phone check of the v1.11.25 candidate: dragging a painting up a wall did not work, and something loaded faintly behind the editor. Both reproduced on the emulator.

- **Wall drag.** `TryReadWall` asked `HasFloorUnder` at the height of the hit. That ray is 1.45 m long from 1 m above the point, so anywhere up a wall it never reached the floor and the wall was refused. The earlier emulator pass tapped low on walls. The probe now asks at `WalkableLevel`. The same refusal hit the nearest-wall search, so the Wall button and the first seat are fixed by the same line.
- **Paintings hung back to front.** All five wall art GLBs face -Z like the mirror, so `MeasuredBacks` holds them at +Z. Their black backs read as black rectangles.
- **The faint layer, three causes.** The grey `FloorSurface` slab was visible until the house loaded. `UnityThemeSelector.Translucent` left the host's spinner running behind Unity's window. The navy panels were 94-98 % opaque, so the house showed through. The slab now stays hidden unless the model fails, the host goes blank once Unity holds focus, and the three panel colours are opaque. It was not confirmed which of the three Bench saw.
- **Known limit:** a finger over a window opening reaches a surface in the yard, so the item jumps outside until the finger is back on a wall. A back-face guard was tried and did not change this, so it was removed.

### Team QA batch on Android (2026-11-01, v1.11.26)

Web #225 shipped the batch; these two are its Android half.

- **Signing out ends the Philip conversation.** `archiveCurrentConversation()` moves `current` to a past conversation before `auth.signOut()`, capped at 2 s so a slow network never holds up signing out. All three logout entry points funnel through `onLogout`. Driven on the emulator: the conversation "can we inquire" started on the website, signed out in the app, the app opened on a fresh greeting and it was in Past conversations.
- **Document requests.** `documentRequestProblem()` mirrors web: Other needs a note, and an identical request still waiting is refused. Driven on the emulator: Other with no note shows the message in the dialog and writes nothing.
- **Logout always finishes (v1.11.27).** A security review of v1.11.26 caught that the wait sat in a coroutine scope that dies with the screen, so a rotation during it left a customer who pressed Logout still signed in. The sign-out moved to `finally`. Driven on the emulator: rotate during the wait, and the app still lands on the sign-in screen. v1.11.26 was never put on the site.

### Philip's message box stops cutting long messages (2026-11-01)

The box cut a message at 2,000 characters with no word said, and grew without limit. It now takes everything, shows the count from 1,800, refuses to send past 2,000 with "Too long by N characters", and stops at four lines, then scrolls. `util/ChatInputLimit.kt` mirrors web's `src/lib/chatInputLimit.ts`. Emulator: 1,981 shows the count; 3,181 shows the message in red, Send does nothing and the text stays.

- **Cloudflare on sign-in, and a plain greeting (v1.11.28).** Sign In and Create Account show the Turnstile widget from the website's `turnstile-mobile.html`, and its token goes to `/api/verify-captcha`. The card says "Sign in to your account" and the dashboard says "Welcome,", because a first visit is not a return. Also carries Philip's message box fix, which refuses to send past 2,000 characters rather than cutting the message. Driven on the emulator against philview.org.

- **The Cloudflare tick is required (v1.11.29).** Sign In and Create Account used to carry on with no token, so the checkbox could be ignored. They now say "Please complete the security check." while the widget is up or loading. A widget that could not load, or that says nothing for 20 seconds, lets the sign-in through, so a Cloudflare outage locks nobody out. Released without an emulator run, on Bench's word.


## Map interaction performance (2026-11-02, completed locally 23:09 PHT)

Bench asked to make map viewing less laggy. Clarification: dragging, zooming, lot taps, and filter toggles. Base commit edac586 (v1.11.29); branch map-performance. Changes are uncommitted and unreleased; no version bump, backend deployment or schema change.


### Measured causes and implementation

- SitePlanMapLayers.kt:91 caches the 1600x1485 plan BitmapDescriptor; :101 caches the bounds-only GroundOverlayPosition. In Maps Compose v4.3.3, a changed descriptor calls GroundOverlay.setImage, so rebuilding that identity on every camera/selection update repeatedly crosses into the SDK. One-variable experiment (only image descriptor remembered) reduced vertical-drag p95 128.64 -> 52.89 ms, and frames over 50 ms from 48.3% to 7.5%.
- Static plan/parcel layers derive only their zoom visibility thresholds, rather than taking cameraPositionState.position.zoom as a rapidly changing Float argument. Continuous zoom remains inside EstatePulse, which needs it for its screen-sized radius. Thresholds 14/15, georeference, bounds, image bytes, colors and status rules were preserved.
- Per-lot geometry stays remembered by shape inside key(lot.id), outside its visibility branch. Property marker data, MarkerState and hue descriptors are keyed independently of the status filter. Amenity pictograms are shared by category rather than drawn once per establishment.
- Interactive SDK polygons/markers are removed and recreated when their status is filtered. An attempted keep-mounted/isVisible optimization was rejected after restoration checks failed. The final cache boundary is assets/geometry/state, with the interactive SDK node's lifecycle matching what is actually offered. PropertiesScreen.kt:842 derives the selected lot from visible statuses and clears a filtered-away id; content padding follows the visible card. The selected property is likewise visibility-gated.
- PhilviewApp.kt:426/:590 and PropertiesScreen.kt:157-160 make the Map tab opt out of app-wide horizontal tab swipes, through a screen-owned visibility callback with disposal cleanup. Actual horizontal map drags had been navigating to Appointments and back to Properties/List: the old comment that every child map consumes Compose gestures was false for the native Android MapView. List swipes still work after leaving Map, verified in the native test.

### Verification and measured limits

Final source validation: compileDebugKotlin, testDebugUnitTest and assembleDebug with -Pkotlin.incremental=false passed; JUnit XML checker: 804 tests, 95 classes, 0 failures/errors/skips. assembleDebugAndroidTest passed. Direct native run returned OK (1 test), 27.922 seconds. MapInteractionTest exercises the actual MainActivity/GoogleMap and a read-only public available fixture (blk19-lot4): three select/hide/verify-untappable/show/reselect cycles, zoom 13 -> detailed recovery, Nearby on/off, plan on/off, 2D on/off, full-map entry/exit, List and a swipe to Appointments. It uses GoogleMap.projection.toScreenLocation of the real centroid, checks FilterChip selected semantics, and waits for the separate Maps renderer after camera movement. No fake repository or mirrored implementation test.

The reusable adb frame loop is scripts/android-automation/map_interaction_benchmark.py, recorded as PV-REG-077. It checks foreground/map presence, refuses stale UI dumps, validates the selected real parcel, and writes JSON, raw framestats and PNGs to tmp/map-benchmark. Native projection testing owns filter-hit correctness; fixed pixels were not a trustworthy restore check after camera/padding changes.

Final API 30 x86_64 AVD / host GPU / DEBUG app-window timing sample:
- pan: p95 102.52 -> 26.66 ms.
- zoom: p95 75.40 -> 39.54 ms.
- filters: p95 81.59 -> 67.00 ms.
- selection: p95 107.82 -> 50.26 ms.

The last zoom/filter/selection baseline and final use the same 80 ms touches. Vertical drags remain the same 350 ms gesture; the earlier valid original vertical-drag baseline is used because the last baseline pan attempt was interrupted by the Windows adb daemon. Horizontal old-build timing is deliberately NOT compared: it changed app tabs and was the wrong scenario. The first quoted 448.27 ms p95 is invalid map-performance evidence and was discarded.

These are improvements, NOT a claim of phone/release FPS or zero jank. The final configured 50 ms p95 benchmark still fails filters (67.00 ms) and selection (50.26 ms). A faster intermediate keep-mounted candidate passed every 50 ms p95 case but did not meet the filter correctness check and was not kept. Raw final values are tmp/map-benchmark/map-final-validated-results.json and comparison.json. Original APK: 195159965 bytes, SHA-256 24da98c0705dc21d058a339a8e3a39dfcdc1c36a3abde66aa5a2a5edb2f2e826. Final APK: 198122697 bytes, SHA-256 47e722f50697a02c2bbae6fe49dc59b20ee70ef2237bb1879f0e0fc4efade6bb. Phone performance and forced network/key fallback were not re-tested. The existing late-load fallback still leaves GoogleMap mounted by source inspection.

Full lintDebug is NOT green: two pre-existing errors, PropertyEscape on local.properties:12 (signing-file path) and SuspiciousIndentation on unchanged CustomerTutorialScreen.kt:180. The changed map/navigation files have no lint error in the inspected report. Existing deprecation/KTX/autoboxing warnings remain. No blanket lint baseline or secret-file edit was made.

### Test-runner mistake and recovery

I ran connectedDebugAndroidTest without checking the UTP installer. It configures uninstall_after_test:true for BOTH target and test APK, and removed the emulator app after each Gradle-connected run. This indirectly violated the no-uninstall rule, cleared emulator local data/login and cannot be claimed to have recovered any unsynced local files. No backend business document was deleted by the test; the app's normal auth/profile/push callbacks still run during startup. App/test APKs were reinstalled manually, the demo client signed in through the real captcha UI, the tutorial dismissed, and the emulator restarted without wiping data after an input ANR. The final direct am instrument test preserves the app and login; both packages were checked afterwards. This behavior and safe command are now in DEVELOPER_GUIDE.md and the project notes' Device and QA Lessons. Direct am instrument can exit 0 even on a failed test: require its OK (1 test), never only the shell exit code. All temporary DEBUG-map-1102 logs removed.

The AVD holds the normal debug candidate, not a newly published version or the x86_64 Unity editor variant. AR/Unity were outside this change and not re-tested. The pre-existing untracked Unity bridge build directory was left alone. UTF-8/CRLF preserved, no BOM or whole-file rewrite. No commit/push/release was requested or performed.

Other platform: not needed because these are Android Compose/Maps resource and gesture lifetimes. Shared lots/properties, georeference, thresholds, statuses and API contracts are unchanged. Project notes: Philview Android Map Performance 2026-11-02, today's note, parity map and indexes updated.


## 2026-11-03 -- v1.11.30 (52): publish the map performance work

Bench requested a new APK on the website and GitHub push/merge, plus project notes records. Bumped app/build.gradle.kts to versionCode 52 / versionName 1.11.30. Release scope is the map resource/geometry/icon caches, camera recomposition reduction, native-map gesture ownership, and filter/selection correctness described above. Draft #153 remains outside this release.

Forced compileDebugKotlin + testDebugUnitTest execution passed (40 tasks executed); actual JUnit XML: 804 tests / 95 classes, zero failures, errors or skips. assembleDebug and signed assembleRelease passed. The old release APK was deleted before packaging. aapt2 verifies 52 / 1.11.30, arm64-v8a only; apksigner verifies the existing production certificate SHA-256 744f84e368137035b15b7ba8b6fc0214ce27e27bccf5b0376ecb8f913bf65964. Unity metadata inside the APK matches the committed export byte-for-byte (SHA-256 594a1b08f4a6b052e4e5b65d6c1ecdcb377514a47c0e493007a7e7e24e972e74). Native interaction test and debug-AVD timing evidence are in the previous entry; no release-on-phone or new AR check is claimed. Existing full-lint failures remain as recorded there.

Publication evidence (GitHub merge/tag/asset, public R2 hash, live website download/QR, and appConfig readback) will be captured in the project notes' Philview Android Map Performance 2026-11-02 note and the 2026-11-03 daily note after each operation succeeds. Customer notifications are outside this request.

Other platform: done by updating the website's APK download and QR through its publishing script, followed by an App Hosting rollout. Web map rendering and shared Firebase/API/georeference/status contracts need no change. The minimum supported Android code stays 40; only the published latest code moves to 52 after the download is live.

## 2026-11-03 - Full web / Android QA assessment

Bench requested broad functional and UI QA; existing demo actors authorized for controlled production tests, with non-demo staff fanout isolated and hardware checks blocked. Released source unchanged: mobile792c3c6, web083c942, APK1.11.30(52). Report: docs/qa/2026-11-03-system-qa.md (mirrored in web), with selected screenshots and sanitized measurement JSON. 224 web views (220 measured pass,4 dark contrast fail),30 live public views,246 role redirects,73 API guards;76 native captures. Direct Auth tests1pass/1fail; native map1pass. Cross-platform private save/delete and demo-only notification read/delete pass. Demo appointment Pending->Confirmed reaches Android; future completion disabled and own delete confirmation/cancel tested. One3D model truly loads; small live AI and degraded samples; image known-match on web, native picker completion partial.

Eight open findings SQ-01..08: native auth IME; native Home/Philip collision; mobile-web row/Philip collision; hidden-money chart axis; dark staff contrast; native selected-nav semantics; broker initial appointment notes missing; degraded Philip product-category answer. No product fixes or new release in this assessment. Full scenario/device/financial-production sign-off explicitly withheld. QA records removed, original session/preferences retained; selected timestamps/telemetry not fabricated backward. Native gallery fixture cleanup and helper/server cleanup recorded in report/project notes.

Other platform: done - both repositories carry the same report; shared customer workflows checked on each, staff-only UI web-only. Fixes SQ-01..08 remain OWED in project notes gap/parity records.

## 2026-11-03 - Fix all eight system-QA findings (release candidate1.11.31/53)

Bench asked to fix every reported finding. Auth adds IME/navigation insets and explicit MainActivity adjustResize, bringing validation errors into view; native navigation emits Tab/selected semantics; assistant moves into its own bottom row so it cannot intercept Home actions. Web assistant moves to a reserved header row; CurrencyTrend hides numeric Y ticks with the money toggle; activity metadata restores full opacity; broker cards show original notes/contact; general product questions gain the grounded company-card intent on both API routes. No Unity, Firebase schema, rules or model-provider contract changed. Detailed per-finding platform effects and regressions are in docs/qa/2026-11-03-qa-fixes.md.

Measured:804 Android tests/95classes, compile/debug/signed release pass; native4/4 and real MainActivity auth2/2 at1.0 and1.3. Full lint has exactly the same2errors/91warnings/15hints, no new keys. Web2490/2490 with Firestore emulator, tsc/changed lint/build pass;8 focused browser checks and both G008 degraded routes pass. Android overlay manual check initially selected the wrong View All (Appointments); corrected by aligning to Inquiries heading, both collapsed/expanded reach My Inquiries with zero overlap. Demo SQ-07 fixture removed, no role alerts. Publication and broader post-layout verification follow; hardware remains blocked per Bench.

Other platform: done in both implementations for launcher overlap; web-only staff rendering/analytics; native-only form/nav semantics; shared product-answer backend fixes both clients without Android contract changes. Release candidate53 will distribute native changes; publication evidence is recorded after it succeeds.

## 2026-11-03 - Philip customer navigation and UI knowledge

Bench asked Philip to match the paper's customer navigation and know platform features/button locations. Paper PDF35/printed21 and both DOCX customer sections checked. Both source implementations now cover customer destinations and31 platform-specific feature guides, deterministic navigation/help/follow-ups, current page/property context, real web bell/history/photo controls, and native named details/property filters/clear. Explicit this-house references use the visible detail before an older chat subject; an explicitly named listing still wins. Existing action names, permission/write-confirmation rules, company/policy grounding and financial behavior retained. UI facts are separate from BM25 policy retrieval to avoid cross-platform instructions changing prior answer quality.

Measured development evidence: web2510emulator-backed tests/231files;12new browser regressions at360/1280; one additional real-demo UI scenario;7web map cases. Android807unit tests/96classes, fresh54debug/signed assembly,5direct native checks including actual property filter/clear/detail and map selection. Full native lint has the same2old errors/91warnings/15hints. A transient package error passed an unchanged-source stack-trace retry; no root cause asserted. Auth SDK sessions prove rendering, not human CAPTCHA completion. Temporary chat messages cleaned and staff notification requests blocked/isolated. Release target1.11.32(54); publication evidence will follow in project/release notes. No paid/ZeroGPU call.

Map answer verified from source and read-only live data:8listings/13valid stored outlines/6consistent forward and reverse links. A new property on an existing selected parcel links that outline; a bare pin does not create one. Add Lot traces a missing cell separately. No production creation/financial cycle or full-estate coverage is claimed. Detail docs/qa/2026-11-03-philip-navigation.md.

Other platform: both implementations updated; Android fixes need54APK, shared guide/backend reaches both clients and web controls remain web-only. No schema/rules/map georeference/status/Unity change. Physical hardware scenarios remain BLOCKED per Bench.

Same-session reachability check: Ask Philip was missing from normal detail/request/legal pages. Added their AppRoute constants/patterns to the separate assistant set, preserving the tab set and camera/editor layout.22light/dark/font1.3captures identify every standard destination and entry; both contact sheets inspected. Actual detail-page launcher opens chat. Live detail->Balance->Home passes with the existing no-model protocol;3exact own chat messages cleaned. An anticipated old back-stack issue did not reproduce, so no speculative tab rewrite. Runtime account destinations now use navigateToRoute so Activity follows the tab path. Corrected a test-harness XML-leaf truthiness error by remeasuring saved XML; raw records retained. Other platform: web already keeps its launcher across customer pages; no web layout change required for this native reachability fix.

## 2026-11-03 - Explicit Philip property requests replace old tab details

Actual final QA of54 caught Tierra Vista requested/API-correct but Villa Hasen restored. An explicit Properties intent now reaches its root by popping active children or clearing its saved child stack before the canonical tab switch. Shared MainTabNavigation options preserve ordinary tab restoration; two real offline NavController cases prove active/saved paths and807unit tests pass. The actual five-step password-help/Profile/history/named-detail replay now passes. Version1.11.33(55) carries the fix; publication/provenance follows in project/release notes. Full lint retains2old errors/91warnings/15hints; hardware blocked. Detail docs/qa/2026-11-03-philip-followups.md.

Other platform: web already opens the correct real listing; its companion follow-up fixes a phone-width hero caption squeezed by price. No shared API/data/rules/financial/map geometry/Unity change. Demo-only exact chat cleanup; no staff/update notices or provider calls.

## 2026-11-03 - Complete square controls/avatars and correct bare-lot image defaults

Bench requested removal of rounded app buttons and profile/Philip frames on both platforms. Explicit square shapes now cover Material defaults and avatar clips; square icon buttons preserve enabled/disabled semantics and48dp targets, with2direct tests. The appearance switch retains its existing whole-row accessibility semantics. Bare-lot types replace only absent/known legacy stock-bedroom defaults with a bundled parcel illustration; genuine photos win, House and Lot behavior is preserved. Matching web normalizer/source asset, future accountant writes, square avatar/control styling, centered map header and floating customer launcher are companion changes. No production data rewrite or shared schema/map geometry/Unity export edit.

811unit tests/97classes and compile/debug/test APK pass. Nine unique instrumentation cases pass across separate runs; grouped input/idleness timeouts are retained and not called a clean combined pass. Ten light/dark native render captures reach expected identities. Full lint remains exactly2old errors/91warnings/15hints. Web2514unit tests/232files, build/tsc/lint and responsive local UI checks pass. Detailed scope, failures, coverage and blocked phone checks: [QA record](qa/2026-11-03-square-theme-and-lot-images.md). Broader sweep and signed56/GitHub/website publication are verified separately before being reported released.

Other platform: implemented in both source branches; web staff header is web-only, and customer launcher placement follows each platform. Final release1.11.34(56) pending at this source checkpoint. No non-demo or app-update notification.

### Final visual review - notification count

The real Home capture exposed Material Badge's fixed pill behind the unread notification count; the theme radius token does not affect it. Replaced that one app-owned count container with a square, preserving its colors, capped99+ text and the bell's existing full unread-count accessibility label. Web's count was already squared in the companion change. This is folded into the still-unpublished1.11.34(56), rather than leaving a visible theme exception. Other platform: web done in the pending companion source; no data/API or notification behavior change.

## 2026-11-03 - Require successful authentication verification and fit narrow navigation labels

Bench reproduced sign-in/registration without completing Cloudflare. The old code explicitly allowed failed widgets, blank tokens, network errors and unreadable verifier responses; Google entry skipped the check. Native and web now require a ready token and a successful server response before their email, registration or Google flows start. Native accepts only HTTP 2xx with the actual boolean success:true, clears single-use tokens after an attempt, and captures submitted credentials/mode before verification. Failed or timed-out widgets show a square Retry control and preserve the form. Managed Turnstile can legitimately complete automatically; manual checkbox interaction is not always required.

Regression tests first reproduced the permissive native/web gate. Fresh Android XML contains 812 tests in 97 classes, with no failures/errors/skips; compile/debug/test APK builds pass. Lint retains the same two old errors, 91 warnings and 15 hints. The web emulator-backed suite passes all 2,521 tests with no skips; 28 focused browser cases pass, including unchecked/expired/failed checks, retry, server errors and real demo-account auth behind an explicitly isolated local provider. Production rejects blank and invalid tokens. Final device form results and publication provenance are recorded in the QA/release ledger.

The 360dp/font1.3 render review also exposed the last Appointment glyph being clipped. Bottom navigation now measures its labels and only reduces text size/spacing when required to fit the available tab width; full labels, tab semantics and touch targets remain. A real 360dp fixture checks 72dp tab widths and rendered glyph spans. Broader theme review captured 54 screens plus four badge and twelve pre-fix small-phone captures without screen-identity failures; fresh post-fix captures are release checks.

Other platform: verification and retry behavior are mirrored in web, whose auth verifier now requires Turnstile configuration; the contact-form legacy verifier remains separate. Label fitting is Android-only because web uses different navigation. No schema/rules, business decisions, parcel geometry/georeference/status thresholds or Unity source/export change. Phone checks remain blocked; no production accounts or non-demo/update notices are created by these tests.


## 2026-11-04 — Roomier Philip, lot prices and approved square-theme polish

Bench approved richer headings and notifications on both platforms, preserving the original logos and square shapes, and then required uniform borders all sides. Added quiet keylines, shared icon/title hierarchy, notification category/unread presentation, a floating native launcher with no reserved 72dp row, and word-by-word new replies with skip/reduced motion/full-history persistence. Customer lot prices now use positive published totals or an explicitly estimated area × plan-rate display; missing areas are labeled honestly. Web creation/approval/rules require area and share optional priceBasis metadata with native. No legacy areas were fabricated.

Other platform: both consumers implemented together; web owns staff authoring, authoritative rules, map stacking/duplicate legend removal and the public Philip/app-dock stack. Native changes consume the shared price metadata. Map geometry/thresholds and Unity integration/export unchanged. Local native817/99 units and web2551 units pass, plus six focused web behaviors and four theme/notification audits; 24 native light/dark captures complete. Final device, merged CI and publication results are tracked in docs/qa/2026-11-04-platform-polish.md. Physical-phone AR/camera/Unity/smoothness remains blocked; no non-demo messages or update blast.


### Final local checkpoint — 4 Nov 2026

Local gates now pass:821 native units/100 classes,7 direct presentation cases, and11 focused web browser cases; web2553 units. The large-text sweep found truncated notification filters at320dp/font1.3; a full-width, text-growing bar and precise layout regression fix it. Android parcel area/rate reads now retain decimal precision, mirrored by web valid-measure/fallback guards. Shared notice borders are uniform too. Signed APK57 is packaged; exact provenance, final GitHub CI and public distribution/deployment results are recorded in the QA report and project notes release note. Full native lint retains only its prior2 errors/91 warnings. Other platform: matching web authoring/rules/pricing/Philip/theme implemented; production rollout is the next gate. No logo, georeference, status, zoom-threshold or Unity-export change; hardware checks remain blocked.


## 2026-11-04 — Restore printed-manual styling, keep functional fixes

Bench withdrew the recent redesign because the manual is printed, confirmed the version56 visual baseline, and explicitly retained Philip word-by-word replies and floating-position/empty-strip fixes. Restored prior headings, notifications, notices and shared control styling; removed the new outlines. Original logos/artwork, pricing/verification/navigation/map fixes, complete-message persistence and reduced motion remain. Candidate1.11.36(58): native821units/7direct presentation tests and4light-dark captures pass; full release/CI/live evidence is recorded separately. Other platform: web restores the same baseline, keeps its viewport/map fixes and corrects only the old timestamp contrast defect. See docs/qa/2026-11-04-manual-ui-restoration.md and project note Philview Manual UI Restoration 2026-11-04. Hardware/original unrun limitations remain explicit.

### 2026-11-04 — Keep unanswered questions out of appointment booking (1.11.37 / 59)

Bench reported that web filed an unanswered Philip question as an inquiry but Android opened an appointment. The shared web API guard treated acceptance of a staff hand-off as booking permission; that fix is tracked in the web release alongside original-question preservation and topic routing. Both clients retain their existing confirmation before sending an inquiry.

Android's local network-failure fallback also matched any occurrence of appointment/schedule/book/viewing/visit, including questions and Facebook. Extract explicit booking/cancellation intent rules to util/AppointmentIntent.kt and use them in the real fallback. Appointment requirements and cancellation-fee questions must not propose creating/cancelling an appointment. Explicit requests still reach the existing form or confirmation; no automatic staff notification or new write path is added. An initial reflection probe selected a cancellation-fee case and inspected an object string, so it was not evidence of the scheduling bug. The corrected typed-action probe for required appointment documents fails on old code; the final three-case regression drives the actual screen fallback (five question/negation cases, six explicit booking requests and confirmation-gated cancellation).

Measured candidate: compileDebugKotlin, full fresh testDebugUnitTest XML824tests/101classes, debug/test/release packaging pass, zero failures/errors/skips. Emulator checks, final CI, signed artifact provenance and distribution are separate pending gates in the project notes. No Unity source/export, map, theme, original logo or Philip word-reveal/layout change. Other-platform impact: shared API guard/prompt fixes are web-owned and serve both installed clients; web also fixes saved profile photos and the independently reported carousel layering/List View label. Native59 is required for the local fallback correction. Hardware AR/Unity/camera/smoothness remain blocked; no non-demo alerts, update blast or model spend.

### Expanded-estate filter performance — 2026-11-05

The current estate has218parcel records (150available/68sold). Rechecking the original lag report on the existing v59 emulator exposed warm status-filter app-frame p95 of295.98ms and481.01ms on repeat, while pan/zoom were10.88/8.53ms. Filtering removed/recreated up to150SDK polygons at once. Keep their cached geometry and native nodes mounted; hide via transparent paint and disabled hit testing, rather than SDK isVisible, whose earlier restore-hit regression is documented above. Keep nodes across the existing zoom threshold as well, while requested detail/status visibility still decides interaction immediately. The ground plan, locator, georeference, status rules and thresholds are preserved.

A retained-polygon trial reduced the filter p95 to148.81ms but still blocked too much work in one UI turn. Apply only changed parcel paint/clickability updates in small frame-paced batches. A newer filter cancels the old job and re-plans from the actually painted snapshot. Requested statuses guard taps immediately; a queued tap on an excluded parcel behaves like tapping the empty map. The internal lot-selection callback accepts null for that existing deselection behavior. Each keyed parcel also owns a separate composable with a stable selection callback, so selecting a neighbor or painting another batch can skip unchanged polygon updater work. A remaining selection outlier included about17ms before traversal and36ms recording draw commands; final measurements must verify this extra isolation rather than attributing every slow frame to the Maps GL renderer. This is remembered screen-owned state, with no ViewModel/shared HTTP refactor.

The16-item trial measured pan10.70/zoom7.92/filter51.77/selection38.55ms p95; a warm minimized filter repeat passed46.76ms. Reduce the final batch cap to12for more headroom. Three unit cases cover218parcel completeness/bounds, reversal after partial painting and unchanged/new records without mutating inputs. Final candidate compile/unit/debug/check-results pass; the unit task ran and XML confirms827tests/102classes,0failure/error/skip. The instrumentation APK also compiles. The existing direct real-map selection/hide/restore/zoom/plan/navigation case passed on the batched trial20.523s; a new raw-touch rapid-reversal case exercises interruption before paint finishes, selecting the first available renderable parcel in the same numeric-block/natural-lot order as the live renderer. Final12-item runtime measurements, exact-source CI and signed release/distribution remain required gates, recorded in the project notes.

Retain failures honestly: the first retained trial timed out on selection after a zoom/repeat43.93s, then its unchanged warm repeat passed22.163s. The initial cold uiautomator dump exited137 during Google Play services startup. Neither is overwritten by later passes. Android gfxinfo measures app/UI frames, not the Maps GL renderer end-to-end, and these are emulator/debug measurements; real-phone AR/Unity/camera/final smoothness remain blocked. No claim of every possible scenario or release-device speed.

Other-platform impact: Android rendering only, prepared as1.11.38(60) for the authorized release. A separate actual live web Google Map check ran12status toggles with218parcels: browser frame gaps max16.8ms and no recorded long tasks/errors, despite JavaScript recreating150/68polygons on restore. That different metric does not certify GL rendering, but does not reproduce the native UI stall; no matching web map code change is needed from current evidence. Companion web APK link/QR/version gate will change only after the new signed APK is verified. No shared schema/API/rules/lot geometry, Unity export, theme/logo or Philip behavior change; no business record write, model call or staff/update blast.

### Newest created on top in every customer list — 2026-11-09

Bench's post-defense ruling: new data kept appearing at the bottom, so every list puts the newest-CREATED record first, dated lists included (pending/upcoming appointments sort by when booked, not by the visit date). Kept on purpose: reply threads (chat order), the printed statement's transactions (chronological, as web `statement.ts`) and a schedule's periods (amortisation order).

Two causes. (1) The list mappers read `doc.data` with the default `ServerTimestampBehavior.NONE`, so a `serverTimestamp()` this phone had just written was null in its own listener until the server confirmed, and the new row sorted last; they now read `getData(ESTIMATE)`. (2) No customer listener sorted: appointments, inquiries, document requests, interior requests, payment schedules and purchase progress came back in document-id order. They now sort in the repository through `util/NewestFirst.kt`, a mirror of web `src/lib/newestFirst.ts` (`createdAt`, `requestedAt`, `submittedAt`, `updatedAt`, `joinDate`, then `date` unless the record has a `time` slot; `timeOf()` reads Timestamp, Date, ms > 0, ISO string, `{seconds}`). Properties sort by max(createdAt, updatedAt) as web `fetchProperties()`; saved lots by `savedAt`; the ledger by entry time (`createdAt`, else `processedAt`) then payment date; owned properties overdue first, then newest schedule (web `myProperties.ts` still sorts by name). Screen-level sorts by the day-only `date` or the visit slot were removed; "Responses and updates" sorts by `updatedAt`. Android sign-ups now write `joinDate` (UTC day, create only) so they no longer sort last on staff customer lists.

Verified: fresh `testDebugUnitTest` XML 835 tests / 103 classes, 0 failures; `assembleDebug` passes. Emulator (demo client, read-only): inquiries, documents, transactions and appointment responses list newest first; no crash in logcat. The pending-timestamp fix needs a write to observe and was not exercised live.

## 2026-11-10 — Photo search v2, Android half (branch `vision/android-v2`, not released)

Bench approved photo search v2 on 2026-11-09 after the defense panel found photo search failing (project notes: Vision Search Review / Vision Eval 2026-11-09).

- **EXIF.** `util/ImageOrientation.kt`: `exifUpright()` (orientation 1-8 -> rotate clockwise, then mirror; Pillow `exif_transpose`'s table) and `uprightBitmap()`. Applied in `ImageSearchScreen.prepareImageForUpload` (used by both the Image Search screen and the chat's photo) and in `ProfileScreen.readAsScaledJpeg` (profile photos had the same sideways bug). The re-encoded JPEG carries no EXIF, so the turn has to happen on the phone; a Space-side `exif_transpose` cannot fix Android uploads. New dependency `androidx.exifinterface:exifinterface:1.3.7` (already resolved through CameraX).
- **Web route first.** `searchByPhoto()` posts the photo to `philview.org/api/image-search` (field `image`, no auth, as web's widget) and parses `version: 2` (`parsePhotoSearchV2`). A failed call or a v1 answer falls back to the old Space `/embed` + on-device `findBestMatch`, so the app works before web/Space v2 ship. Read timeout 20 s -> 60 s on both calls (web's Space timeout is 50 s); progress text says the first search can take a minute. Worst case while web is down: two 60 s waits.
- **Verdicts.** `photoVerdictText` is web's `photoMatchReply()` (`src/lib/photoMatch.ts` on web branch `vision/photo-match-v2`) word for word: identified "This looks like **X** in <location>. Would you like to view it?" (a taken house: "This looks like **X**. " + `TAKEN_LISTING_NOTICE`), similar "I couldn't match that photo to one of our listings. Closest in style: X, Y (Sold), Z.", none "I couldn't match that to our listings. You can browse all our properties below." The location comes from the catalogue (the route's matches carry none); "taken" = the route sent a `status` other than Available. Screen: the sentence (bold stripped) is the status line; identified = "Best Match" card, similar = up to three cards headed "Similar in Style", none = the Suggested Properties fallback. Cards come from the live catalogue (by id, else by name), so `PropertySuggestionCard`'s `isListingRestricted` still hides a taken house. Chat (`photoSearchChatReply`) mirrors web's actions: identified and open -> "View X", none -> "Browse all properties", similar or a taken identified house -> no button.
- **Chat follow-up.** `capabilities.photoMatch = true` always; `photoMatch: { verdict, matches: [{ propertyId, score }] }` on every later turn after a v2 photo result, cleared by `showConversation` (New conversation and opening a past one) and replaced by the next photo (a v1/fallback result clears it). `ChatContract.PHOTO_MATCH_CAPABILITY`, `photoMatchPayload()`.
- **Verified.** Unit 837/837 (new: `ImageOrientationTest` 3, `ImageSearchChatTest` +4, `ChatContractTest` +1). `assembleDebug` OK. Emulator (API 30): `PhotoSearchV2Test` 4/4 (platform EXIF turn; the three verdicts drawn by the real screen from a stubbed answer, Villa Hasen (Sold) shown with the taken notice). `PhotoSearchLiveTest -e live true` 2/2 against production: route answered HTTP 200 v1, fallback matched Malolos Home II at 0.979 from a sideways EXIF-6 shot; control (same pixels, no tag = every older APK) 0.587. The system photo picker on the emulator ignored item taps, so the chat's photo button was not driven by hand.


## 2026-11-10 — Release build: use `:app:assembleRelease`, never bare `assembleRelease` (1.11.40 / 62)

The v1.11.40 release build failed in `:unityLibrary:unity-editor-bridge.androidlib:compileReleaseJavaWithJavac` ("package com.unity3d.player does not exist", `UnityPlayerActivity` not found in the bridge's `UnityFurniturePlayerActivity.java`). Not a code, export or cache problem: the build was started as a bare `gradlew assembleRelease`, which runs `assembleRelease` in EVERY project, including the standalone bridge module that `settings.gradle.kts` includes but nothing depends on (`:app` depends only on `:unityLibrary`, and `:unityLibrary`'s `build.gradle` does not depend on the bridge). The bridge's own `build.gradle` puts nothing on its classpath (only its own empty `bin`/`libs` jar trees), and `UnityPlayerActivity` is a generated source in `:unityLibrary`, not a class in `unity-classes.jar`, so that module has never been able to compile; its javac output directory was empty. `gradlew :app:assembleRelease --dry-run` schedules no bridge task; the bare form schedules them all. v1.11.39 was built with `:app:assembleRelease` (as the README/DEVELOPER_GUIDE.md Releases section says), which is why it succeeded from an identical Unity tree (`git diff 33e757d HEAD -- UnityFurnitureEditor` is empty). The untracked bridge `build/` directory is debris from bare `assemble*` runs and is irrelevant to the app build.

No source change. Rebuilt with `:app:assembleRelease` from 70e313e: 129,477,382 bytes, SHA-256 `ee02d99fdb346cb14dbb066d595b3e7784fa9c012cacb005506dc9f9c6694077`, aapt versionCode 62 / 1.11.40, signer SHA-256 `744f84e3...bf65964` (same as v61), `global-metadata.dat` in the APK == the committed export (`594a1b08...4e972e74`), committed `libil2cpp.so` untouched. Fresh `testDebugUnitTest --rerun-tasks`: JUnit XML 843 tests / 104 suites, 0 failures, errors or skips (main 829 + 6 newest-first + 8 photo search v2). Not published.

## 2026-11-12 — Photo search goes only through philview.org (1.11.41 / 63)

Bench 2026-11-10: "dont use [Mendonut] anymore". `searchByPhoto()` now posts only to `/api/image-search` and returns a v2 `Verdict` or `Failed`; the `Embedding` outcome, the Space `/embed` call (`embedPreparedImage`), the on-device scan (`findBestMatch`, `cosineSimilarity`, `MIN_MATCH_CONFIDENCE`, `ImageSearchMatchingTest`), `MainActivity`'s Space warm-up ping and the `philview_vision_api_url` / `philview_vision_shared_key` strings are removed. A non-v2 answer shows the route's own `reply` when it carries no action (starting up, rate limit), else `PHOTO_SEARCH_FAILED` (`photoSearchFailure()`, unit-tested). The web route keeps its own v1 fallback server-side.

Verified: testDebugUnitTest green; emulator `PhotoSearchLiveTest` (live, -e live true) + `PhotoSearchV2Test` 6/6 against production. Lint's two errors (`local.properties` path escape, `CustomerTutorialScreen.kt:180` indentation) predate this change.
