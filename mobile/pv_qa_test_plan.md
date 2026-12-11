# Philview Mobile QA Test Plan

Build date: 2026-02-09  
Repo: `C:\Users\user\Desktop\Prototype3\Philview-Mobile(scaffold)`  
Commit: `2673863`  
Variant: `debug` (minSdk 29 / targetSdk 36)

## Goals

- Validate core user flows (Auth, navigation, Firestore-backed screens) and ensure no crashers.
- Regression coverage for high-risk areas: Chatbot actions, Image Search network/camera flow, AR viewer UI.
- Confirm new changes don’t regress stability:
  - Multi-model AR variants (whole + per-floor) switching UX
  - AR controls minimization
  - Model size slider range + alignment fix (no “sunk” model)
  - Lighting estimation disabled (textures visible)
  - Security hardening changes (HTTPS enforced, backup disabled, trusted model URL allowlist)

## Test Environment

- Devices (API 29+ target matrix):
  - Primary: Android 14 device (reported by Gradle as `22101316UG - 14`)
  - Recommended additional coverage: Android 10 (API 29), Android 12/13 (API 31/33)
- Network:
  - Wi-Fi and Offline toggles (manual scenarios)
- Accounts/data used:
  - Test Firebase account(s)
  - At least one property with AR models:
    - `arModels.whole.url`
    - and `floor_1..N` as applicable

## Scope

In scope:
- Auth flows (local validation + happy path with Firebase)
- Dashboard navigation + notifications entry points
- Properties list + property details actions + AR availability
- Appointments create/cancel (Firestore)
- Balance and Notifications screens (Firestore)
- Chatbot overlay navigation + confirmation gating
- Image Search (camera permission + upload to vision endpoint)
- AR Viewer: open, place model, switch floors, resize, minimize controls

Out of scope:
- Backend/firebase rules correctness (needs separate rules review)
- Accountant web uploader UI (covered in web QA plan)

## Risks / Focus Areas

- Firebase/Firestore listeners + auth gating (flaky states, empty/error handling)
- Chatbot “remote actions” safety and confirmation gating
- CameraX + Vision API error handling and permissions
- ARCore availability differences across devices

## Entry Criteria

- App builds `debug` successfully.
- Firebase config present for end-to-end manual checks (or accept limited offline smoke).

## Exit Criteria

- Automated checks: unit tests + lint pass.
- P0 smoke cases pass on at least one device.
- No known crashers in P0 flows.
- P1 regressions triaged and either fixed or explicitly accepted.

## Automation Results (Executed)

- Build: `.\gradlew.bat :app:assembleDebug` PASS
- Unit tests: `.\gradlew.bat :app:testDebugUnitTest` PASS  
  - Report: `app/build/reports/tests/testDebugUnitTest/index.html`
- Lint: `.\gradlew.bat :app:lintDebug` PASS  
  - Report: `app/build/reports/lint-results-debug.html`

Instrumentation (device/emulator required):
- `.\gradlew.bat :app:connectedDebugAndroidTest`
  - Current status: BLOCKED by device install restriction (`INSTALL_FAILED_USER_RESTRICTED`, 0 tests executed)
  - Report path (from Gradle): `app/build/reports/androidTests/connected/debug/index.html`

## Manual Smoke Checklist (P0/P1)

Reference: `pv_test_matrix.md` for the full generated matrix.

1. Auth
   - Signed-out launch shows Auth screen
   - Local validation errors show (blank sign-in, password mismatch sign-up)
   - Successful sign-in (test account) routes to Dashboard
2. Navigation
   - Bottom nav switches between Dashboard/Properties/Appointments/Balance/Menu
3. Properties
   - Properties list loads (or empty state shown) without crash
   - Property AR button enabled only when model exists
4. Chatbot
   - Open/close overlay from multiple screens
   - “Side effect” actions require confirmation (logout, submit appointment)
5. Image Search
   - Camera permission prompt: deny shows message + no crash
   - Upload image -> progress -> results or clear error (HTTPS endpoint configured)
6. AR Viewer (device that supports AR)
   - Enter AR viewer and detect plane
   - Place model and verify it sits on plane (not sunk)
   - Switch floor variants (Whole/1F/2F/3F…)
   - Resize using slider and verify alignment remains correct
   - Minimize controls to reclaim screen space, then re-expand

## Notes / Follow-ups

- If you want connected tests to run reliably on physical devices, ensure:
  - USB debugging enabled
  - “Install via USB” / “USB installation” is allowed on the device
  - Any install prompt is accepted during the test run

